import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { TPipe } from '../../core/i18n/t.pipe';
import {
    MAT_DIALOG_DATA, MatDialogModule,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AdminService } from '../../api/admin';
import { BillingService } from '../../api/billing';
import { ToastService } from '../../core/services/toast.service';
import { TicketConversationComponent } from '../../shared/components/ticket-conversation/ticket-conversation.component';
import type { ContactTicketResponse } from '../../api/generated.schemas';
import { MatDialog } from '@angular/material/dialog';
import { AdminUserDialogComponent, loadAdminUserDialogData } from './admin-user-dialog.component';

export interface AdminTicketDialogData {
    ticket: ContactTicketResponse;
    onChange?: (ticket: ContactTicketResponse) => void;
}

@Component({
    selector: 'app-admin-ticket-dialog',
    standalone: true,
    imports: [TPipe, 
        MatDialogModule,
        MatButtonModule,
        MatIconModule,
        TicketConversationComponent,
    ],
    template: `
<div mat-dialog-title class="ticket-dlg-title">
    <div class="ticket-heading">
        <span>{{ ticket().title }}</span>
        @if (!ticket().userId) {
        <span class="anonymous-hint">{{ 'Anonymous ticket. Replies are saved but the submitter has no inbox.' | t }}</span>
        }
    </div>
    <div class="title-actions">
        <button mat-icon-button mat-dialog-close [attr.aria-label]="'Close' | t">
            <mat-icon svgIcon="mc:letters/X"></mat-icon>
        </button>
    </div>
</div>

<app-ticket-conversation [ticket]="ticket()" (ticketChange)="onTicketChange($event)" [staffView]="true" (submitterClick)="openUserDetail()"
    [load]="load" [send]="send" />
    `,
    styles: [`
        .ticket-dlg-title {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 1rem;
            padding-top: 1rem;
            padding-bottom: 0.75rem;
        }
        .ticket-dlg-title::before { display: none; }
        .ticket-heading {
            display: flex;
            flex: 1;
            flex-direction: column;
            align-items: flex-start;
            text-align: left;
            line-height: 1.4;
            padding-top: calc((40px - 1.4em) / 2);
            gap: 0.35rem;
            min-width: 0;
            overflow-wrap: anywhere;
        }
        .title-actions {
            display: flex;
            flex-shrink: 0;
            margin-right: -4px;
        }
        .anonymous-hint {
            font-size: 0.82rem;
            font-weight: 400;
            line-height: 1.4;
            opacity: 0.7;
        }
    `],
})
export class AdminTicketDialogComponent {
    private adminApi = inject(AdminService);
    private billingApi = inject(BillingService);
    private http = inject(HttpClient);
    private toast = inject(ToastService);
    private dialog = inject(MatDialog);
    private raw = inject<AdminTicketDialogData>(MAT_DIALOG_DATA);

    readonly ticket = signal<ContactTicketResponse>(this.raw.ticket);

    readonly load = () => this.adminApi.getApiAdminTicketsId(this.ticket().id as number);
    readonly send = (text: string) => this.adminApi.postApiAdminTicketsIdReply(this.ticket().id as number, { reply: text });

    onTicketChange(updated: ContactTicketResponse): void {
        this.ticket.set({ ...updated, isRead: true });
        this.raw.onChange?.(this.ticket());
        if (!updated.isRead) this.adminApi.postApiAdminTicketsIdRead(updated.id as number).subscribe();
    }

    openUserDetail(): void {
        const t = this.ticket();
        if (!t.userId) return;
        loadAdminUserDialogData(this.adminApi, this.billingApi, this.http, t.userId as string).subscribe({
            next: (u) => {
                this.dialog.open(AdminUserDialogComponent, {
                    data: u,
                    width: '900px',
                    maxWidth: '95vw',
                    maxHeight: '90vh',
                });
            },
            error: () => this.toast.error('Failed to load user details.'),
        });
    }
}
