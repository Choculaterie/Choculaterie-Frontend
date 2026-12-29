import { Component, ElementRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, fromEvent } from 'rxjs';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoadingSpinnerComponent } from '../loading-spinner/loading-spinner.component';

export interface ImageZoomData {
    images: string[];
    index?: number;
    square?: boolean;
}

export function openImageZoom(dialog: MatDialog, data: ImageZoomData) {
    return dialog.open<ImageZoomDialogComponent, ImageZoomData>(ImageZoomDialogComponent, {
        data, panelClass: 'image-zoom-dialog', maxWidth: '95vw', autoFocus: 'dialog',
    });
}

@Component({
    selector: 'app-image-zoom-dialog',
    imports: [MatButtonModule, MatIconModule, MatTooltipModule, TPipe, LoadingSpinnerComponent],
    host: {
        '[class.square]': 'data.square',
        '(document:keydown.arrowleft)': 'step(-1)',
        '(document:keydown.arrowright)': 'step(1)',
        '(click)': 'ref.close()',
    },
    template: `
        <div class="frame" [class.zoomed]="zoom() > 1" (click)="onFrameClick($event)" (wheel)="onWheel($event)"
            (pointerdown)="onDragStart($event)" (pointermove)="onDrag($event)" (pointerup)="dragFrom = null" (pointercancel)="dragFrom = null">
            @if (loading()) {
            <app-loading-spinner bare class="loading" />
            }
            <img [src]="src()" alt="" draggable="false" [class.pixelated]="pixelated()" [class.hidden]="loading()"
                [style.transform]="transform()" (load)="loaded($event)" (error)="settledSrc.set(src())" />
        </div>
        @if (!data.square) {
        <div class="toolbar" (click)="$event.stopPropagation()">
            @if (count > 1) {
            <button mat-icon-button type="button" class="previous" [matTooltip]="'Previous' | t" matTooltipPosition="above"
                [attr.aria-label]="'Previous' | t" (click)="step(-1)">
                <mat-icon svgIcon="mc:arrows/arrow_left"></mat-icon>
            </button>
            <span class="counter">{{ index() + 1 }}<span class="total"> / {{ count }}</span></span>
            <button mat-icon-button type="button" class="next" [matTooltip]="'Next' | t" matTooltipPosition="above"
                [attr.aria-label]="'Next' | t" (click)="step(1)">
                <mat-icon svgIcon="mc:arrows/arrow_right"></mat-icon>
            </button>
            <span class="divider"></span>
            }
            <button mat-icon-button type="button" class="zoom-out" [disabled]="zoom() <= 1" [matTooltip]="'Zoom out' | t"
                matTooltipPosition="above" [attr.aria-label]="'Zoom out' | t" (click)="zoomTo(zoom() - 0.5)">
                <mat-icon svgIcon="mc:math/mdash"></mat-icon>
            </button>
            <button type="button" class="zoom-level" [matTooltip]="'Fit to screen' | t" matTooltipPosition="above"
                (click)="zoomTo(1)">{{ percent() }}</button>
            <button mat-icon-button type="button" class="zoom-in" [disabled]="zoom() >= maxZoom" [matTooltip]="'Zoom in' | t"
                matTooltipPosition="above" [attr.aria-label]="'Zoom in' | t" (click)="zoomTo(zoom() + 0.5)">
                <mat-icon svgIcon="mc:math/plus"></mat-icon>
            </button>
            <span class="divider external"></span>
            <a mat-icon-button class="external" [href]="src()" target="_blank" rel="noopener" [matTooltip]="'Open in new tab' | t"
                matTooltipPosition="above" [attr.aria-label]="'Open in new tab' | t">
                <mat-icon svgIcon="mc:misc/globe"></mat-icon>
            </a>
            <span class="divider"></span>
            <button mat-icon-button type="button" class="close" [matTooltip]="'Close' | t" matTooltipPosition="above"
                [attr.aria-label]="'Close' | t" (click)="ref.close()">
                <mat-icon svgIcon="mc:letters/X"></mat-icon>
            </button>
        </div>
        }
    `,
    styles: `
        :host { display: block; cursor: zoom-out; }
        .frame {
            position: relative;
            width: min(1200px, 90vw);
            height: min(675px, 80vh, 100vw);
            border-radius: 12px;
            overflow: hidden;
            background: var(--mat-sys-surface-container);
            box-shadow: 0 8px 32px rgba(0, 0, 0, .5);
        }
        :host(.square) .frame { width: min(512px, 80vh, 90vw); height: min(512px, 80vh, 90vw); border-radius: 8px; background: none; }
        img { display: block; width: 100%; height: 100%; object-fit: contain; }
        img.pixelated { image-rendering: pixelated; }
        img.hidden { visibility: hidden; }
        .loading { position: absolute; inset: 0; display: grid; place-items: center; }
        .frame.zoomed { cursor: grab; touch-action: none; }
        .frame.zoomed:active { cursor: grabbing; }
        .toolbar {
            display: flex;
            align-items: center;
            gap: 4px;
            width: fit-content;
            margin: 12px auto 0;
            padding: 4px;
            border: 1px solid var(--mat-sys-outline-variant);
            border-radius: 16px;
            background: var(--mat-sys-surface-container-high);
            color: var(--mat-sys-on-surface);
            font-size: 1rem;
            line-height: 40px;
            cursor: default;
        }
        .counter { min-width: 52px; text-align: center; white-space: nowrap; }
        .total { opacity: 0.6; }
        .zoom-level {
            min-width: 60px;
            height: 40px;
            padding: 0 6px;
            border: 0;
            border-radius: 12px;
            background: none;
            color: inherit;
            font: inherit;
            cursor: pointer;
        }
        @media (hover: hover) {
            .zoom-level:hover { background: color-mix(in srgb, var(--mat-sys-on-surface) 10%, transparent); }
        }
        .divider { flex: none; width: 1px; height: 24px; background: var(--mat-sys-outline-variant); }
        @media (max-width: 480px) {
            .toolbar { gap: 0; }
            .external { display: none; }
        }
    `,
})
export class ImageZoomDialogComponent {
    readonly data = inject<ImageZoomData>(MAT_DIALOG_DATA);
    readonly ref = inject<MatDialogRef<ImageZoomDialogComponent>>(MatDialogRef);
    readonly indexChange = output<number>();
    private host = inject<ElementRef<HTMLElement>>(ElementRef);
    readonly count = this.data.images.length;
    readonly index = signal(this.data.index ?? 0);
    readonly maxZoom = 5;
    readonly zoom = signal(1);
    readonly percent = computed(() => `${Math.round(this.zoom() * 100)}%`);
    readonly pan = signal({ x: 0, y: 0 });
    readonly transform = computed(() => `translate(${this.pan().x}px, ${this.pan().y}px) scale(${this.zoom()})`);
    dragFrom: { x: number; y: number } | null = null;
    private dragged = false;
    readonly src = computed(() => this.data.images[this.index()]);
    readonly settledSrc = signal('');
    readonly loading = computed(() => this.settledSrc() !== this.src());
    readonly pixelated = signal(false);

    constructor() {
        fromEvent<KeyboardEvent>(document, 'keydown', { capture: true })
            .pipe(filter(event => event.key === 'Escape'), takeUntilDestroyed())
            .subscribe(event => {
                event.stopPropagation();
                this.ref.close();
            });
    }

    step(by: number): void {
        if (this.count < 2) return;
        this.zoomTo(1);
        this.index.update(i => (i + by + this.count) % this.count);
        this.indexChange.emit(this.index());
    }

    zoomTo(level: number): void {
        const next = Math.min(this.maxZoom, Math.max(1, level));
        const ratio = next / this.zoom();
        this.zoom.set(next);
        this.panTo(this.pan().x * ratio, this.pan().y * ratio);
    }

    onWheel(event: WheelEvent): void {
        if (this.data.square) return;
        event.preventDefault();
        this.zoomTo(this.zoom() * Math.exp(-event.deltaY * 0.0015));
    }

    onDragStart(event: PointerEvent): void {
        this.dragged = false;
        if (this.zoom() <= 1) return;
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        this.dragFrom = { x: event.clientX - this.pan().x, y: event.clientY - this.pan().y };
    }

    onDrag(event: PointerEvent): void {
        if (!this.dragFrom) return;
        this.dragged = true;
        this.panTo(event.clientX - this.dragFrom.x, event.clientY - this.dragFrom.y);
    }

    onFrameClick(event: Event): void {
        if (this.zoom() > 1 || this.dragged) event.stopPropagation();
    }

    private panTo(x: number, y: number): void {
        const frame = this.host.nativeElement.querySelector('.frame')!;
        const limitX = frame.clientWidth * (this.zoom() - 1) / 2;
        const limitY = frame.clientHeight * (this.zoom() - 1) / 2;
        this.pan.set({ x: Math.max(-limitX, Math.min(limitX, x)), y: Math.max(-limitY, Math.min(limitY, y)) });
    }

    loaded(event: Event): void {
        const img = event.target as HTMLImageElement;
        this.pixelated.set(img.naturalWidth > 0 && img.naturalWidth <= 256);
        this.settledSrc.set(img.getAttribute('src') ?? '');
    }
}
