import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';

export interface ImageZoomData {
    src: string;
    square?: boolean;
}

export function openImageZoom(dialog: MatDialog, data: ImageZoomData) {
    return dialog.open(ImageZoomDialogComponent, { data, panelClass: 'image-zoom-dialog', maxWidth: '95vw' });
}

@Component({
    selector: 'app-image-zoom-dialog',
    template: `<img [src]="data.src" alt="" draggable="false" [class.square]="data.square" [class.pixelated]="pixelated()"
        (load)="loaded($event)" (click)="ref.close()" />`,
    styles: `
        :host { display: block; cursor: zoom-out; }
        img { display: block; max-width: 90vw; max-height: 80vh; object-fit: contain; border-radius: 8px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, .5); }
        img.square { width: min(512px, 80vh, 90vw); height: min(512px, 80vh, 90vw); }
        img.pixelated { image-rendering: pixelated; }
    `,
})
export class ImageZoomDialogComponent {
    readonly data = inject<ImageZoomData>(MAT_DIALOG_DATA);
    readonly ref = inject(MatDialogRef<ImageZoomDialogComponent>);
    readonly pixelated = signal(false);

    loaded(event: Event) {
        const img = event.target as HTMLImageElement;
        this.pixelated.set(img.naturalWidth > 0 && img.naturalWidth <= 256);
    }
}
