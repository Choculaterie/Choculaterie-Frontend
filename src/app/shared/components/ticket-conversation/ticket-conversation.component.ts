import {
    Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, model, output, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { EMPTY, Observable, catchError, exhaustMap, filter, interval } from 'rxjs';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../core/services/toast.service';
import type { ContactTicketResponse } from '../../../api/generated.schemas';
import { openImageZoom } from '../image-zoom-dialog/image-zoom-dialog.component';
import { TicketImgPipe, UserImgPipe, ticketImageUrl, userImageUrl } from '../../pipes/image-url.pipe';

const REFRESH_INTERVAL = 10_000;

interface ConversationEntry {
    key: string;
    body: string;
    mine: boolean;
    isStaff: boolean;
    username: string | null;
    avatar: string | null;
    createdAt: string;
    images: string[];
    contact: string | null;
}

@Component({
    selector: 'app-ticket-conversation',
    standalone: true,
    imports: [
        TPipe, DatePipe, FormsModule, TextFieldModule, MatDialogModule, MatButtonModule,
        MatFormFieldModule, MatIconModule, MatInputModule, MatTooltipModule, TicketImgPipe, UserImgPipe,
    ],
    templateUrl: './ticket-conversation.component.html',
    styleUrl: './ticket-conversation.component.scss',
})
export class TicketConversationComponent {
    private toast = inject(ToastService);
    private destroyRef = inject(DestroyRef);
    private dialog = inject(MatDialog);

    readonly ticket = model.required<ContactTicketResponse>();
    readonly staffView = input(false);
    readonly load = input.required<() => Observable<ContactTicketResponse>>();
    readonly send = input.required<(text: string) => Observable<ContactTicketResponse>>();

    readonly submitterClick = output<void>();

    readonly draft = signal('');
    readonly sending = signal(false);
    readonly canSend = computed(() => !this.sending() && !!this.draft().trim());

    private readonly thread = viewChild.required<ElementRef<HTMLElement>>('thread');

    readonly entries = computed<ConversationEntry[]>(() => {
        const t = this.ticket();
        const staffView = this.staffView();
        return [
            {
                key: 'ticket', body: t.description, mine: !staffView, isStaff: false, username: t.username,
                avatar: t.userFilePath ?? null, createdAt: t.createdAt, images: t.imagePaths, contact: t.contact,
            },
            ...(t.messages ?? []).map(m => ({
                key: String(m.id), body: m.body, mine: m.isStaff === staffView, isStaff: m.isStaff, username: m.username,
                avatar: m.userFilePath, createdAt: m.createdAt, images: [], contact: null,
            })),
        ];
    });

    private readonly entryCount = computed(() => this.entries().length);

    constructor() {
        afterNextRender(() => this.scrollToLatest());

        let shown = 0;
        effect(() => {
            const count = this.entryCount();
            const grew = shown > 0 && count > shown;
            shown = count;
            if (grew) untracked(() => this.followNewMessage());
        });

        interval(REFRESH_INTERVAL).pipe(
            filter(() => !document.hidden && !this.sending()),
            exhaustMap(() => this.load()().pipe(catchError(() => EMPTY))),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe(fresh => this.merge(fresh));
    }

    zoom(paths: string[], index: number): void {
        openImageZoom(this.dialog, { images: paths.map(ticketImageUrl), index });
    }

    zoomAvatar(path: string): void {
        openImageZoom(this.dialog, { images: [userImageUrl(path)], square: true });
    }

    onEnter(event: Event): void {
        const e = event as KeyboardEvent;
        if (e.shiftKey || e.isComposing || matchMedia('(pointer: coarse)').matches) return;
        e.preventDefault();
        this.submit();
    }

    submit(): void {
        if (!this.canSend()) return;
        this.sending.set(true);
        this.send()(this.draft().trim()).subscribe({
            next: (updated) => {
                this.draft.set('');
                this.sending.set(false);
                this.merge(updated);
            },
            error: (err) => {
                this.sending.set(false);
                this.toast.error(err.error?.message ?? err.error?.detail ?? 'Failed to send reply.');
            },
        });
    }

    private merge(fresh: ContactTicketResponse): void {
        const current = this.ticket();
        if ((fresh.messages?.length ?? 0) < (current.messages?.length ?? 0)) return;
        this.ticket.set({ ...fresh, imagePaths: current.imagePaths });
    }

    private followNewMessage(): void {
        const el = this.thread().nativeElement;
        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        if (nearBottom || this.entries().at(-1)?.mine) setTimeout(() => this.scrollToLatest());
    }

    private scrollToLatest(): void {
        const el = this.thread().nativeElement;
        el.scrollTop = el.scrollHeight;
    }
}
