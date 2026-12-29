import { openImageZoom } from '../../shared/components/image-zoom-dialog/image-zoom-dialog.component';
import { StatisticsComponent } from '../statistics/statistics.component';
import { TabLinksDirective } from '../../shared/directives/tab-links.directive';
import { queryInt, updateQuery } from '../../shared/utils/url-state';
import { SubscriptionActionsService } from '../../core/services/subscription-actions.service';
import { Component, OnInit, OnDestroy, inject, signal, computed, effect, Injector, ElementRef, ViewChild, afterNextRender } from '@angular/core';
import { TPipe } from '../../core/i18n/t.pipe';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { DatePipe, Location } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators, AsyncValidatorFn, AbstractControl, ValidationErrors } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { environment } from '../../environments/environment';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSelectModule } from '@angular/material/select';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';
import { CdkDragDrop, CdkDrag, CdkDropList, CdkDragHandle, moveItemInArray } from '@angular/cdk/drag-drop';
import { of, timer } from 'rxjs';
import { switchMap, map, catchError } from 'rxjs/operators';
import { UserBrowseService } from '../../api/user-browse';
import { UsersService } from '../../api/users';
import { SchematicsService } from '../../api/schematics';
import { ReportsService } from '../../api/reports';
import { SecurityKeysService } from '../../api/security-keys';
import { SaveManagerService } from '../../api/save-manager';
import { PasswordResetService } from '../../api/password-reset';
import { LinkingService } from '../../api/linking';
import { BillingService, OwnSubscriptionResponse } from '../../api/billing';
import type {
    OwnProfileResponse, PublicProfileResponse, UserProfileResponse,
    SchematicListItemResponse, PublicUserListItemResponse,
    SecurityKeyResponse, SaveListItemResponse, SaveQuotaResponse,
} from '../../api/generated.schemas';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { SchematicCardComponent } from '../../shared/components/schematic-card/schematic-card.component';
import { UserCardComponent } from '../../shared/components/user-card/user-card.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ReportDialogComponent, ReportDialogData, ReportDialogResult } from '../../shared/components/report-dialog/report-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { SaveVersionsDialogComponent, SaveVersionsDialogData } from '../../shared/components/save-versions-dialog/save-versions-dialog.component';
import { PasswordDialogComponent, PasswordDialogData } from '../../shared/components/password-dialog/password-dialog.component';
import { ImageCropperDialogComponent, CropperDialogData, CropperDialogResult } from '../../shared/components/image-cropper-dialog/image-cropper-dialog.component';
import { SkinViewerDialogComponent, type SkinViewerDialogData } from '../../shared/components/skin-viewer/skin-viewer-dialog.component';
import { DiscordCardDialogComponent, type DiscordCardDialogData } from '../../shared/components/discord-card/discord-card-dialog.component';
import { OgMetaService } from '../../core/services/og-meta.service';
import { SessionService } from '../../core/services/session.service';
import { ToastService } from '../../core/services/toast.service';
import { UserImgPipe, userImageUrl } from '../../shared/pipes/image-url.pipe';
import { FileSizePipe } from '../../shared/pipes/file-size.pipe';
import { MarkdownPipe } from '../../shared/pipes/markdown.pipe';
import { SkeletonImgComponent } from '../../shared/components/skeleton-img/skeleton-img.component';
import { Badge, BADGE_LABELS, BADGE_ICONS, ROLE_LABELS, resolveBadge } from '../../core/enums';
import { translateText } from '../../core/i18n/translation.store';
import { PROFILE, USERS, DIALOGS, AUTH, COMMON } from '../../i18n/labels';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
    simpleReddit, simpleInstagram, simpleTiktok,
    simpleFacebook, simpleX,
} from '@ng-icons/simple-icons';
import { matfMinecraftColored } from '@ng-icons/material-file-icons/colored';
import { MatIconModule } from '@angular/material/icon';
import { McIconPipe } from '../../shared/pipes/mc-icon.pipe';

const MAX_IMAGE_MB = 15;
const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024;

type Audience = 'everyone' | 'starred' | 'nobody';

export const PROFILE_TAB = { schematics: 0, starred: 1, statistics: 2, account: 3, saveManager: 4, securityKeys: 5 } as const;

@Component({
    selector: 'app-public-profile',
    standalone: true,
    imports: [StatisticsComponent, MatIconModule, McIconPipe, TabLinksDirective, TPipe,
        DatePipe,
        RouterLink,
        FormsModule,
        ReactiveFormsModule,
        MatCardModule,
        MatFormFieldModule,
        MatInputModule,
        MatButtonModule,
        MatProgressBarModule,
        MatChipsModule,
        MatDividerModule,
        MatTabsModule,
        MatTableModule,
        MatTooltipModule,
        MatSelectModule,
        MatPaginatorModule,
        CdkDrag,
        CdkDropList,
        CdkDragHandle,
        LoadingSpinnerComponent,
        SchematicCardComponent,
        UserCardComponent,
        EmptyStateComponent,
        UserImgPipe,
        FileSizePipe,
        MarkdownPipe,
        NgIconComponent,
        SkeletonImgComponent,
    ],
    viewProviders: [provideIcons({
        simpleReddit, simpleInstagram, simpleTiktok,
        simpleFacebook, simpleX,
        matfMinecraftColored,
    })],
    templateUrl: './public-profile.component.html',
    styleUrl: './public-profile.component.scss',
})
export class PublicProfileComponent implements OnInit, OnDestroy {
    private fb = inject(FormBuilder);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private usersApi = inject(UsersService);
    private userBrowseApi = inject(UserBrowseService);
    private schematicsApi = inject(SchematicsService);
    private http = inject(HttpClient);
    private reportsApi = inject(ReportsService);
    private securityKeysApi = inject(SecurityKeysService);
    private saveManagerApi = inject(SaveManagerService);
    private passwordResetApi = inject(PasswordResetService);
    private linkingApi = inject(LinkingService);
    private billingApi = inject(BillingService);
    private injector = inject(Injector);
    private dialog = inject(MatDialog);
    private toast = inject(ToastService);
    private location = inject(Location);
    private ogMeta = inject(OgMetaService);
    session = inject(SessionService);

    badgeLabel(badge: unknown): string { const n = resolveBadge(badge); return n != null ? translateText(BADGE_LABELS[n]) : ''; }

    badgeTooltip(b: { badge: number; locale?: string | null; number?: number | null }): string {
        const label = this.badgeLabel(b.badge);
        if (b.number) return `${label} #${b.number}`;
        return b.locale ? `${label} (${b.locale.toUpperCase()})` : label;
    }
    readonly ownedBadges = computed(() => {
        const list = ((this.ownProfile() as any)?.badges ?? []) as { badge: unknown }[];
        return [...new Set(list.map((b) => resolveBadge(b.badge)).filter((n): n is number => n != null))];
    });

    readonly shownBadges = computed(() => {
        const hidden = ((this.ownProfile() as any)?.hiddenBadges ?? []) as number[];
        return this.ownedBadges().filter((b) => !hidden.includes(b));
    });

    readonly shownBadgeLabels = computed(() => {
        const shown = this.shownBadges();
        return shown.length ? shown.map((b) => this.badgeLabel(b)).join(', ') : translateText('None');
    });

    setShownBadges(values: number[]): void {
        const hidden = this.ownedBadges().filter((b) => !values.includes(b));
        const before = { own: this.ownProfile(), quick: this.quickProfile(), enriched: this.enrichedProfile() };
        this.applyHiddenBadges(hidden);
        this.http.put<OwnProfileResponse>('/api/Users/me/hidden-badges', { badges: hidden }).subscribe({
            next: (updated) => {
                this.ownProfile.set(updated);
                this.session.setProfile(updated);
            },
            error: () => {
                this.ownProfile.set(before.own);
                this.quickProfile.set(before.quick);
                this.enrichedProfile.set(before.enriched);
                this.toast.error('Could not update your badges.');
            },
        });
    }

    private applyHiddenBadges(hidden: number[]): void {
        const own = this.ownProfile();
        if (!own) return;
        this.ownProfile.set({ ...own, hiddenBadges: hidden } as OwnProfileResponse);
        const all = ((own as any).badges ?? []) as { badge: unknown }[];
        const visible = all.filter((b) => !hidden.includes(resolveBadge(b.badge) ?? -1));
        const withBadges = <T>(p: T | null): T | null => p ? ({ ...p, badges: visible } as T) : p;
        this.quickProfile.set(withBadges(this.quickProfile()));
        this.enrichedProfile.set(withBadges(this.enrichedProfile()));
    }

    badgeIcon(badge: unknown): string { const n = resolveBadge(badge); return n != null ? BADGE_ICONS[n] : '/icons/ui/start.svg'; }

    readonly isAdminRoleOnly = computed(() => this.session.user()?.role?.toLowerCase() === 'admin');

    isPremiumBadge(badge: unknown): boolean { return resolveBadge(badge) === Badge.Premium; }

    onBadgeClick(badge: unknown): void {
        if (!this.isPremiumBadge(badge)) return;
        if (this.isOwnProfile()) {
            this.selectedTab.set(PROFILE_TAB.saveManager);
            setTimeout(() => this.scrollToSection('premium'), 300);
            setTimeout(() => this.highlightSection.set('premium-badge'), 900);
            setTimeout(() => this.highlightSection.set(null), 2400);
        } else {
            this.router.navigate(['/premium']);
        }
    }

    roleLabel(role: unknown): string { const l = ROLE_LABELS[role as string]; return l ? translateText(l) : String(role ?? ''); }

    memberYears(p: any): number | null {
        if (!p?.registrationDate) return null;
        const diff = Date.now() - new Date(p.registrationDate).getTime();
        return Math.max(0, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)));
    }

    openSkinViewer(username: string): void {
        this.dialog.open(SkinViewerDialogComponent, {
            data: { username } as SkinViewerDialogData,
            width: '90vw',
            maxWidth: '760px',
            panelClass: 'litematic-viewer-dialog',
        });
    }

    openDiscordCard(username: string): void {
        this.dialog.open(DiscordCardDialogComponent, {
            data: { username } as DiscordCardDialogData,
            width: '90vw',
            maxWidth: '420px',
        });
    }

    private static readonly PIXEL_LOGOS = new Set(['youtube', 'discord', 'twitch', 'github', 'matrix', 'website']);
    private static readonly BRAND_ICONS: Record<string, string> = {
        twitter: 'simpleX', x: 'simpleX',
        reddit: 'simpleReddit', instagram: 'simpleInstagram',
        tiktok: 'simpleTiktok', facebook: 'simpleFacebook',
    };
    pixelLogo(platform: string): string {
        const p = platform.toLowerCase();
        return PublicProfileComponent.PIXEL_LOGOS.has(p) ? `mc:logos/${p}` : '';
    }
    socialIcon(platform: string): string {
        return PublicProfileComponent.BRAND_ICONS[platform.toLowerCase()] ?? '';
    }
    isBrandIcon(platform: string): boolean {
        return !!PublicProfileComponent.BRAND_ICONS[platform.toLowerCase()];
    }

    readonly isOwnProfile = signal(false);
    readonly profileUsername = signal('');
    readonly starredView = signal<'schematics' | 'users'>('schematics');

    setStarredView(view: 'schematics' | 'users'): void {
        this.starredView.set(view);
        const params = new URLSearchParams(window.location.search);
        if (view === 'users') params.set('starred', 'users'); else params.delete('starred');
        const qs = params.toString();
        this.location.replaceState(window.location.pathname + (qs ? '?' + qs : ''));
    }
    readonly statsPublic = signal(false);
    readonly statsAudience = signal<Audience>('everyone');
    readonly starredAudience = signal<Audience>('everyone');
    readonly audiences: { value: Audience; label: string }[] = [
        { value: 'everyone', label: 'Everyone' },
        { value: 'starred', label: 'Users I starred' },
        { value: 'nobody', label: 'No one' },
    ];
    readonly starredVisible = signal(false);
    readonly privacySaving = signal(false);
    readonly statisticsTab = computed(() => this.isOwnProfile() || this.starredVisible() ? PROFILE_TAB.statistics : PROFILE_TAB.starred);
    private readonly privacyUrl = environment.apiProjectBasePath + '/api/Privacy';

    private loadPrivacy(username: string): void {
        this.statsPublic.set(false);
        this.statsAudience.set('everyone');
        this.starredAudience.set('everyone');
        if (this.isOwnProfile()) {
            this.http.get<{ statistics: Audience; starred: Audience }>(this.privacyUrl).subscribe({
                next: res => {
                    if (this.profileUsername() !== username) return;
                    this.statsAudience.set(res.statistics);
                    this.starredAudience.set(res.starred);
                },
                error: () => {},
            });
            return;
        }
        this.http.get<{ public: boolean }>(`${environment.apiProjectBasePath}/api/Statistics/visibility/${encodeURIComponent(username)}`).subscribe({
            next: res => { if (this.profileUsername() === username) this.statsPublic.set(res.public); },
            error: () => {},
        });
    }

    setPrivacy(setting: 'statistics' | 'starred', value: Audience): void {
        const target = setting === 'statistics' ? this.statsAudience : this.starredAudience;
        const previous = target();
        target.set(value);
        this.privacySaving.set(true);
        this.http.put<{ statistics: Audience; starred: Audience }>(this.privacyUrl, { [setting]: value }).subscribe({
            next: res => {
                this.statsAudience.set(res.statistics);
                this.starredAudience.set(res.starred);
                this.privacySaving.set(false);
            },
            error: () => {
                target.set(previous);
                this.privacySaving.set(false);
                this.toast.error('Could not update your privacy settings.');
            },
        });
    }
    openZoom(path: string | null | undefined, avatar: boolean): void {
        if (!path) return;
        openImageZoom(this.dialog, { images: [userImageUrl(path)], square: avatar });
    }
    readonly loading = signal(true);
    readonly error = signal('');
    readonly selectedTab = signal(0);
    readonly highlightSection = signal<string | null>(null);

    readonly quickProfile = signal<PublicProfileResponse | null>(null);
    readonly enrichedProfile = signal<UserProfileResponse | null>(null);

    readonly ownProfile = signal<OwnProfileResponse | null>(null);

    readonly displayProfile = computed<any>(() => {
        if (this.isOwnProfile()) {
            const own = this.ownProfile() as any;
            if (!own) return own;
            const hidden: number[] = own.hiddenBadges ?? [];
            const badges = (own.badges ?? []).filter((b: { badge: unknown }) => !hidden.includes(resolveBadge(b.badge) ?? -1));
            const single = resolveBadge(own.badge);
            return { ...own, badges, badge: single != null && hidden.includes(single) ? null : own.badge };
        }
        return this.enrichedProfile() ?? this.quickProfile();
    });

    readonly loadingContent = signal(true);
    readonly schematics = signal<SchematicListItemResponse[]>([]);
    readonly likedSchematics = signal<SchematicListItemResponse[]>([]);
    readonly likedUsers = signal<PublicUserListItemResponse[]>([]);

    private gridResizeObserver?: ResizeObserver;
    private readonly numColumns = signal(1);
    @ViewChild(StatisticsComponent) private statistics?: StatisticsComponent;
    @ViewChild('schematicGrid') private schematicGrid?: ElementRef<HTMLElement>;
    readonly loadingSchematics = signal(true);
    readonly schematicsPage = signal(0);
    readonly schematicsPageSize = signal(24);
    readonly schematicsTotalCount = signal(0);
    readonly pagedSchematics = computed(() => this.reorderForRowFirst(this.schematics(), this.numColumns()));

    private loadSchematics(username: string): void {
        this.loadingSchematics.set(true);
        this.schematicsApi.getApiSchematicsUserUsernameSchematics(username, {
            page: this.schematicsPage() + 1,
            pageSize: this.schematicsPageSize(),
        }).subscribe({
            next: (res) => {
                this.schematics.set(res.items);
                this.schematicsTotalCount.set(res.totalCount as any);
                this.loadingSchematics.set(false);
            },
            error: () => this.loadingSchematics.set(false),
        });
    }

    onSchematicsPageChange(event: PageEvent): void {
        if (event.pageSize !== this.schematicsPageSize()) this.schematicsPageSize.set(event.pageSize);
        this.schematicsPage.set(event.pageIndex);
        updateQuery(this.location, {
            page: event.pageIndex > 0 ? event.pageIndex + 1 : null,
            pageSize: event.pageSize !== 24 ? event.pageSize : null,
        });
        const username = this.route.snapshot.paramMap.get('username');
        if (username) this.loadSchematics(username);
    }

    private reorderForRowFirst(items: SchematicListItemResponse[], numCols: number): SchematicListItemResponse[] {
        const n = items.length;
        if (numCols <= 1 || n <= numCols) return items;
        const baseRows = Math.floor(n / numCols);
        const extraCols = n % numCols;
        const result: SchematicListItemResponse[] = [];
        for (let c = 0; c < numCols; c++) {
            const colRows = c < extraCols ? baseRows + 1 : baseRows;
            for (let r = 0; r < colRows; r++) {
                const origIdx = r * numCols + c;
                if (origIdx < n) result.push(items[origIdx]);
            }
        }
        return result;
    }

    private attachGridObserver(): void {
        const el = this.schematicGrid?.nativeElement;
        if (!el) return;
        this.gridResizeObserver?.disconnect();
        this.gridResizeObserver = new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width ?? el.clientWidth;
            const cols = Math.max(1, Math.floor((width + 16) / (260 + 16)));
            if (cols !== this.numColumns()) this.numColumns.set(cols);
        });
        this.gridResizeObserver.observe(el);
    }

    private usernameAvailableValidator(): AsyncValidatorFn {
        return (control) => {
            const value = control.value?.trim();
            if (!value || value === this.ownProfile()?.username) return of(null);
            return timer(300).pipe(
                switchMap(() => this.usersApi.getApiUsersCheckUsernameUsername(value)),
                map((res: any) => res.isAvailable ? null : { usernameTaken: true }),
                catchError(() => of(null)),
            );
        };
    }

    private emailAvailableValidator(): AsyncValidatorFn {
        return (control) => {
            const value = control.value?.trim();
            if (!value || value === this.ownProfile()?.email) return of(null);
            return timer(300).pipe(
                switchMap(() => this.usersApi.getApiUsersCheckEmailEmail(value)),
                map((res: any) => res.isAvailable ? null : { emailTaken: true }),
                catchError(() => of(null)),
            );
        };
    }

    readonly editStep = signal<'form' | 'confirm'>('form');
    readonly editLoading = signal(false);
    readonly pendingEmail = signal<string | null>(null);
    emailForm = this.fb.nonNullable.group({
        email: this.fb.nonNullable.control('', {
            validators: [Validators.required, Validators.email],
            asyncValidators: [this.emailAvailableValidator()],
        }),
    });
    confirmForm = this.fb.nonNullable.group({ code: ['', Validators.required] });

    readonly securityKeys = signal<SecurityKeyResponse[]>([]);
    readonly loadingKeys = signal(true);
    readonly registeringKey = signal(false);
    newKeyName = '';
    secKeyColumns = ['keyName', 'dateAdded', 'lastUsed', 'useCount', 'actions'];

    readonly saves = signal<SaveListItemResponse[]>([]);
    readonly saveQuota = signal<SaveQuotaResponse | null>(null);
    readonly loadingSaves = signal(true);
    readonly downloadingIds = signal(new Set<string>());
    readonly saveVerified = signal(false);
    readonly verifyingSave = signal(false);
    saveColumns = ['worldName', 'fileSizeBytes', 'createdAt', 'updatedAt', 'actions'];

    readonly subscription = signal<OwnSubscriptionResponse | null>(null);
    readonly loadingSubscription = signal(true);
    readonly cancellingSubscription = inject(SubscriptionActionsService).cancelling;

    readonly resetStep = signal<'request' | 'confirm'>('request');
    private _emailSpamTimer: ReturnType<typeof setTimeout> | null = null;
    private _resetSpamTimer: ReturnType<typeof setTimeout> | null = null;
    readonly resetLoading = signal(false);
    readonly hideResetPassword = signal(true);
    resetForm = this.fb.nonNullable.group({
        code: ['', Validators.required],
        newPassword: ['', [Validators.required, Validators.minLength(6)]],
        confirmPassword: ['', Validators.required],
    }, { validators: [this.passwordMatchValidator] });

    private passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
        const pw = control.get('newPassword')?.value;
        const confirm = control.get('confirmPassword')?.value;
        return pw && confirm && pw !== confirm ? { mismatch: true } : null;
    }

    pwHasUppercase = () => /[A-Z]/.test(this.resetForm.get('newPassword')?.value ?? '');
    pwHasLowercase = () => /[a-z]/.test(this.resetForm.get('newPassword')?.value ?? '');
    pwHasDigit = () => /\d/.test(this.resetForm.get('newPassword')?.value ?? '');
    pwHasSpecial = () => /[^a-zA-Z0-9]/.test(this.resetForm.get('newPassword')?.value ?? '');

    readonly mcLinkData = signal<any>(null);
    readonly mcLoading = signal(false);
    readonly mcTimerSeconds = signal(0);
    private mcTimerHandle: ReturnType<typeof setInterval> | null = null;
    readonly dcLinkData = signal<any>(null);
    readonly dcLoading = signal(false);
    readonly dcTimerSeconds = signal(0);
    private dcTimerHandle: ReturnType<typeof setInterval> | null = null;

    readonly profileSaving = signal(false);
    readonly picUploading = signal(false);
    readonly coverUploading = signal(false);
    readonly dragOver = signal(false);
    readonly editSocialLinks = signal<{ platform: string; url: string }[]>([]);
    readonly socialLinksDirty = signal(false);
    readonly socialSaving = signal(false);
    readonly hasEmptyUrls = computed(() => this.editSocialLinks().some(l => !l.url.trim()));

    readonly usernameChecking = signal(false);
    readonly emailChecking = signal(false);

    profileForm = this.fb.nonNullable.group({
        username: this.fb.nonNullable.control('', {
            validators: [Validators.required, Validators.minLength(3), Validators.maxLength(20), Validators.pattern(/^[a-zA-Z0-9_-]+$/)],
            asyncValidators: [this.usernameAvailableValidator()],
            updateOn: 'change',
        }),
        bio: [''],
    });

    constructor() {
        this.profileForm.get('username')!.statusChanges.subscribe(
            status => this.usernameChecking.set(status === 'PENDING'),
        );
        this.emailForm.get('email')!.statusChanges.subscribe(
            status => this.emailChecking.set(status === 'PENDING'),
        );

        effect(() => {
            if (!this.loadingSchematics() && this.schematics().length > 0) {
                afterNextRender(() => this.attachGridObserver(), { injector: this.injector });
            }
        });
    }

    isAdmin(): boolean {
        return this.session.isAdminOrMod();
    }

    private _dragListeners: { enter: any; over: any; leave: any; drop: any } | null = null;

    ngOnInit(): void {
        const html = document.documentElement;
        const enter = (e: Event) => { e.preventDefault(); if (this.isOwnProfile()) this.dragOver.set(true); };
        const over = (e: Event) => e.preventDefault();
        const leave = (e: DragEvent) => { if ((e as DragEvent).relatedTarget === null) this.dragOver.set(false); };
        const drop = (e: Event) => { e.preventDefault(); this.dragOver.set(false); };
        this._dragListeners = { enter, over, leave, drop };
        html.addEventListener('dragenter', enter, true);
        html.addEventListener('dragover', over, true);
        html.addEventListener('dragleave', leave, true);
        html.addEventListener('drop', drop, true);

        this.route.paramMap.subscribe(params => {
            const username = params.get('username')!;
            this.resetState();
            const currentUser = this.session.user()?.username;
            this.isOwnProfile.set(!!currentUser && currentUser.toLowerCase() === username.toLowerCase());

            const tabParam = parseInt(this.route.snapshot.queryParams['tab'], 10);
            if (!isNaN(tabParam)) this.selectedTab.set(tabParam);
            this.starredView.set(this.route.snapshot.queryParams['starred'] === 'users' ? 'users' : 'schematics');

            const sectionParam = this.route.snapshot.queryParams['section'];
            if (sectionParam === 'premium') this.selectedTab.set(PROFILE_TAB.saveManager);
            if (sectionParam) {

                setTimeout(() => this.scrollToSection(sectionParam), 600);

                setTimeout(() => this.highlightSection.set(sectionParam), 1400);

                setTimeout(() => this.highlightSection.set(null), 5400);
            }

            if (this.isOwnProfile()) {
                this.loadOwnProfile(username);
            } else {
                this.loadPublicProfile(username);
            }
            this.loadSchematics(username);
            this.profileUsername.set(username);
            this.loadPrivacy(username);
        });
    }

    private resetState(): void {
        this.loading.set(true);
        this.error.set('');
        this.loadingContent.set(true);
        this.quickProfile.set(null);
        this.enrichedProfile.set(null);
        this.ownProfile.set(null);
        this.schematics.set([]);
        this.likedSchematics.set([]);
        this.likedUsers.set([]);
        this.selectedTab.set(0);
        this.schematicsPage.set(Math.max(0, queryInt('page', 1) - 1));
        this.schematicsPageSize.set(queryInt('pageSize', 24, [12, 24, 48]));
        this.schematicsTotalCount.set(0);
    }

    private loadOwnProfile(username: string): void {
        const cached = this.session.profile();
        if (cached) {
            this.applyOwnProfile(cached);
        } else {
            this.usersApi.getApiUsersMe().subscribe({
                next: (p) => this.applyOwnProfile(p),
                error: (err) => {
                    this.loading.set(false);
                    this.error.set(err.error?.detail ?? 'Failed to load profile.');
                },
            });
        }

        this.schematicsApi.getApiSchematicsUserUsernameContent(username).subscribe({
            next: (res) => {
                this.likedSchematics.set(res.likedSchematics);
                this.likedUsers.set(res.likedUsers);
                this.loadingContent.set(false);
            },
            error: () => this.loadingContent.set(false),
        });

        this.securityKeysApi.getApiSecurityKeys().subscribe({
            next: (keys) => { this.securityKeys.set(keys); this.loadingKeys.set(false); },
            error: () => this.loadingKeys.set(false),
        });

        this.saveManagerApi.getApiSaveManager().subscribe({
            next: (saves) => { this.saves.set(saves); this.loadingSaves.set(false); },
            error: () => this.loadingSaves.set(false),
        });
        this.saveManagerApi.getApiSaveManagerQuota().subscribe({
            next: (q) => this.saveQuota.set(q),
            error: () => { },
        });

        this.billingApi.getSubscription().subscribe({
            next: (s) => {
                this.subscription.set(s);
                this.loadingSubscription.set(false);
                if (!s?.isPremium && this.route.snapshot.queryParams['checkout'] === 'success') {
                    this.pollForPremium(10);
                }
            },
            error: () => this.loadingSubscription.set(false),
        });
    }

    private pollForPremium(attemptsLeft: number): void {
        if (attemptsLeft <= 0) return;
        setTimeout(() => {
            this.billingApi.getSubscription().subscribe({
                next: (s) => {
                    this.subscription.set(s);
                    if (!s?.isPremium) this.pollForPremium(attemptsLeft - 1);
                },
                error: () => this.pollForPremium(attemptsLeft - 1),
            });
        }, 2000);
    }

    private subscriptionActions = inject(SubscriptionActionsService);
    readonly resumingSubscription = this.subscriptionActions.resuming;

    resumeSubscription(): void {
        this.subscriptionActions.resume().subscribe((s) => { if (s) this.subscription.set(s); });
    }

    cancelSubscription(): void {
        this.subscriptionActions.cancel().subscribe((s) => { if (s) this.subscription.set(s); });
    }

    private applyOwnProfile(p: OwnProfileResponse): void {
        this.ownProfile.set(p);
        this.session.setProfile(p);
        this.ogMeta.setUser({ username: p.username ?? null, biographie: p.biographie ?? null, filePath: p.filePath ?? null });
        this.loading.set(false);
        this.emailForm.patchValue({ email: p.email });
        this.profileForm.patchValue({ username: p.username ?? '', bio: p.biographie ?? '' });
        this.editSocialLinks.set((p.socialLinks ?? []).map(l => ({ platform: l.platform, url: l.url })));
        this.socialLinksDirty.set(false);
    }

    private loadPublicProfile(username: string): void {
        this.usersApi.getApiUsersUsername(username).subscribe({
            next: (res) => {
                this.quickProfile.set(res);
                this.ogMeta.setUser({ username: res.username ?? null, biographie: (res as any).biographie ?? null, filePath: (res as any).filePath ?? null });
                this.likedSchematics.set(res.likedSchematics ?? []);
                this.likedUsers.set(res.likedUsers ?? []);
                this.starredVisible.set(res.starredVisible ?? false);
                this.loadingContent.set(false);
            },
            error: (err) => {
                this.loading.set(false);
                this.loadingContent.set(false);
                this.error.set(err.error?.detail ?? USERS.userNotFound);
            },
        });

        this.userBrowseApi.getApiUserBrowseUsernameProfile(username).subscribe({
            next: (res) => { this.enrichedProfile.set(res); this.loading.set(false); },
            error: () => this.loading.set(false),
        });
    }

    onTabChange(index: number): void {
        this.selectedTab.set(index);
        const params = new URLSearchParams(window.location.search);
        if (index) params.set('tab', String(index)); else params.delete('tab');
        params.delete('section');
        if (index !== PROFILE_TAB.starred || !this.isOwnProfile() && !this.starredVisible()) params.delete('starred');
        if (index === this.statisticsTab()) {
            this.statistics?.restoreView();
        } else {
            for (const key of ['statsWorld', 'statsTab', 'statsQuery', 'statsSort', 'statsDir', 'statsPage', 'statsPageSize', 'listPage', 'listPageSize']) {
                params.delete(key);
            }
        }
        const qs = params.toString();
        this.location.replaceState(window.location.pathname + (qs ? '?' + qs : ''));

        setTimeout(() => {
            const active = document.querySelector('.mat-mdc-tab.mdc-tab--active');
            active?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        });
    }

    private scrollToSection(section: string): void {
        const el = document.getElementById(`${section}-section`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    toggleLike(): void {
        if (!this.session.isAuthenticated()) { this.router.navigate(['/auth/register']); return; }
        const p = this.enrichedProfile()!;
        this.userBrowseApi.postApiUserBrowseUserIdLike(p.id).subscribe({
            next: (res) => {
                this.enrichedProfile.set({ ...p, isLiked: res.isLiked });
                this.toast.success(res.isLiked ? USERS.liked : USERS.likeRemoved, {
                    onUndo: () => this.toggleLike(),
                });
            },
            error: (err) => this.toast.error(err.error?.detail ?? USERS.failedToToggleLike),
        });
    }

    reportUser(): void {
        if (!this.session.isAuthenticated()) { this.router.navigate(['/auth/register']); return; }
        const p = this.enrichedProfile()!;
        const dialogRef = this.dialog.open(ReportDialogComponent, {
            data: { type: 'user', targetId: p.id, targetName: p.username } as ReportDialogData,
            width: '400px',
        });
        dialogRef.afterClosed().subscribe((result: ReportDialogResult | undefined) => {
            if (result) {
                this.reportsApi.postApiReportsUser({ userId: p.id, reason: null }).subscribe({
                    next: () => this.toast.success(USERS.reportSubmitted),
                    error: (err) => this.toast.error(err.error?.detail ?? USERS.failedToReport),
                });
            }
        });
    }

    submitEmail(): void {
        if (this.emailForm.invalid) return;
        this.editLoading.set(true);
        const val = this.emailForm.getRawValue();
        this.usersApi.postApiUsersMeRequestUpdate({ email: val.email }).subscribe({
            next: () => { this.editLoading.set(false); this.pendingEmail.set(val.email); this.editStep.set('confirm'); this.scheduleEmailSpamHint(); },
            error: (err) => { this.editLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.profileUpdateFailed); },
        });
    }

    submitConfirm(): void {
        if (this.confirmForm.invalid || !this.pendingEmail()) return;
        this.editLoading.set(true);
        this.usersApi.postApiUsersMeConfirmUpdate({ code: this.confirmForm.getRawValue().code as string, email: this.pendingEmail()! }).subscribe({
            next: (updated) => {
                this.editLoading.set(false);
                this.ownProfile.set(updated); this.session.setProfile(updated);
                this.clearEmailSpamHint();
                this.editStep.set('form'); this.pendingEmail.set(null);
                this.toast.success(PROFILE.emailUpdated); this.confirmForm.reset();
            },
            error: (err) => { this.editLoading.set(false); this.toast.error(err.error?.detail ?? AUTH.invalidOrExpiredCode); },
        });
    }

    cancelConfirm(): void { this.clearEmailSpamHint(); this.editStep.set('form'); this.pendingEmail.set(null); this.confirmForm.reset(); }

    deleteKey(key: SecurityKeyResponse): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.deleteSecurityKey, message: DIALOGS.deleteSecurityKeyMsg(key.keyName), confirmText: COMMON.delete, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (confirmed) {
                this.securityKeysApi.deleteApiSecurityKeysId(key.id as any).subscribe({
                    next: () => { this.securityKeys.update(keys => keys.filter(k => k.id !== key.id)); this.toast.success(PROFILE.securityKeyDeleted); },
                    error: (err) => this.toast.error(err.error?.detail ?? PROFILE.deleteFailed),
                });
            }
        });
    }

    registerSecurityKey(): void {
        if (!this.newKeyName) return;
        this.registeringKey.set(true);
        this.securityKeysApi.postApiSecurityKeysRegisterOptions({ keyName: this.newKeyName }).subscribe({
            next: async (resp: any) => {
                try {
                    const sessionId = resp.sessionId;
                    const opts = resp.options ?? resp;

                    const publicKeyOptions: any = {
                        ...opts,
                        challenge: this.base64UrlToBuffer(opts.challenge),
                    };
                    if (opts.user?.id) {
                        publicKeyOptions.user = { ...opts.user, id: this.base64UrlToBuffer(opts.user.id) };
                    }
                    if (opts.excludeCredentials?.length) {
                        publicKeyOptions.excludeCredentials = opts.excludeCredentials.map((c: any) => ({
                            ...c, id: this.base64UrlToBuffer(c.id),
                        }));
                    }

                    const credential = await navigator.credentials.create({ publicKey: publicKeyOptions }) as any;
                    if (!credential) { this.registeringKey.set(false); return; }
                    const attestation = {
                        id: credential.id,
                        rawId: this.bufferToBase64Url(credential.rawId),
                        type: credential.type,
                        response: {
                            attestationObject: this.bufferToBase64Url(credential.response.attestationObject),
                            clientDataJSON: this.bufferToBase64Url(credential.response.clientDataJSON),
                            transports: credential.response.getTransports?.() ?? null,
                        },
                        extensions: credential.getClientExtensionResults?.() ?? {},
                        clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
                    };
                    this.securityKeysApi.postApiSecurityKeysRegister(attestation as any, { sessionId }).subscribe({
                        next: () => {
                            this.registeringKey.set(false); this.newKeyName = '';
                            this.toast.success(PROFILE.securityKeyRegistered);
                            this.securityKeysApi.getApiSecurityKeys().subscribe(keys => this.securityKeys.set(keys));
                        },
                        error: (err) => { this.registeringKey.set(false); this.toast.error(err.error?.detail ?? PROFILE.registrationFailed); },
                    });
                } catch {
                    this.registeringKey.set(false);
                    this.toast.error(PROFILE.securityKeyRegFailed);
                }
            },
            error: (err) => { this.registeringKey.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedToStartReg); },
        });
    }

    private base64UrlToBuffer(base64url: string): ArrayBuffer {
        const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, '=');
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
    }

    private bufferToBase64Url(buffer: ArrayBuffer): string {
        const bytes = new Uint8Array(buffer);
        let str = '';
        for (const b of bytes) str += String.fromCharCode(b);
        return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    unlockSaveKey(): void {
        const dialogRef = this.dialog.open(PasswordDialogComponent, {
            data: { title: DIALOGS.unlockSaveKey, message: DIALOGS.unlockSaveKeyMsg, confirmText: COMMON.unlock } as PasswordDialogData,
            width: '400px',
        });
        dialogRef.afterClosed().subscribe((password) => {
            if (!password) return;
            this.verifyingSave.set(true);
            this.saveManagerApi.postApiSaveManagerVerifyPassword({ password }).subscribe({
                next: () => { this.verifyingSave.set(false); this.saveVerified.set(true); },
                error: (err) => { this.verifyingSave.set(false); this.toast.error(err.error?.detail ?? PROFILE.invalidPassword); },
            });
        });
    }

    downloadSave(save: SaveListItemResponse): void {
        if ((save.versionCount ?? 0) > 1) {
            this.dialog.open(SaveVersionsDialogComponent, {
                data: { saveId: save.id, worldName: save.worldName } as SaveVersionsDialogData,
            });
            return;
        }
        this.downloadingIds.update(s => new Set(s).add(save.id));
        this.http.get<{ url: string }>(`/api/SaveManager/${save.id}/download-url`).subscribe({
            next: ({ url }) => {
                const a = document.createElement('a');
                a.href = url;
                a.download = `${save.worldName}.zip`;
                a.click();
                this.toast.success(PROFILE.downloadStarted);
                this.downloadingIds.update(s => { const n = new Set(s); n.delete(save.id); return n; });
            },
            error: (err) => {
                this.toast.error(err.error?.detail ?? PROFILE.downloadFailed);
                this.downloadingIds.update(s => { const n = new Set(s); n.delete(save.id); return n; });
            },
        });
    }

    deleteSave(save: SaveListItemResponse): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.deleteSave, message: DIALOGS.deleteSaveMsg(save.worldName), confirmText: COMMON.delete, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (confirmed) {
                this.saveManagerApi.deleteApiSaveManagerId(save.id).subscribe({
                    next: () => { this.saves.update(s => s.filter(x => x.id !== save.id)); this.toast.success(PROFILE.saveDeleted); },
                    error: (err) => this.toast.error(err.error?.detail ?? PROFILE.deleteFailed),
                });
            }
        });
    }

    regenerateKey(): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.regenerateSaveKey, message: DIALOGS.regenerateWarning, confirmText: COMMON.regenerate, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (!confirmed) return;
            this.saveManagerApi.postApiSaveManagerRegenerateKey().subscribe({
                next: () => this.toast.success(PROFILE.saveKeyRegenerated),
                error: (err) => this.toast.error(err.error?.detail ?? PROFILE.failedToRegenerateKey),
            });
        });
    }

    requestPasswordReset(): void {
        this.resetLoading.set(true);
        const email = this.ownProfile()?.email;
        if (!email) return;
        this.passwordResetApi.postApiPasswordResetRequest({ email }).subscribe({
            next: () => { this.resetLoading.set(false); this.resetStep.set('confirm'); this.scheduleResetSpamHint(); },
            error: (err) => { this.resetLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedPasswordReset); },
        });
    }

    confirmPasswordReset(): void {
        if (this.resetForm.invalid) return;
        this.resetLoading.set(true);
        const email = this.ownProfile()?.email;
        if (!email) return;
        const val = this.resetForm.getRawValue();
        this.passwordResetApi.postApiPasswordResetConfirm({ email, code: val.code, newPassword: val.newPassword }).subscribe({
            next: () => { this.resetLoading.set(false); this.clearResetSpamHint(); this.resetStep.set('request'); this.resetForm.reset(); this.toast.success(PROFILE.passwordChangedSuccess); },
            error: (err) => { this.resetLoading.set(false); this.toast.error(err.error?.message ?? err.error?.detail ?? PROFILE.failedToResetPassword); },
        });
    }

    submitProfile(): void {
        if (this.profileForm.invalid) return;
        this.profileSaving.set(true);
        const val = this.profileForm.getRawValue();
        const prev = this.ownProfile();
        const oldUsername = prev?.username ?? null;
        const oldBio = prev?.biographie ?? null;
        this.usersApi.putApiUsersMeProfile({ username: val.username ?? null, bio: val.bio ?? null }).subscribe({
            next: (updated) => {
                this.profileSaving.set(false);
                this.ownProfile.set(updated); this.session.setProfile(updated);
                this.toast.success(PROFILE.profileUpdated, {
                    onUndo: () => {
                        this.usersApi.putApiUsersMeProfile({ username: oldUsername, bio: oldBio }).subscribe({
                            next: (reverted) => {
                                this.ownProfile.set(reverted); this.session.setProfile(reverted);
                                this.profileForm.patchValue({ username: reverted.username ?? '', bio: reverted.biographie ?? '' });
                                this.toast.success(PROFILE.profileUpdated);
                            },
                            error: () => this.toast.error(PROFILE.profileUpdateFailed),
                        });
                    },
                });
            },
            error: (err) => { this.profileSaving.set(false); this.toast.error(err.error?.detail ?? PROFILE.profileUpdateFailed); },
        });
    }

    onPictureSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0]; input.value = '';
        if (!file) return;
        this.handleAvatarFile(file);
    }

    onAvatarDropped(files: File[]): void {
        if (!this.isOwnProfile() || !files.length) return;
        this.handleAvatarFile(files[0]);
    }

    onSplitDrop(e: DragEvent, side: 'avatar' | 'cover'): void {
        e.preventDefault();
        e.stopPropagation();
        this.dragOver.set(false);
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (!files.length) return;
        const imgFiles = files.filter(f => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type));
        if (!imgFiles.length) { this.toast.error('Unsupported format - use JPEG, PNG or WebP'); return; }
        if (side === 'avatar') this.handleAvatarFile(imgFiles[0]);
        else this.handleCoverFile(imgFiles[0]);
    }

    onOverlayLeave(e: DragEvent): void {
        const overlay = e.currentTarget as HTMLElement;
        const related = e.relatedTarget as Node | null;
        if (!related || !overlay.contains(related)) this.dragOver.set(false);
    }

    private handleAvatarFile(file: File): void {
        if (file.size > MAX_IMAGE_BYTES) { this.toast.error(PROFILE.imageTooLarge(MAX_IMAGE_MB)); return; }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { this.toast.error(PROFILE.imageFormatNotAllowed); return; }
        const dialogRef = this.dialog.open(ImageCropperDialogComponent, {
            data: { imageFile: file, aspectRatio: 1, roundCropper: true, format: 'png' } as CropperDialogData, width: '450px',
        });
        dialogRef.afterClosed().subscribe((result: CropperDialogResult | undefined) => { if (result) this.uploadProfilePicture(result.file); });
    }

    private uploadProfilePicture(file: File): void {
        this.picUploading.set(true);
        this.usersApi.putApiUsersMeProfilePicture({ file } as any).subscribe({
            next: (updated) => { this.picUploading.set(false); this.ownProfile.set(updated); this.session.setProfile(updated); this.toast.success(PROFILE.pictureUpdated); },
            error: (err) => { this.picUploading.set(false); this.toast.error(err.error?.detail ?? PROFILE.pictureUploadFailed); },
        });
    }

    removeProfilePicture(): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.removePicture, message: DIALOGS.removePictureMsg, confirmText: COMMON.remove, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (confirmed) {
                this.picUploading.set(true);
                this.usersApi.deleteApiUsersMeProfilePicture().subscribe({
                    next: (updated) => { this.picUploading.set(false); this.ownProfile.set(updated); this.session.setProfile(updated); this.toast.success(PROFILE.pictureRemoved); },
                    error: (err) => { this.picUploading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedToRemovePicture); },
                });
            }
        });
    }

    onCoverSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0]; input.value = '';
        if (!file) return;
        this.handleCoverFile(file);
    }

    onCoverDropped(files: File[]): void {
        if (!this.isOwnProfile() || !files.length) return;
        this.handleCoverFile(files[0]);
    }

    private handleCoverFile(file: File): void {
        if (file.size > MAX_IMAGE_BYTES) { this.toast.error(PROFILE.imageTooLarge(MAX_IMAGE_MB)); return; }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { this.toast.error(PROFILE.imageFormatNotAllowed); return; }
        const dialogRef = this.dialog.open(ImageCropperDialogComponent, {
            data: { imageFile: file, aspectRatio: 5, roundCropper: false, format: 'webp' } as CropperDialogData, width: '600px',
        });
        dialogRef.afterClosed().subscribe((result: CropperDialogResult | undefined) => { if (result) this.uploadCoverImage(result.file); });
    }

    private uploadCoverImage(file: File): void {
        this.coverUploading.set(true);
        this.usersApi.putApiUsersMeCoverImage({ file } as any).subscribe({
            next: (updated) => { this.coverUploading.set(false); this.ownProfile.set(updated); this.session.setProfile(updated); this.toast.success(PROFILE.coverImageUpdated); },
            error: (err) => { this.coverUploading.set(false); this.toast.error(err.error?.detail ?? PROFILE.coverImageFailed); },
        });
    }

    deleteCoverImage(): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.removeCover, message: DIALOGS.removeCoverMsg, confirmText: COMMON.remove, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (!confirmed) return;
            this.coverUploading.set(true);
            this.usersApi.deleteApiUsersMeCoverImage().subscribe({
                next: (updated) => { this.coverUploading.set(false); this.ownProfile.set(updated); this.session.setProfile(updated); this.toast.success(PROFILE.coverImageRemoved); },
                error: (err) => { this.coverUploading.set(false); this.toast.error(err.error?.detail ?? PROFILE.coverImageFailed); },
            });
        });
    }

    addSocialLink(): void { this.editSocialLinks.update(links => [...links, { platform: 'website', url: '' }]); this.socialLinksDirty.set(true); }
    removeSocialLink(index: number): void { this.editSocialLinks.update(links => links.filter((_, i) => i !== index)); this.socialLinksDirty.set(true); }
    dropSocialLink(event: CdkDragDrop<void>): void {
        const links = [...this.editSocialLinks()];
        moveItemInArray(links, event.previousIndex, event.currentIndex);
        this.editSocialLinks.set(links);
        this.socialLinksDirty.set(true);
    }
    updateSocialLink(index: number, field: 'platform' | 'url', value: string): void {
        this.editSocialLinks.update(links => links.map((l, i) => i === index ? { ...l, [field]: value } : l));
        this.socialLinksDirty.set(true);
    }

    saveSocialLinks(): void {
        const links = this.editSocialLinks().filter(l => l.url.trim());
        const oldLinks = (this.ownProfile()?.socialLinks ?? []).map((l: any) => ({ platform: l.platform, url: l.url }));
        this.socialSaving.set(true);
        this.usersApi.putApiUsersMeSocialLinks(links).subscribe({
            next: (updated) => {
                this.socialSaving.set(false); this.socialLinksDirty.set(false);
                const p = this.ownProfile();
                if (p) { const up = { ...p, socialLinks: updated as any }; this.ownProfile.set(up); this.session.setProfile(up); }
                this.toast.success(PROFILE.socialLinksUpdated, {
                    onUndo: () => {
                        this.usersApi.putApiUsersMeSocialLinks(oldLinks).subscribe({
                            next: (reverted) => {
                                const p2 = this.ownProfile();
                                if (p2) { const up2 = { ...p2, socialLinks: reverted as any }; this.ownProfile.set(up2); this.session.setProfile(up2); }
                                this.editSocialLinks.set((reverted as any[]).map((l: any) => ({ platform: l.platform, url: l.url })));
                                this.socialLinksDirty.set(false);
                                this.toast.success(PROFILE.socialLinksUpdated);
                            },
                            error: () => this.toast.error(PROFILE.socialLinksFailed),
                        });
                    },
                });
            },
            error: (err) => { this.socialSaving.set(false); this.toast.error(err.error?.detail ?? PROFILE.socialLinksFailed); },
        });
    }

    copyText(text: string): void {
        navigator.clipboard.writeText(text).then(
            () => this.toast.success(PROFILE.copiedToClipboard),
            () => this.toast.error(PROFILE.failedToCopy),
        );
    }

    generateMcCode(): void {
        this.mcLoading.set(true);
        this.linkingApi.postApiLinkingMinecraftGenerateCode<any>().subscribe({
            next: (res) => {
                this.mcLoading.set(false);
                this.mcLinkData.set(res);
                this.startMcTimer((res.minutesRemaining ?? 5) * 60);
            },
            error: (err) => { this.mcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedMcGenerate); },
        });
    }

    private startMcTimer(seconds: number): void {
        this.clearMcTimer();
        this.mcTimerSeconds.set(seconds);
        this.mcTimerHandle = setInterval(() => {
            const s = this.mcTimerSeconds() - 1;
            if (s <= 0) { this.clearMcTimer(); this.mcTimerSeconds.set(0); }
            else { this.mcTimerSeconds.set(s); }
        }, 1000);
    }

    private clearMcTimer(): void {
        if (this.mcTimerHandle) { clearInterval(this.mcTimerHandle); this.mcTimerHandle = null; }
    }

    checkMcStatus(): void {
        this.mcLoading.set(true);
        this.linkingApi.getApiLinkingMinecraftStatus<any>().subscribe({
            next: (res) => {
                this.mcLoading.set(false);
                if (res?.isLinked || res?.minecraftUsername) {
                    this.mcLinkData.set(null); this.toast.success(PROFILE.mcLinked(res.minecraftUsername)); this.reloadOwnProfile();
                } else { this.toast.info(PROFILE.mcNotLinkedYet); }
            },
            error: (err) => { this.mcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedMcCheck); },
        });
    }

    unlinkMc(): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.unlinkMinecraft, message: DIALOGS.unlinkMinecraftMsg, confirmText: COMMON.unlink, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (confirmed) {
                this.mcLoading.set(true);
                this.linkingApi.postApiLinkingMinecraftUnlink().subscribe({
                    next: () => { this.mcLoading.set(false); this.mcLinkData.set(null); this.toast.success(PROFILE.mcUnlinked); this.reloadOwnProfile(); },
                    error: (err) => { this.mcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedMcUnlink); },
                });
            }
        });
    }

    generateDcCode(): void {
        this.dcLoading.set(true);
        this.linkingApi.postApiLinkingDiscordGenerateCode<any>().subscribe({
            next: (res) => {
                this.dcLoading.set(false);
                this.dcLinkData.set(res);
                this.startDcTimer((res.minutesRemaining ?? 5) * 60);
            },
            error: (err) => { this.dcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedDcGenerate); },
        });
    }

    private startDcTimer(seconds: number): void {
        this.clearDcTimer();
        this.dcTimerSeconds.set(seconds);
        this.dcTimerHandle = setInterval(() => {
            const s = this.dcTimerSeconds() - 1;
            if (s <= 0) { this.clearDcTimer(); this.dcTimerSeconds.set(0); }
            else { this.dcTimerSeconds.set(s); }
        }, 1000);
    }

    private clearDcTimer(): void {
        if (this.dcTimerHandle) { clearInterval(this.dcTimerHandle); this.dcTimerHandle = null; }
    }

    checkDcStatus(): void {
        this.dcLoading.set(true);
        this.linkingApi.getApiLinkingDiscordStatus<any>().subscribe({
            next: (res) => {
                this.dcLoading.set(false);
                if (res?.isLinked || res?.discordUsername) {
                    this.dcLinkData.set(null); this.toast.success(PROFILE.dcLinked(res.discordUsername)); this.reloadOwnProfile();
                } else { this.toast.info(PROFILE.dcNotLinkedYet); }
            },
            error: (err) => { this.dcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedDcCheck); },
        });
    }

    unlinkDc(): void {
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
            data: { title: DIALOGS.unlinkDiscord, message: DIALOGS.unlinkDiscordMsg, confirmText: COMMON.unlink, warn: true } as ConfirmDialogData,
        });
        dialogRef.afterClosed().subscribe((confirmed) => {
            if (confirmed) {
                this.dcLoading.set(true);
                this.linkingApi.postApiLinkingDiscordUnlink().subscribe({
                    next: () => { this.dcLoading.set(false); this.dcLinkData.set(null); this.toast.success(PROFILE.dcUnlinked); this.reloadOwnProfile(); },
                    error: (err) => { this.dcLoading.set(false); this.toast.error(err.error?.detail ?? PROFILE.failedDcUnlink); },
                });
            }
        });
    }

    formatTimer(seconds: number): string {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    ngOnDestroy(): void {
        const html = document.documentElement;
        if (this._dragListeners) {
            html.removeEventListener('dragenter', this._dragListeners.enter, true);
            html.removeEventListener('dragover', this._dragListeners.over, true);
            html.removeEventListener('dragleave', this._dragListeners.leave, true);
            html.removeEventListener('drop', this._dragListeners.drop, true);
        }
        this.clearMcTimer();
        this.clearDcTimer();
        this.clearEmailSpamHint();
        this.clearResetSpamHint();
        this.ogMeta.clear();
        this.gridResizeObserver?.disconnect();
    }

    private scheduleEmailSpamHint(): void {
        this.clearEmailSpamHint();
        this._emailSpamTimer = setTimeout(() => { this._emailSpamTimer = null; this.toast.showSpamHint(); }, 15_000);
    }

    private clearEmailSpamHint(): void {
        if (this._emailSpamTimer !== null) { clearTimeout(this._emailSpamTimer); this._emailSpamTimer = null; }
        this.toast.dismissSpamHint();
    }

    private scheduleResetSpamHint(): void {
        this.clearResetSpamHint();
        this._resetSpamTimer = setTimeout(() => { this._resetSpamTimer = null; this.toast.showSpamHint(); }, 15_000);
    }

    private clearResetSpamHint(): void {
        if (this._resetSpamTimer !== null) { clearTimeout(this._resetSpamTimer); this._resetSpamTimer = null; }
        this.toast.dismissSpamHint();
    }

    private reloadOwnProfile(): void {
        this.usersApi.getApiUsersMe().subscribe((p) => { this.ownProfile.set(p); this.session.setProfile(p); });
    }
}
