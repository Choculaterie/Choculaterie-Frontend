import { Component, computed, input } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';

interface MessagePart {
    text: string;
    href?: string;
    giveaway?: boolean;
    external?: boolean;
}

const SITE_HOSTS = ['choculaterie.com', 'www.choculaterie.com'];
const MAX_LINK_LENGTH = 48;

function linkPart(raw: string): MessagePart {
    let url: URL;
    try { url = new URL(raw); } catch { return { text: raw }; }
    const external = !SITE_HOSTS.includes(url.hostname);
    const label = raw.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
    return {
        text: label.length > MAX_LINK_LENGTH ? `${label.slice(0, MAX_LINK_LENGTH - 1)}…` : label,
        href: url.href,
        giveaway: !external && /^\/giveaway\/[A-Za-z0-9]+\/?$/.test(url.pathname),
        external,
    };
}

export function messageParts(message: string): MessagePart[] {
    const parts: MessagePart[] = [];
    let last = 0;
    for (const match of message.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
        const raw = match[0].replace(/[.,!?;:'")\]}]+$/, '');
        if (match.index > last) parts.push({ text: message.slice(last, match.index) });
        parts.push(linkPart(raw));
        last = match.index + raw.length;
    }
    if (last < message.length) parts.push({ text: message.slice(last) });
    return parts;
}

@Component({
    selector: 'app-live-message-text',
    standalone: true,
    imports: [TPipe],
    template: `@for (p of parts(); track $index) {@if (p.href) {<a [href]="p.href" [class.giveaway]="p.giveaway" [attr.target]="p.external ? '_blank' : null" [attr.rel]="p.external ? 'noopener noreferrer' : null">{{ p.giveaway ? ('Claim giveaway' | t) : p.text }}</a>} @else {<span>{{ p.text }}</span>}}`,
    styles: [`
        :host { min-width: 0; overflow-wrap: anywhere; }
        span { white-space: pre-wrap; }
        a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
        a:hover { text-decoration-thickness: 2px; }
        a.giveaway {
            display: inline-block; padding: 0.1rem 0.75rem; border: 1px solid currentColor;
            border-radius: 999px; text-decoration: none; white-space: nowrap;
        }
        a.giveaway:hover { background: color-mix(in srgb, currentColor 18%, transparent); }
    `],
})
export class LiveMessageTextComponent {
    readonly message = input.required<string>();
    readonly parts = computed(() => messageParts(this.message()));
}
