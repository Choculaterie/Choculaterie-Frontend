import { tKey } from '../../core/i18n/translation.store';
import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AdminGiveaway, BillingService, GiveawayClaim } from '../../api/billing';
import { TPipe } from '../../core/i18n/t.pipe';
import { translateText } from '../../core/i18n/translation.store';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { UserLinkComponent } from '../../shared/components/user-link/user-link.component';
import { PagedList } from './paged-list';

@Component({
    selector: 'app-admin-giveaways',
    standalone: true,
    imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule,
        MatInputModule, MatPaginatorModule, MatTableModule, MatTooltipModule, TPipe, EmptyStateComponent,
        LoadingSpinnerComponent, UserLinkComponent],
    template: `
<mat-card appearance="outlined">
    <mat-card-header><mat-card-title>{{ 'New giveaway link' | t }}</mat-card-title></mat-card-header>
    <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="create()" class="inline-form">
            <mat-form-field appearance="outline" class="number-field">
                <mat-label>{{ 'Months each' | t }}</mat-label>
                <input matInput type="number" min="1" max="12" step="1" formControlName="months" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="number-field">
                <mat-label>{{ 'Number of users' | t }}</mat-label>
                <input matInput type="number" min="1" max="10000" step="1" formControlName="maxClaims" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="note-field">
                <mat-label>{{ 'Private note (optional)' | t }}</mat-label>
                <input matInput maxlength="100" formControlName="note" />
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="form.invalid || creating()">
                <mat-icon svgIcon="mc:math/plus" matButtonIcon></mat-icon> <span>{{ 'Create link' | t }}</span>
            </button>
        </form>
    </mat-card-content>
</mat-card>

@if (loading()) {
<app-loading-spinner />
} @else if (!giveaways().length) {
<app-empty-state icon="/icons/ui/question_mark!.svg" [title]="'No giveaways' | t" [subtitle]="'Create a link above' | t" />
} @else {
<div class="table-scroll settle-in">
    <table mat-table [dataSource]="giveaways()" class="giveaway-table">
        <ng-container matColumnDef="link">
            <th mat-header-cell *matHeaderCellDef>{{ 'Link' | t }}</th>
            <td mat-cell *matCellDef="let g">
                <div class="link-cell">
                    <span>{{ g.link }}</span>
                    <button mat-icon-button (click)="copy(g.link)" [matTooltip]="'Copy link' | t">
                        <mat-icon svgIcon="mc:ui/overlapping_sheets"></mat-icon>
                    </button>
                </div>
                @if (g.note) {<div class="muted note">{{ g.note }}</div>}
            </td>
        </ng-container>
        <ng-container matColumnDef="months">
            <th mat-header-cell *matHeaderCellDef>{{ 'Months' | t }}</th>
            <td mat-cell *matCellDef="let g">{{ g.months }}</td>
        </ng-container>
        <ng-container matColumnDef="claimed">
            <th mat-header-cell *matHeaderCellDef>{{ 'Claimed' | t }}</th>
            <td mat-cell *matCellDef="let g">
                <button mat-button class="claimed-btn" [disabled]="!g.claimCount" (click)="toggleClaims(g)" [matTooltip]="'Show who claimed' | t">
                    {{ g.claimCount }} / {{ g.maxClaims }}
                </button>
                @if (openCode() === g.code) {
                <ol class="claims">
                    @for (c of claims(); track c.userId) {
                    <li><app-user-link [username]="c.userName ?? c.userId" /> <span class="muted">{{ c.claimedAt | date:'medium' }}</span></li>
                    }
                </ol>
                }
            </td>
        </ng-container>
        <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>{{ 'Status' | t }}</th>
            <td mat-cell *matCellDef="let g">{{ status(g) | t }}</td>
        </ng-container>
        <ng-container matColumnDef="created">
            <th mat-header-cell *matHeaderCellDef>{{ 'Created' | t }}</th>
            <td mat-cell *matCellDef="let g">{{ g.createdAt | date:'mediumDate' }}</td>
        </ng-container>
        <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let g">
                @if (status(g) === 'Active') {
                <button mat-button color="warn" (click)="end(g)">{{ 'End' | t }}</button>
                }
            </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns;"></tr>
    </table>
</div>
<mat-paginator [length]="pager.total()" [pageSize]="pager.pageSize()" [pageIndex]="pager.pageIndex()"
    [pageSizeOptions]="[25, 50, 100]" (page)="pager.onPage($event)" showFirstLastButtons />
}
`,
    styles: [`
        :host { display: flex; flex-direction: column; gap: 1rem; padding: 1.5rem 0; }
        mat-card-content { padding: 1rem; }
        .inline-form { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
        .number-field { width: 160px; }
        .note-field { flex: 1 1 220px; }
        .table-scroll { width: 100%; overflow-x: auto; }
        .giveaway-table { width: 100%; }
        .link-cell { display: flex; align-items: center; gap: 0.25rem; white-space: nowrap; }
        .muted { color: var(--mat-sys-on-surface-variant); font-size: 0.8rem; }
        .claimed-btn { margin-left: -12px; min-width: 0; }
        .note { padding-bottom: 0.6rem; }
        .claims .muted { margin-left: 0.5rem; }
        .claims { margin: 0.25rem 0 0.75rem; padding-left: 1.5rem; max-height: 260px; overflow-y: auto; }
    `],
})
export class AdminGiveawaysComponent implements OnInit {
    private billing = inject(BillingService);
    private toast = inject(ToastService);
    private dialog = inject(MatDialog);

    readonly columns = ['link', 'months', 'claimed', 'status', 'created', 'actions'];
    readonly giveaways = signal<AdminGiveaway[]>([]);
    readonly loading = signal(true);
    readonly creating = signal(false);
    readonly openCode = signal<string | null>(null);
    readonly claims = signal<GiveawayClaim[]>([]);
    readonly pager = new PagedList<AdminGiveaway>(inject(HttpClient), '/api/Admin/giveaways/paged', this.giveaways, this.loading);

    readonly form = inject(FormBuilder).nonNullable.group({
        months: [3, [Validators.required, Validators.min(1), Validators.max(12), Validators.pattern(/^\d+$/)]],
        maxClaims: [10, [Validators.required, Validators.min(1), Validators.max(10000), Validators.pattern(/^\d+$/)]],
        note: ['', Validators.maxLength(100)],
    });

    ngOnInit(): void {
        this.pager.load();
    }

    status(g: AdminGiveaway): string {
        if (g.endedAt) return tKey('Ended');
        return g.claimCount >= g.maxClaims ? tKey('All claimed') : tKey('Active');
    }

    create(): void {
        if (this.form.invalid || this.creating()) return;
        const { months, maxClaims, note } = this.form.getRawValue();
        this.creating.set(true);
        this.billing.adminCreateGiveaway(months, maxClaims, note.trim() || null).subscribe({
            next: (g) => {
                this.creating.set(false);
                this.form.controls.note.reset();
                this.pager.reload();
                this.copy(g.link);
            },
            error: (err) => {
                this.creating.set(false);
                this.toast.error(err?.error?.message ?? translateText('Could not create the giveaway.'));
            },
        });
    }

    toggleClaims(g: AdminGiveaway): void {
        if (this.openCode() === g.code) return this.openCode.set(null);
        this.billing.adminGetGiveawayClaims(g.code).subscribe({
            next: (list) => { this.claims.set(list); this.openCode.set(g.code); },
            error: () => this.toast.error(translateText('Could not load who claimed.')),
        });
    }

    end(g: AdminGiveaway): void {
        const data: ConfirmDialogData = {
            title: translateText('End this giveaway?'),
            message: translateText('Nobody else can claim this link. Premium that was already claimed is kept.'),
            confirmText: translateText('End'),
            warn: true,
        };
        this.dialog.open(ConfirmDialogComponent, { data }).afterClosed().subscribe((ok) => {
            if (!ok) return;
            this.billing.adminEndGiveaway(g.code).subscribe({
                next: (ended) => this.giveaways.update((list) => list.map((x) => x.code === ended.code ? ended : x)),
                error: (err) => this.toast.error(err?.error?.message ?? translateText('Could not end the giveaway.')),
            });
        });
    }

    async copy(link: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(link);
            this.toast.success(translateText('Giveaway link copied'));
        } catch {
            this.toast.error(translateText('Could not copy to the clipboard.'));
        }
    }
}
