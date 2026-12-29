import { Injectable, computed, signal } from '@angular/core';
import { loadTranslations } from '@angular/localize';
import { environment } from '../../environments/environment';
import { getLocale, SOURCE_LOCALE } from './locale';

interface CatalogKey {
    id: string;
    sourceText: string;
}

const PLACEHOLDER = /\$\{[A-Za-z0-9_.]+\}/;
const fixedLength = (source: string) => source.split(PLACEHOLDER).join('').length;
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const map = signal<Record<string, string>>({});
const active = signal(getLocale());
export const activeLocale = active.asReadonly();
let requested = '';

const patterns = computed(() => Object.entries(map())
    .filter(([source]) => PLACEHOLDER.test(source))
    .sort(([a], [b]) => fixedLength(b) - fixedLength(a))
    .map(([source, translated]) => ({
        names: [...source.matchAll(new RegExp(PLACEHOLDER, 'g'))].map((m) => m[0]),
        regex: new RegExp(`^${source.split(PLACEHOLDER).map(escapeRegex).join('(.*?)')}$`, 's'),
        translated,
    })));

const filled = computed(() => {
    patterns();
    return new Map<string, string>();
});

export const tKey = (text: string): string => text;
export const tKeys = (...texts: string[]): string[] => texts;

export function translateText(text: string): string {
    const exact = map()[text];
    if (exact || !text || !patterns().length) return exact ?? text;
    const cached = filled().get(text);
    if (cached !== undefined) return cached;
    let result = text;
    for (const { names, regex, translated } of patterns()) {
        const match = regex.exec(text);
        if (!match) continue;
        result = translated.replace(new RegExp(PLACEHOLDER, 'g'), (name) => match[names.indexOf(name) + 1] ?? name);
        break;
    }
    if (filled().size > 2000) filled().clear();
    filled().set(text, result);
    return result;
}

export async function loadTranslationMap(locale: string = getLocale()): Promise<void> {
    requested = locale;
    if (locale === SOURCE_LOCALE) {
        active.set(locale);
        map.set({});
        return;
    }

    const [bundle, catalog] = await Promise.all([
        fetch(`${environment.apiBasePath}/api/Translations/bundle/${locale}`)
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({})),
        fetch('/assets/i18n-messages.json')
            .then((r) => (r.ok ? r.json() : { keys: [] }))
            .catch(() => ({ keys: [] })),
    ]) as [Record<string, string>, { keys: CatalogKey[] }];

    if (requested !== locale) return;

    const byText: Record<string, string> = {};
    for (const k of catalog.keys ?? []) {
        const translated = bundle[k.id];
        if (translated) byText[k.sourceText] = translated;
    }

    if (Object.keys(bundle).length) {
        try {
            loadTranslations(bundle);
        } catch {
        }
    }

    active.set(locale);
    map.set(byText);
}

@Injectable({ providedIn: 'root' })
export class TranslationStore {
    load(locale: string = getLocale()): Promise<void> {
        return loadTranslationMap(locale);
    }
}
