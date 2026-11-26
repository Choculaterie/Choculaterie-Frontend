import { Injectable, NgZone, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ScrollRestoreService {
    private readonly router = inject(Router);
    private readonly zone = inject(NgZone);
    private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
    private stop: (() => void) | null = null;

    init(): void {
        if (!this.browser) return;
        this.router.events
            .pipe(filter((e): e is Scroll => e instanceof Scroll))
            .subscribe((e) => {
                this.stop?.();
                if (e.position && !e.anchor) this.zone.runOutsideAngular(() => this.restore(e.position![1]));
            });
    }

    private restore(y: number): void {
        const started = performance.now();
        let reachedAt: number | null = null;
        let frame = 0;
        const cancel = () => this.stop?.();
        const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
        this.stop = () => {
            cancelAnimationFrame(frame);
            events.forEach((ev) => window.removeEventListener(ev, cancel));
            this.stop = null;
        };
        events.forEach((ev) => window.addEventListener(ev, cancel, { passive: true }));
        const step = () => {
            const now = performance.now();
            const maxY = document.documentElement.scrollHeight - window.innerHeight;
            if (maxY >= y - 1) {
                if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
                reachedAt ??= now;
            }
            if (now - started > 6000 || (reachedAt !== null && now - reachedAt > 800)) {
                this.stop?.();
                return;
            }
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    }
}
