import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { NavigationStart, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminService } from '../../api/admin';
import { AdminGiveaway, BillingService, GiveawayClaim } from '../../api/billing';
import { TPipe } from '../../core/i18n/t.pipe';
import { ToastService } from '../../core/services/toast.service';
import { AdminUserDialogComponent, loadAdminUserDialogData } from './admin-user-dialog.component';

export interface GiveawayClaimsDialogData {
    giveaway: AdminGiveaway;
    claims: GiveawayClaim[];
}

@Component({
    selector: 'app-giveaway-claims-dialog',
    standalone: true,
    imports: [DatePipe, MatButtonModule, MatDialogModule, TPipe],
    template: `
        <h2 mat-dialog-title>{{ 'Claimed' | t }} {{ data.claims.length }} / {{ data.giveaway.maxClaims }}</h2>
        <mat-dialog-content>
            <ol>
                @for (c of data.claims; track c.userId) {
                <li>
                    <span class="number">{{ $index + 1 }}.</span>
                    <button type="button" class="name" (click)="openUser(c.userId)">{{ c.userName ?? c.userId }}</button>
                    <span class="date">{{ c.claimedAt | date:'medium' }}</span>
                </li>
                }
            </ol>
        </mat-dialog-content>
        <mat-dialog-actions align="end">
            <button mat-stroked-button mat-dialog-close>{{ 'Close' | t }}</button>
        </mat-dialog-actions>
    `,
    styles: [`
        ol { list-style: none; margin: 0; padding: 0; }
        li { display: flex; align-items: baseline; gap: 0.5rem; padding: 0.6rem 0; }
        li + li { border-top: 1px solid var(--mat-sys-outline-variant); }
        .name {
            flex: 1;
            min-width: 0;
            padding: 0;
            border: 0;
            background: none;
            color: var(--mat-sys-primary);
            font: inherit;
            font-weight: 500;
            text-align: left;
            overflow-wrap: anywhere;
            cursor: pointer;
        }
        .name:hover { text-decoration: underline; }
        .number, .date { color: var(--mat-sys-on-surface-variant); }
        .date { font-size: 0.8rem; text-align: right; }
    `],
})
export class GiveawayClaimsDialogComponent {
    readonly data = inject<GiveawayClaimsDialogData>(MAT_DIALOG_DATA);
    private adminApi = inject(AdminService);
    private billingApi = inject(BillingService);
    private http = inject(HttpClient);
    private dialog = inject(MatDialog);
    private toast = inject(ToastService);
    private opening = false;

    constructor() {
        const dialogRef = inject(MatDialogRef<GiveawayClaimsDialogComponent>);
        inject(Router).events.pipe(takeUntilDestroyed()).subscribe((event) => {
            if (event instanceof NavigationStart) dialogRef.close();
        });
    }

    openUser(userId: string): void {
        if (this.opening) return;
        this.opening = true;
        loadAdminUserDialogData(this.adminApi, this.billingApi, this.http, userId).pipe(
            finalize(() => this.opening = false),
        ).subscribe({
            next: (data) => this.dialog.open(AdminUserDialogComponent, { data, width: '900px', maxWidth: '95vw', maxHeight: '90vh' }),
            error: () => this.toast.error('Failed to load user details.'),
        });
    }
}
