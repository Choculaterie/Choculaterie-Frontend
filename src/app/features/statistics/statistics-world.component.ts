import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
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
import { catchError, firstValueFrom, of } from 'rxjs';
import { SOURCE_LOCALE } from '../../core/i18n/locale';
import { TPipe } from '../../core/i18n/t.pipe';
import { activeLocale, tKeys, translateText } from '../../core/i18n/translation.store';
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
const ITEM_LABELS = ['Mined', 'Broken', 'Crafted', 'Used', 'Picked Up', 'Dropped'];
const MOB_LABELS = tKeys('Killed', 'Killed by');
const GAME_KEYS: Record<string, string> = {
    overworld: 'flat_world_preset.minecraft.overworld',
    the_nether: 'advancements.nether.root.title',
    the_end: 'biome.minecraft.the_end',
    survival: 'selectWorld.gameMode.survival',
    creative: 'selectWorld.gameMode.creative',
    adventure: 'selectWorld.gameMode.adventure',
    spectator: 'selectWorld.gameMode.spectator',
};
const DEATH_KEYS: Record<string, string> = {
    'attack.arrow': 'entity.minecraft.arrow',
    'attack.fireball': 'entity.minecraft.fireball',
    'attack.indirectMagic': 'death.attack.magic',
    'attack.mace_smash': 'item.minecraft.mace',
    'attack.mob': 'stat.mobsButton',
    'attack.player': 'entity.minecraft.player',
    'attack.thorns': 'enchantment.minecraft.thorns',
    'attack.trident': 'item.minecraft.trident',
    'attack.witherSkull': 'entity.minecraft.wither_skull',
    'fell.assist': 'death.fell.killer',
    'fell.finish': 'death.fell.accident.generic',
};
tKeys('Spear', 'Thrown');

const loadedNames = signal<Record<string, Record<string, string>>>({});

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
    readonly tabLabels = computed(() => [translateText('Activity'), this.official('stat.generalButton', 'General'),
        this.official('stat.itemsButton', 'Items'), this.official('stat.mobsButton', 'Mobs'), translateText('All')]);
    readonly itemHeader = computed(() => this.official('entity.minecraft.item', 'Item'));
    readonly itemLabels = computed(() => ITEM_LABELS.map((label, i) => this.official(`stat_type.minecraft.${ITEM_COLUMNS[i]}`, label)));
    readonly mobLabels = computed(() => MOB_LABELS.map(label => translateText(label)));
    readonly itemColumns = ITEM_COLUMNS;
    readonly mobColumns = MOB_COLUMNS;
    readonly sizes = [25, 50, 100];
    readonly names = computed(() => loadedNames()[activeLocale()] ?? {});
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
        effect(() => {
            const locale = activeLocale();
            if (untracked(loadedNames)[locale]) return;
            this.loadNames(locale).then(names => loadedNames.update(all => ({ ...all, [locale]: names })));
        });
    }

    private loadNames(locale: string): Promise<Record<string, string>> {
        const names = (url: string) => this.http.get<Record<string, string>>(url);
        const saved = locale === SOURCE_LOCALE ? 'minecraft-names' : `minecraft-names.${locale.split('-')[0]}`;
        return firstValueFrom(names(`/api/Translations/minecraft/${locale}`).pipe(
            catchError(() => names(`/assets/${saved}.json`)),
            catchError(() => names('/assets/minecraft-names.json')),
            catchError(() => of({}))));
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

    private official(key: string, label: string) {
        return activeLocale() === SOURCE_LOCALE ? label : this.pretty(this.names()[key] ?? label);
    }

    private game(id: string) {
        return this.official(GAME_KEYS[id] ?? '', this.pretty(id));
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

    private cause(key: string) {
        const names = this.names();
        const player = names['entity.minecraft.player'] ?? '';
        const base = key.replace(/(?<=\..+)\.(player|item)(\.item)?$/, '');
        const text = names[DEATH_KEYS[base] ?? `death.${base}`]
            ?.replace('%1$s', (_, at: number, all: string) => !at || all.slice(0, at).toLowerCase().includes(player.toLowerCase()) ? '' : player)
            .replace('%2$s', base === 'attack.badRespawnPoint.message' ? `[${names['death.attack.badRespawnPoint.link']}]` : '%2$s')
            .replace(/\s+/g, ' ').trim();
        if (text && !text.includes('%')) return text.charAt(0).toUpperCase() + text.slice(1);
        return translateText(this.pretty(base.replace(/^(attack|fell)\.(accident\.)?/, '')
            .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase()));
    }

    private activity(p: Place): Row[] {
        const rows: Row[] = [];
        const counts = p.counts ?? {}, highs = p.highs ?? {}, lows = p.lows ?? {};
        const number = (n: number) => n.toLocaleString('en-US');
        const add = (label: string, value: string, amount: number) => rows.push({ label, value, amount });
        const count = (key: string, label: string) => { if (counts[key]) add(label, number(counts[key]), counts[key]); };
        const high = (key: string, label: string, unit = '') => { if (highs[key]) add(label, number(highs[key]) + unit, highs[key]); };

        add(translateText('Play Time'), this.duration(playTime(p)), playTime(p));
        const complete = playTime(p) - p.time < 60_000;
        const afk = counts['afk'] ?? 0;
        if (afk > 0) {
            const active = Math.max(0, playTime(p) - afk);
            add(translateText('Active Time'), this.duration(active), active);
            add(translateText('AFK Time'), this.duration(afk), afk);
        }
        if (p.sessions > 0) {
            add(translateText('Sessions'), String(p.sessions), p.sessions);
            add(translateText('Longest Session'), this.duration(p.longest), p.longest);
            add(translateText('Last Session'), this.duration(p.current ?? 0), p.current ?? 0);
            add(translateText('Average Session'), this.duration(p.time / Math.max(1, p.sessions)), 0);
        }
        const life = Math.max(highs['longest_life'] ?? 0, p.life ?? 0);
        if (life > 0) add(translateText('Longest Life'), this.duration(life), life);
        if (complete && p.first > 0) add(translateText('First Played'), this.date(p.first), p.first);
        if (p.last > 0) add(translateText('Last Played'), this.date(p.last), p.last);
        const days = Object.keys(p.days ?? {}).length;
        if (complete && days > 0) add(translateText('Days Played'), String(days), 0);
        for (const group of [p.dimensions, p.modes])
            for (const [key, time] of Object.entries(group ?? {}))
                add(this.game(key), this.duration(time), time);

        for (const [key, v] of Object.entries(counts))
            if (key.startsWith('distance.'))
                add(`${translateText('Distance')} · ${this.game(key.slice('distance.'.length))}`, `${number(Math.floor(v / 100))} ${translateText('blocks')}`, v);
        high('farthest', translateText('Farthest From 0 0'), ' ' + translateText('blocks'));
        if (highs['y_max'] !== undefined) add(translateText('Highest Y'), number(highs['y_max']), highs['y_max']);
        if (lows['y_min'] !== undefined) add(translateText('Lowest Y'), number(lows['y_min']), lows['y_min']);
        count('dimension_changes', translateText('Dimension Changes'));
        high('elytra_distance', translateText('Longest Elytra Flight'), ' ' + translateText('blocks'));
        if (highs['elytra_speed']) add(translateText('Fastest Elytra Speed'), `${(highs['elytra_speed'] / 10).toFixed(1)} ${translateText('blocks/s')}`, highs['elytra_speed']);

        high('total_placed', translateText('Blocks Placed'));
        high('total_mined', translateText('Blocks Mined'));
        high('total_crafted', translateText('Items Crafted'));
        high('advancements', this.official('gui.advancements', 'Advancements'));
        high('xp_level', translateText('Highest XP Level'));

        const deaths = new Map<string, number>();
        for (const [key, v] of Object.entries(counts)) {
            if (!key.startsWith('deaths.')) continue;
            const cause = this.cause(key.slice('deaths.'.length));
            deaths.set(cause, (deaths.get(cause) ?? 0) + v);
        }
        for (const [cause, v] of deaths) add(`${translateText('Deaths')} · ${cause}`, number(v), v);

        count('chat', translateText('Chat Messages'));
        count('private_messages', translateText('Private Messages'));
        count('commands', translateText('Commands'));
        if (p.met?.length) add(translateText('Players Met'), number(p.met.length), p.met.length);
        count('signs', translateText('Signs Edited'));
        count('books', translateText('Books Written'));
        count('screenshots', translateText('Screenshots'));
        count('clicks.left', translateText('Left Clicks'));
        count('clicks.right', translateText('Right Clicks'));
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
            const at = [...ITEM_COLUMNS, ...MOB_COLUMNS].indexOf(parts.kind);
            const kind = [...this.itemLabels(), ...this.mobLabels()][at] ?? this.pretty(parts.kind);
            rows.push({ label: `${kind} · ${target}`, value: counter.formatted, amount: counter.raw });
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
        return new Date(ms).toLocaleString(activeLocale(), { dateStyle: 'medium', timeStyle: 'short' });
    }
}
