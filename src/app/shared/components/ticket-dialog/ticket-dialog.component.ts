import { Component, effect, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TPipe } from '../../../core/i18n/t.pipe';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ContactService } from '../../../api/contact';
import { NotificationsService } from '../../../api/notifications';
import type { ContactTicketResponse } from '../../../api/generated.schemas';
import { LoadingSpinnerComponent } from '../loading-spinner/loading-spinner.component';
import { TicketConversationComponent } from '../ticket-conversation/ticket-conversation.component';

export interface TicketDialogData {
    ticketId: number;
    title: string;
}

@Component({
    selector: 'app-ticket-dialog',
    standalone: true,
    imports: [TPipe, MatDialogModule, MatButtonModule, MatIconModule, LoadingSpinnerComponent, TicketConversationComponent],
    template: `
<div mat-dialog-title class="title-row">
    <span>{{ ticket()?.title ?? data.title }}</span>
    <button mat-icon-button mat-dialog-close [attr.aria-label]="'Close' | t">
        <mat-icon svgIcon="mc:letters/X"></mat-icon>
    </button>
</div>
@if (ticket(); as t) {
<app-ticket-conversation [ticket]="t" (ticketChange)="ticket.set($event)" [load]="load" [send]="send" />
} @else {
<mat-dialog-content>
    @if (failed()) {
    <p class="failed">{{ 'This ticket is no longer available.' | t }}</p>
    } @else {
    <app-loading-spinner />
    }
</mat-dialog-content>
}
    `,
    styles: [`
        .title-row {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 1rem;
            padding-top: 1rem;
            padding-bottom: 0.75rem;
            overflow-wrap: anywhere;
        }
        .title-row::before { display: none; }
        .title-row span { flex: 1; text-align: left; line-height: 1.4; padding-top: calc((40px - 1.4em) / 2); }
        .title-row button { flex-shrink: 0; margin-right: -4px; }
        .failed { margin: 0; padding: 2rem 0; text-align: center; }
    `],
})
export class TicketDialogComponent {
    readonly data = inject<TicketDialogData>(MAT_DIALOG_DATA);
    private contactApi = inject(ContactService);
    private notificationsApi = inject(NotificationsService);
    private realtime = inject(RealtimeService);

    readonly ticket = signal<ContactTicketResponse | null>(null);
    readonly failed = signal(false);

    readonly load = () => this.contactApi.getApiContactTicketsId(this.data.ticketId);
    readonly send = (text: string) => this.contactApi.postApiContactTicketsIdReply(this.data.ticketId, { reply: text });

    constructor() {
        this.load().subscribe({
            next: (t) => this.ticket.set(t),
            error: () => this.failed.set(true),
        });

        effect(() => {
            if (!this.ticket()) return;
            for (const n of this.realtime.userNotifications()) {
                if (n.isRead || n.type !== 'ticket_reply' || !n.data?.startsWith(`{"ticketId":${this.data.ticketId},`)) continue;
                this.realtime.markUserNotificationRead(n.id);
                this.notificationsApi.postApiNotificationsIdRead(n.id as number).subscribe();
            }
        });
    }
}
