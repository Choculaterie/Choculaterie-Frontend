import { EmojifyPipe } from '../../pipes/emojify.pipe';
import { Component, input, inject, computed, signal, effect } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { SchematicListItemResponse } from '../../../api/generated.schemas';
import { UserLinkComponent } from '../user-link/user-link.component';
import { NumberFormatPipe } from '../../pipes/number-format.pipe';
import { SkeletonImgComponent } from '../skeleton-img/skeleton-img.component';
import { environment } from '../../../environments/environment';
import { ImageRevealQueue } from './image-reveal-queue';


@Component({
    selector: 'app-schematic-card',
    standalone: true,
    imports: [EmojifyPipe, TPipe, 
        RouterLink,
        DatePipe,
        MatCardModule,
        MatIconModule,
        MatChipsModule,
        MatButtonModule,
        MatTooltipModule,
        UserLinkComponent,
        NumberFormatPipe,
        SkeletonImgComponent,
    ],
    templateUrl: './schematic-card.component.html',
    styleUrl: './schematic-card.component.scss',
})
export class SchematicCardComponent {
    private static readonly imageFitCache = new Map<string, 'cover' | 'contain'>();

    schematic = input.required<SchematicListItemResponse>();
    priority = input<'high' | 'low' | 'auto'>('auto');
    private router = inject(Router);
    readonly revealQueue = inject(ImageRevealQueue, { optional: true });
    readonly loadAllowed = computed(() => !this.revealQueue || this.revealQueue.canLoad(this.schematic().id));
    readonly held = computed(() => !!this.revealQueue && !this.revealQueue.isRevealed(this.schematic().id));

    readonly imageUrl = computed(() => {
        const filePath = this.schematic().filePath;
        if (!filePath) {
            return null;
        }
        const url = filePath.startsWith('http')
            ? filePath
            : `${environment.apiBasePath}/images/schematics/${filePath.split('/').map(encodeURIComponent).join('/')}`;
        return url.replace('/images/schematics/', '/images/schematics/thumb/640/');
    });
    readonly imageFit = signal<'cover' | 'contain' | null>(null);

    constructor() {
        effect(() => {
            const url = this.imageUrl();
            this.imageFit.set(url ? SchematicCardComponent.imageFitCache.get(url) ?? null : null);
        });
    }

    onImageLoad(img: HTMLImageElement): void {
        this.revealQueue?.markDone(this.schematic().id);
        const url = this.imageUrl();
        if (!url || this.imageFit() !== null) {
            return;
        }
        const fit = this.isTransparent(img) ? 'contain' : 'cover';
        SchematicCardComponent.imageFitCache.set(url, fit);
        this.imageFit.set(fit);
    }

    private isTransparent(img: HTMLImageElement): boolean {
        try {
            const size = 64;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) { return false; }
            ctx.drawImage(img, 0, 0, size, size);
            const data = ctx.getImageData(0, 0, size, size).data;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] < 255) { return true; }
            }
            return false;
        } catch {
            return false;
        }
    }

    private readonly maxTags = 3;
    visibleTags = computed(() => this.schematic().tags.slice(0, this.maxTags));
    hiddenTags = computed(() => this.schematic().tags.slice(this.maxTags));
    hasOverflowTags = computed(() => this.schematic().tags.length > this.maxTags);

    onTagClick(event: Event, tag: string): void {
        event.stopPropagation();
        event.preventDefault();
        this.router.navigate(['/schematics'], { queryParams: { tag } });
    }

    onTypeClick(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.router.navigate(['/schematics'], { queryParams: { type: this.schematic().schematicType } });
    }

    onViewOriginal(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.router.navigate(['/schematics', this.schematic().forked]);
    }
}
