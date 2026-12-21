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
    return vanilla > 0 ? vanilla * 50 : p.time;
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
}

const EXTRA_COUNTS: [string, string][] = [
    ['chat', 'Chat Messages'], ['commands', 'Commands'], ['private_messages', 'Private Messages'],
    ['dimension_changes', 'Dimension Changes'], ['screenshots', 'Screenshots'], ['clicks.left', 'Left Clicks'],
    ['clicks.right', 'Right Clicks'], ['signs', 'Signs Edited'], ['books', 'Books Written'],
];
const EXTRA_HIGHS: [string, string, string][] = [
    ['total_placed', 'Blocks Placed', ''], ['total_mined', 'Blocks Mined', ''], ['total_crafted', 'Items Crafted', ''],
    ['advancements', 'Advancements', ''], ['xp_level', 'Highest XP Level', ''], ['y_max', 'Highest Y', ''],
    ['farthest', 'Farthest From 0 0', ' blocks'], ['elytra_distance', 'Longest Elytra Flight', ' blocks'],
];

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
        const rows: Row[] = [
            { label: 'Play Time', value: this.duration(playTime(p)), amount: playTime(p) },
            ...(p.sessions > 0 ? [
                { label: 'Sessions', value: String(p.sessions), amount: p.sessions },
                { label: 'Last Session', value: this.duration(p.current ?? 0), amount: p.current ?? 0 },
                { label: 'Longest Session', value: this.duration(p.longest), amount: p.longest },
                { label: 'Average Session', value: this.duration(p.time / Math.max(1, p.sessions)), amount: 0 },
            ] : []),
            ...(p.first > 0 ? [{ label: 'First Played', value: this.date(p.first), amount: p.first }] : []),
            ...(p.last > 0 ? [{ label: 'Last Played', value: this.date(p.last), amount: p.last }] : []),
            ...(Object.keys(p.days ?? {}).length > 0
                ? [{ label: 'Days Played', value: String(Object.keys(p.days ?? {}).length), amount: 0 }] : []),
        ];
        for (const group of [p.dimensions, p.modes])
            for (const [key, time] of Object.entries(group ?? {}))
                rows.push({ label: this.pretty(key), value: this.duration(time), amount: time });
        rows.push(...this.extras(p));
        for (const [day, time] of Object.entries(p.days ?? {}).sort(([a], [b]) => b.localeCompare(a)))
            rows.push({ label: day, value: this.duration(time), amount: time });
        return rows;
    }

    private extras(p: Place): Row[] {
        const rows: Row[] = [];
        const counts = p.counts ?? {}, highs = p.highs ?? {}, lows = p.lows ?? {};
        const number = (n: number) => n.toLocaleString('en-US');
        const afk = counts['afk'] ?? 0;
        if (afk > 0) {
            const active = Math.max(0, playTime(p) - afk);
            rows.push({ label: 'Active Time', value: this.duration(active), amount: active });
            rows.push({ label: 'AFK Time', value: this.duration(afk), amount: afk });
        }
        const life = Math.max(highs['longest_life'] ?? 0, p.life ?? 0);
        if (life > 0) rows.push({ label: 'Longest Life', value: this.duration(life), amount: life });
        for (const [key, label] of EXTRA_COUNTS)
            if (counts[key]) rows.push({ label, value: number(counts[key]), amount: counts[key] });
        if (p.met?.length) rows.push({ label: 'Players Met', value: number(p.met.length), amount: p.met.length });
        for (const [key, label, unit] of EXTRA_HIGHS) {
            const v = highs[key];
            if (v === undefined || v === 0 && key !== 'y_max') continue;
            rows.push({ label, value: number(v) + unit, amount: v });
        }
        if (lows['y_min'] !== undefined) rows.push({ label: 'Lowest Y', value: number(lows['y_min']), amount: lows['y_min'] });
        if (highs['elytra_speed']) rows.push({ label: 'Fastest Elytra Speed', value: `${(highs['elytra_speed'] / 10).toFixed(1)} blocks/s`, amount: highs['elytra_speed'] });
        for (const [key, v] of Object.entries(counts))
            if (key.startsWith('distance.'))
                rows.push({ label: `Distance · ${this.pretty(key.slice('distance.'.length))}`, value: `${number(Math.floor(v / 100))} blocks`, amount: v });
        for (const [key, v] of Object.entries(counts))
            if (key.startsWith('deaths.'))
                rows.push({ label: `Deaths · ${this.pretty(key.slice('deaths.'.length).replace(/^(attack|fell)\./, '').replace(/\./g, ' '))}`, value: number(v), amount: v });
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
