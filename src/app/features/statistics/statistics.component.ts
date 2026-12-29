import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { openImageZoom } from '../../shared/components/image-zoom-dialog/image-zoom-dialog.component';
import { DatePipe, Location } from '@angular/common';
import { queryInt, queryParam, updateQuery } from '../../shared/utils/url-state';
import { scrollBackTo, scrollIntoViewSoon } from '../../shared/utils/scroll';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { forkJoin } from 'rxjs';
import { environment } from '../../environments/environment';
import { TPipe } from '../../core/i18n/t.pipe';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Place, StatisticsWorldComponent, playTime, sinceStats } from './statistics-world.component';

type Snapshot = { device: string; retired?: string[]; places: Record<string, Place> };

function combine(a: Record<string, number> | undefined, b: Record<string, number> | undefined, merge: (x: number, y: number) => number) {
    const out: Record<string, number> = { ...(a ?? {}) };
    for (const [k, v] of Object.entries(b ?? {})) out[k] = k in out ? merge(out[k], v) : v;
    return out;
}


@Component({
    selector: 'app-statistics',
    imports: [EmptyStateComponent, LoadingSpinnerComponent, DatePipe, TPipe, MatButtonModule, MatCardModule, MatIconModule, MatTableModule, MatPaginatorModule, MatTooltipModule, StatisticsWorldComponent],
    templateUrl: './statistics.component.html',
    styleUrl: './statistics.component.scss',
})
export class StatisticsComponent implements OnInit {
    readonly username = input<string | null>(null);
    private dialog = inject(MatDialog);

    zoom(src: string) {
        openImageZoom(this.dialog, { images: [src], square: true });
    }
    readonly iconUrl = (hash: string) => `${environment.apiProjectBasePath}/api/Statistics/icons/${hash}`;
    private http = inject(HttpClient);
    private location = inject(Location);
    private url = environment.apiProjectBasePath + '/api/Statistics';
    readonly places = signal<Place[]>([]);
    readonly loading = signal(true);
    readonly failed = signal(false);
    readonly total = computed(() => this.places().reduce((sum, p) => sum + playTime(p), 0));
    readonly solo = computed(() => this.places().reduce((sum, p) => sum + (p.solo ? playTime(p) : 0), 0));
    readonly sessions = computed(() => this.places().reduce((sum, p) => sum + p.sessions, 0));
    readonly columns = ['world', 'time', 'sessions', 'last', 'open'];
    readonly opened = signal<string | null>(null);
    readonly world = computed(() => this.places().find(p => p.id === this.opened()));

    restoreView() {
        this.opened.set(queryParam('statsWorld'));
        this.page.set(Math.max(0, queryInt('listPage', 1) - 1));
        this.size.set(queryInt('listPageSize', 25, this.sizes));
    }

    open(place: Place) {
        this.opened.set(place.id);
        updateQuery(this.location, { statsWorld: place.id });
        scrollIntoViewSoon('app-statistics-world');
    }

    close() {
        this.opened.set(null);
        updateQuery(this.location, { statsWorld: null, statsTab: null, statsQuery: null, statsSort: null, statsDir: null, statsPage: null, statsPageSize: null });
        scrollBackTo('app-statistics');
    }

    readonly sizes = [25, 50, 100];
    readonly page = signal(0);
    readonly size = signal(25);
    readonly visible = computed(() => this.places().slice(this.page() * this.size(), (this.page() + 1) * this.size()));

    paginate(event: PageEvent) {
        this.page.set(event.pageIndex);
        this.size.set(event.pageSize);
        updateQuery(this.location, { listPage: event.pageIndex ? event.pageIndex + 1 : null, listPageSize: event.pageSize === 25 ? null : event.pageSize });
    }

    constructor() {
        this.restoreView();
    }

    ngOnInit() {
        this.load();
    }

    load() {
        this.failed.set(false);
        this.loading.set(true);
        const error = () => { this.failed.set(true); this.loading.set(false); };
        const owner = this.username();
        if (owner) {
            this.http.get<{ snapshots: Snapshot[] }>(`${this.url}/public/${encodeURIComponent(owner)}`).subscribe({
                error,
                next: ({ snapshots }) => {
                    try { this.merge(snapshots); } catch { error(); }
                },
            });
            return;
        }
        this.http.get<{ devices: { device: string }[] }>(this.url).subscribe({
            error,
            next: ({ devices }) => {
                if (!devices.length) { this.loading.set(false); return; }
                forkJoin(devices.map(d => this.http.get<Snapshot>(this.url + '/' + d.device)))
                    .subscribe({ error, next: snapshots => {
                        try { this.merge(snapshots); } catch { error(); }
                    } });
            },
        });
    }

    private merge(snapshots: Snapshot[]) {
        const places = new Map<string, Place>();
        const retired = new Set(snapshots.flatMap(s => s.retired ?? []));
        snapshots.filter(s => !retired.has(s.device)).forEach(snapshot => {
            for (const [id, p] of Object.entries(snapshot.places)) {
                const old = places.get(id);
                if (!old) { places.set(id, { ...p, id }); continue; }
                const [latest, earlier] = old.last >= p.last ? [old, p] : [p, old];
                for (const group of ['dimensions', 'modes'] as const)
                    for (const [k, v] of Object.entries(earlier[group]))
                        latest[group][k] = (latest[group][k] ?? 0) + v;
                places.set(id, { ...latest, id, time: old.time + p.time, sessions: old.sessions + p.sessions,
                    first: Math.min(old.first, p.first), longest: Math.max(old.longest, p.longest),
                    stats: { ...earlier.stats, ...latest.stats }, icon: latest.icon ?? earlier.icon,
                    counts: combine(old.counts, p.counts, (a, b) => a + b), highs: combine(old.highs, p.highs, Math.max),
                    lows: combine(old.lows, p.lows, Math.min), met: [...new Set([...(old.met ?? []), ...(p.met ?? [])])],
                    life: latest.life,
                    statsTime: latest.statsTime == null || latest.statsTime < 0 ? -1 : old.time + p.time - sinceStats(latest) });
            }
        });
        this.places.set([...places.values()].sort((a, b) => playTime(b) - playTime(a)));
        this.loading.set(false);
    }

    readonly playTime = playTime;

    duration(ms: number) {
        const seconds = Math.floor(ms / 1000);
        return [Math.floor(seconds / 3600) + 'h', Math.floor(seconds / 60) % 60 + 'm', seconds % 60 + 's']
            .slice(seconds >= 3600 ? 0 : seconds >= 60 ? 1 : 2).join(' ');
    }
}
