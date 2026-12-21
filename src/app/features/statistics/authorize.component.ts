import { Component, ElementRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatIconModule } from '@angular/material/icon';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { SessionService } from '../../core/services/session.service';
import { environment } from '../../environments/environment';
import { TPipe } from '../../core/i18n/t.pipe';

@Component({
    imports: [MatTooltipModule, MatButtonModule, MatCardModule, MatDividerModule, MatIconModule, LoadingSpinnerComponent, DatePipe, RouterLink, TPipe],
    styleUrl: '../save-manager/save-manager-authorize.component.scss',
    templateUrl: './authorize.component.html',
})
export class StatisticsAuthorizeComponent {
    readonly session = inject(SessionService);
    private http = inject(HttpClient);
    private id = inject(ActivatedRoute).snapshot.paramMap.get('flowId');
    private url = environment.apiProjectBasePath + '/api/Statistics/connection/' + this.id;
    readonly busy = signal(false);
    readonly state = signal<'loading' | 'pending' | 'approved' | 'denied' | 'expired' | 'error'>('loading');
    private el = inject(ElementRef);
    private keyPositionLocked = false;
    readonly statisticsKey = signal('');
    readonly showManualKey = signal(false);
    readonly copiedKey = signal(false);
    expiresAt = '';

    constructor() {
        if (!/^[0-9a-f-]{36}$/i.test(this.id ?? '')) { this.state.set('expired'); return; }
        this.http.get<{ expiresAt: string }>(this.url + '/info').subscribe({
            next: flow => { this.expiresAt = flow.expiresAt; this.state.set('pending'); },
            error: err => this.state.set(err.status === 404 ? 'expired' : 'error'),
        });
    }

    toggleManualKey(): void {
        if (!this.keyPositionLocked && !this.showManualKey()) {
            const page = this.el.nativeElement.querySelector('.authorize-page') as HTMLElement;
            if (page) {
                page.style.marginTop = getComputedStyle(page).marginTop;
                page.style.marginBottom = '2rem';
            }
            this.keyPositionLocked = true;
        }
        this.showManualKey.update(v => !v);
    }

    copyKey(): void {
        const key = this.statisticsKey();
        if (!key) return;
        navigator.clipboard.writeText(key).then(() => {
            this.copiedKey.set(true);
            setTimeout(() => this.copiedKey.set(false), 2000);
        });
    }

    respond(approve: boolean) {
        if (this.busy() || this.state() !== 'pending') return;
        this.busy.set(true);
        this.http.post<{ statisticsKey?: string }>(this.url + (approve ? '' : '/cancel'), null).subscribe({
            next: result => {
                if (approve) this.statisticsKey.set(result?.statisticsKey ?? '');
                this.state.set(approve ? 'approved' : 'denied');
            },
            error: err => this.state.set([404, 409].includes(err.status) ? 'expired' : 'error'),
        });
    }
}
