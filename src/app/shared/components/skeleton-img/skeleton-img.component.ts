import { Component, computed, effect, input, output, signal } from '@angular/core';

@Component({
    selector: 'app-skeleton-img',
    standalone: true,
    host: {
        '[style.border-radius]': 'borderRadius()',
    },
    template: `
        @if (!shown()) {
        <div class="skeleton-placeholder" [style.height]="height()" [style.border-radius]="borderRadius()"></div>
        }
        @if (src()) {
        <img
            [src]="src()"
            [alt]="alt()"
            [class.loaded]="shown()"
            [style.height]="height()"
            [style.object-fit]="objectFit() ?? 'cover'"
            [attr.fetchpriority]="fetchPriority()"
            [attr.crossorigin]="crossOrigin()"
            (load)="onLoad($event)"
            (error)="loaded.set(true); imageError.emit()"
        />
        }
    `,
    styles: [`
        :host { display: block; position: relative; overflow: hidden; }

        .skeleton-placeholder {
            width: 100%;
            overflow: hidden;
            animation: shimmer 1.5s infinite;
            background: linear-gradient(
                90deg,
                var(--mat-sys-surface-variant) 25%,
                var(--mat-sys-surface-container-highest) 50%,
                var(--mat-sys-surface-variant) 75%
            );
            background-size: 200% 100%;
        }

        @keyframes shimmer {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
        }

        img {
            display: block;
            width: 100%;
            opacity: 0;
            transition: opacity 0.3s ease;
        }

        img.loaded {
            opacity: 1;
        }
    `],
})
export class SkeletonImgComponent {
    src = input.required<string | null>();
    alt = input('');
    height = input('160px');
    borderRadius = input('inherit');
    objectFit = input<string | null>('cover');
    fetchPriority = input<'high' | 'low' | 'auto'>('auto');
    crossOrigin = input<'anonymous' | null>(null);
    hold = input(false);
    imageLoad = output<HTMLImageElement>();
    imageError = output<void>();

    readonly loaded = signal(false);
    readonly shown = computed(() => this.loaded() && this.objectFit() !== null && !this.hold());

    onLoad(event: Event): void {
        this.loaded.set(true);
        this.imageLoad.emit(event.target as HTMLImageElement);
    }

    constructor() {
        effect(() => {
            this.src();
            this.loaded.set(false);
        });
    }
}
