import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Location } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TPipe } from '../../core/i18n/t.pipe';
import { queryInt, queryParam, updateQuery } from '../../shared/utils/url-state';

export const PLAY_TIME = 'minecraft.custom:minecraft.play_time';

export function playTime(p: Place): number {
    const vanilla = p.stats?.[PLAY_TIME]?.raw ?? 0;
    return vanilla > 0 ? vanilla * 50 + sinceStats(p) : p.time;
}

export function sinceStats(p: Place): number {
    return p.statsTime == null || p.statsTime < 0 ? 0 : Math.max(0, p.time - p.statsTime);
}

export interface Place {
    id: string;
    name: string;
    solo: boolean;
    icon?: string;
    time: number;
    first: number;
    last: number;
    sessions: number;
    longest: number;
    current: number;
    days: Record<string, number>;
    dimensions: Record<string, number>;
    modes: Record<string, number>;
    stats: Record<string, { raw: number; formatted: string }>;
    counts?: Record<string, number>;
    highs?: Record<string, number>;
    lows?: Record<string, number>;
    met?: string[];
    life?: number;
    statsTime?: number;
}


interface Row {
    label: string;
    value: string;
    amount: number;
    counts?: number[];
}

const ITEM_COLUMNS = ['mined', 'broken', 'crafted', 'used', 'picked_up', 'dropped'];
const MOB_COLUMNS = ['killed', 'killed_by'];
let namesRequest: Promise<Record<string, string>> | null = null;

@Component({
    selector: 'app-statistics-world',
    imports: [TPipe, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
        MatSortModule, MatTableModule, MatTabsModule, MatTooltipModule],
    templateUrl: './statistics-world.component.html',
    styleUrl: './statistics-world.component.scss',
})
export class StatisticsWorldComponent {
    private http = inject(HttpClient);
    private location = inject(Location);
    readonly place = input.required<Place>();
    readonly iconUrl = input<string | null>(null);
    readonly zoom = output<string>();
    readonly back = output<void>();
    readonly tabs = ['Activity', 'General', 'Items', 'Mobs', 'All'];
    readonly itemColumns = ITEM_COLUMNS;
    readonly mobColumns = MOB_COLUMNS;
    readonly sizes = [25, 50, 100];
    readonly names = signal<Record<string, string>>({});
    readonly tab = signal(queryInt('statsTab', 0, [0, 1, 2, 3, 4]));
    readonly size = signal(queryInt('statsPageSize', 25, this.sizes));
    readonly views = this.tabs.map((_, tab) => {
        const initial = tab === this.tab();
        const query = signal(initial ? queryParam('statsQuery') ?? '' : '');
        const sort = signal<Sort>({
            active: initial ? queryParam('statsSort') ?? '' : '',
            direction: initial ? (queryParam('statsDir') as Sort['direction']) ?? '' : '',
        });
        const page = signal(initial ? Math.max(0, queryInt('statsPage', 1) - 1) : 0);

        const columns = computed(() => {
            switch (tab) {
                case 2: return ['label', ...ITEM_COLUMNS];
                case 3: return ['label', ...MOB_COLUMNS];
                default: return ['label', 'value'];
            }
        });

        const rows = computed(() => {
            const p = this.place();
            const rows = tab === 0 ? this.activity(p) : tab === 2 || tab === 3 ? this.grouped(p, tab === 2) : this.counters(p, tab === 1);
            if (tab === 0) return rows;
            const term = query().trim().toLowerCase();
            const found = term ? rows.filter(r => r.label.toLowerCase().includes(term)) : rows;
            const { active, direction } = sort();
            const by = (r: Row) => active === 'label' ? r.label : active === 'value' ? r.amount
                : r.counts?.[(tab === 2 ? ITEM_COLUMNS : MOB_COLUMNS).indexOf(active)] ?? 0;
            if (!direction || !active) return found.sort((a, b) => a.label.localeCompare(b.label));
            const sign = direction === 'asc' ? 1 : -1;
            return found.sort((a, b) => {
                const x = by(a), y = by(b);
                return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * sign || a.label.localeCompare(b.label);
            });
        });

        const visible = computed(() => rows().slice(page() * this.size(), (page() + 1) * this.size()));

        return { query, sort, page, columns, rows, visible };
    });

    private get current() {
        return this.views[this.tab()];
    }

    constructor() {
        namesRequest ??= new Promise(resolve => this.http.get<Record<string, string>>('/assets/minecraft-names.json')
            .subscribe({ next: resolve, error: () => resolve({}) }));
        namesRequest.then(names => this.names.set(names));
    }

    selectTab(index: number) {
        if (index === this.tab()) return;
        this.tab.set(index);
        this.current.query.set('');
        this.current.sort.set({ active: '', direction: '' });
        this.current.page.set(0);
        this.save();
    }

    search(value: string) {
        const term = value.trim();
        if (term.length === 1) return;
        if (term === this.current.query()) return;
        this.current.query.set(term);
        this.current.page.set(0);
        this.save();
    }

    sortBy(sort: Sort) {
        this.current.sort.set(sort);
        this.current.page.set(0);
        this.save();
    }

    paginate(event: PageEvent) {
        this.current.page.set(event.pageIndex);
        this.size.set(event.pageSize);
        this.save();
    }

    private save() {
        const sort = this.current.sort();
        updateQuery(this.location, {
            statsTab: this.tab() || null,
            statsQuery: this.current.query() || null,
            statsSort: sort.direction ? sort.active : null,
            statsDir: sort.direction || null,
            statsPage: this.current.page() ? this.current.page() + 1 : null,
            statsPageSize: this.size() === 25 ? null : this.size(),
        });
    }

    private name(prefixes: string[], id: string) {
        const names = this.names();
        for (const prefix of prefixes) {
            const found = names[prefix + id];
            if (found) return found;
        }
        return this.pretty(id);
    }

    private pretty(id: string) {
        const text = id.replaceAll('_', ' ');
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    private split(key: string) {
        const at = key.indexOf(':');
        if (at < 0) return null;
        return { kind: key.slice(0, at).replace('minecraft.', ''), id: key.slice(at + 1).replace('minecraft.', '') };
    }

    private activity(p: Place): Row[] {
        const rows: Row[] = [];
        const counts = p.counts ?? {}, highs = p.highs ?? {}, lows = p.lows ?? {};
        const number = (n: number) => n.toLocaleString('en-US');
        const add = (label: string, value: string, amount: number) => rows.push({ label, value, amount });
        const count = (key: string, label: string) => { if (counts[key]) add(label, number(counts[key]), counts[key]); };
        const high = (key: string, label: string, unit = '') => { if (highs[key]) add(label, number(highs[key]) + unit, highs[key]); };

        add('Play Time', this.duration(playTime(p)), playTime(p));
        const complete = playTime(p) - p.time < 60_000;
        const afk = counts['afk'] ?? 0;
        if (afk > 0) {
            const active = Math.max(0, playTime(p) - afk);
            add('Active Time', this.duration(active), active);
            add('AFK Time', this.duration(afk), afk);
        }
        if (p.sessions > 0) {
            add('Sessions', String(p.sessions), p.sessions);
            add('Longest Session', this.duration(p.longest), p.longest);
            add('Last Session', this.duration(p.current ?? 0), p.current ?? 0);
            add('Average Session', this.duration(p.time / Math.max(1, p.sessions)), 0);
        }
        const life = Math.max(highs['longest_life'] ?? 0, p.life ?? 0);
        if (life > 0) add('Longest Life', this.duration(life), life);
        if (complete && p.first > 0) add('First Played', this.date(p.first), p.first);
        if (p.last > 0) add('Last Played', this.date(p.last), p.last);
        const days = Object.keys(p.days ?? {}).length;
        if (complete && days > 0) add('Days Played', String(days), 0);
        for (const group of [p.dimensions, p.modes])
            for (const [key, time] of Object.entries(group ?? {}))
                add(this.pretty(key), this.duration(time), time);

        for (const [key, v] of Object.entries(counts))
            if (key.startsWith('distance.'))
                add(`Distance · ${this.pretty(key.slice('distance.'.length))}`, `${number(Math.floor(v / 100))} blocks`, v);
        high('farthest', 'Farthest From 0 0', ' blocks');
        if (highs['y_max'] !== undefined) add('Highest Y', number(highs['y_max']), highs['y_max']);
        if (lows['y_min'] !== undefined) add('Lowest Y', number(lows['y_min']), lows['y_min']);
        count('dimension_changes', 'Dimension Changes');
        high('elytra_distance', 'Longest Elytra Flight', ' blocks');
        if (highs['elytra_speed']) add('Fastest Elytra Speed', `${(highs['elytra_speed'] / 10).toFixed(1)} blocks/s`, highs['elytra_speed']);

        high('total_placed', 'Blocks Placed');
        high('total_mined', 'Blocks Mined');
        high('total_crafted', 'Items Crafted');
        high('advancements', 'Advancements');
        high('xp_level', 'Highest XP Level');

        for (const [key, v] of Object.entries(counts))
            if (key.startsWith('deaths.'))
                add(`Deaths · ${this.pretty(key.slice('deaths.'.length).replace(/^(attack|fell)\./, '').replace(/\./g, ' '))}`, number(v), v);

        count('chat', 'Chat Messages');
        count('private_messages', 'Private Messages');
        count('commands', 'Commands');
        if (p.met?.length) add('Players Met', number(p.met.length), p.met.length);
        count('signs', 'Signs Edited');
        count('books', 'Books Written');
        count('screenshots', 'Screenshots');
        count('clicks.left', 'Left Clicks');
        count('clicks.right', 'Right Clicks');
        return rows;
    }

    private counters(p: Place, general: boolean): Row[] {
        const rows: Row[] = [];
        for (const [key, counter] of Object.entries(p.stats ?? {})) {
            const parts = this.split(key);
            if (!parts) continue;
            if (parts.kind === 'custom') {
                rows.push({ label: this.name(['stat.minecraft.'], parts.id), value: counter.formatted, amount: counter.raw });
                continue;
            }
            if (general) continue;
            const mob = parts.kind === 'killed' || parts.kind === 'killed_by';
            const target = mob ? this.name(['entity.minecraft.'], parts.id)
                : this.name(parts.kind === 'mined' ? ['block.minecraft.', 'item.minecraft.'] : ['item.minecraft.', 'block.minecraft.'], parts.id);
            rows.push({ label: `${this.pretty(parts.kind)} · ${target}`, value: counter.formatted, amount: counter.raw });
        }
        return rows;
    }

    private grouped(p: Place, items: boolean): Row[] {
        const columns = items ? ITEM_COLUMNS : MOB_COLUMNS;
        const groups = new Map<string, number[]>();
        for (const [key, counter] of Object.entries(p.stats ?? {})) {
            const parts = this.split(key);
            const column = parts ? columns.indexOf(parts.kind) : -1;
            if (!parts || column < 0 || !counter.raw) continue;
            const counts = groups.get(parts.id) ?? groups.set(parts.id, columns.map(() => 0)).get(parts.id)!;
            counts[column] = counter.raw;
        }
        return [...groups].map(([id, counts]) => ({
            label: items ? this.name(['item.minecraft.', 'block.minecraft.'], id) : this.name(['entity.minecraft.'], id),
            value: '', amount: counts.reduce((a, b) => a + b, 0), counts,
        }));
    }

    duration(ms: number) {
        const seconds = Math.floor(ms / 1000);
        return [Math.floor(seconds / 3600) + 'h', Math.floor(seconds / 60) % 60 + 'm', seconds % 60 + 's']
            .slice(seconds >= 3600 ? 0 : seconds >= 60 ? 1 : 2).join(' ');
    }

    private date(ms: number) {
        return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    }
}
