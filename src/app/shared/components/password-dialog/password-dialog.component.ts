import { Component, inject, signal } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { FormsModule } from '@angular/forms';

export interface PasswordDialogData {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
}

@Component({
    selector: 'app-password-dialog',
    standalone: true,
    imports: [TPipe, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, FormsModule],
    styles: [
        '[matPrefix] { margin-right: 8px; }',
    ],
    template: `
        <h2 mat-dialog-title>{{ data.title | t }}</h2>
        <mat-dialog-content>
            <p>{{ data.message | t }}</p>
            <mat-form-field appearance="outline" style="width: 100%; margin-top: 0.5rem;">
                <mat-label>{{ 'Password' | t }}</mat-label>
                <input matInput type="password" [(ngModel)]="password" (keyup.enter)="submit()"
                    [disabled]="loading()" />
                <mat-icon svgIcon="mc:ui/lock" matPrefix style="margin-right: 8px;"></mat-icon>
            </mat-form-field>
            @if (error()) {
            <p style="color: var(--mat-sys-error); font-size: 0.85rem; margin-top: -0.5rem;">{{ error() | t }}</p>
            }
        </mat-dialog-content>
        <mat-dialog-actions align="end">
            <button mat-stroked-button [mat-dialog-close]="null" [disabled]="loading()">
                {{ (data.cancelText || 'Cancel') | t }}
            </button>
            <button mat-flat-button (click)="submit()" [disabled]="!password || loading()">
                @if (loading()) { <img src="loading.gif" alt="" class="btn-loading-gif" /> } @else { {{ (data.confirmText || 'Confirm') | t }} }
            </button>
        </mat-dialog-actions>
    `,
})
export class PasswordDialogComponent {
    data = inject<PasswordDialogData>(MAT_DIALOG_DATA);
    private dialogRef = inject(MatDialogRef<PasswordDialogComponent>);

    password = '';
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);

    submit(): void {
        if (!this.password) return;
        this.dialogRef.close(this.password);
    }
}
