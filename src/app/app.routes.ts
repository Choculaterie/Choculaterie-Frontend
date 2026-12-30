import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router, Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { authGuard, roleGuard } from './core/guards';

const TRANSLATIONS_PARAMS = ['loc', 'section', 'group', 'index'];

export function translationsUrl(segments: UrlSegment[]): UrlMatchResult | null {
    if (!segments.length || segments[0].path !== 'translations') return null;
    if (segments.length > TRANSLATIONS_PARAMS.length + 1) return null;

    const posParams: Record<string, UrlSegment> = {};
    segments.slice(1).forEach((s, i) => { posParams[TRANSLATIONS_PARAMS[i]] = s; });
    return { consumed: segments, posParams };
}

export const routes: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./features/home/components/home.component').then((m) => m.HomeComponent),
    },
    {
        path: 'auth',
        loadChildren: () =>
            import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
    },
    {
        path: 'schematics',
        loadComponent: () =>
            import('./features/schematics/schematics-list.component').then((m) => m.SchematicsListComponent),
    },
    {
        path: 'schematics/:id',
        loadComponent: () =>
            import('./features/schematics/schematic-detail.component').then((m) => m.SchematicDetailComponent),
    },
    {
        path: 'mods',
        loadComponent: () =>
            import('./features/mods/mods.component').then((m) => m.ModsComponent),
    },
    {
        path: 'mods/:modName',
        loadComponent: () =>
            import('./features/mods/mod-detail.component').then((m) => m.ModDetailComponent),
    },
    {
        path: 'users/:username',
        loadComponent: () =>
            import('./features/users/public-profile.component').then((m) => m.PublicProfileComponent),
    },
    {
        path: 'profile',
        redirectTo: 'not-found',
    },
    {
        path: 'videos',
        loadComponent: () =>
            import('./features/videos/videos.component').then((m) => m.VideosComponent),
    },
    {
        path: 'videos/:id',
        loadComponent: () =>
            import('./features/videos/video-watch.component').then((m) => m.VideoWatchComponent),
    },
    {
        path: 'r/:code',
        redirectTo: ({ params }) => inject(Router).createUrlTree(['/premium'], { queryParams: { ref: params['code'] } }),
    },
    {
        path: 'gift/:code',
        redirectTo: ({ params }) => inject(Router).createUrlTree(['/premium'], { queryParams: { claim: params['code'] } }),
    },
    {
        path: 'giveaway/:code',
        redirectTo: ({ params }) => inject(Router).createUrlTree(['/premium'], { queryParams: { giveaway: params['code'] } }),
    },
    {
        path: 'premium',
        loadComponent: () =>
            import('./features/premium/premium.component').then((m) => m.PremiumComponent),
    },
    {
        path: 'terms',
        data: { doc: 'terms' },
        loadComponent: () =>
            import('./features/legal/legal-page.component').then((m) => m.LegalPageComponent),
    },
    {
        path: 'privacy',
        data: { doc: 'privacy' },
        loadComponent: () =>
            import('./features/legal/legal-page.component').then((m) => m.LegalPageComponent),
    },
    {
        path: 'tickets/:ticket',
        canActivate: [authGuard, ({ params }: ActivatedRouteSnapshot) => inject(Router).createUrlTree(['/faq'], { queryParams: { ticket: params['ticket'] } })],
        children: [],
    },
    {
        path: 'faq',
        loadComponent: () =>
            import('./features/faq/faq.component').then((m) => m.FaqComponent),
    },
    {
        path: 'admin',
        canActivate: [authGuard, roleGuard],
        data: { roles: ['Admin', 'Mod'] },
        loadComponent: () =>
            import('./features/admin/admin.component').then((m) => m.AdminComponent),
    },
    {
        path: 'viewer',
        loadComponent: () =>
            import('./features/viewer/viewer.component').then((m) => m.ViewerComponent),
    },
    {
        path: 'statistics/authorize/:flowId',
        canActivate: [authGuard],
        loadComponent: () => import('./features/statistics/authorize.component').then(m => m.StatisticsAuthorizeComponent),
    },
    {
        path: 'save-manager/authorize/:flowId',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./features/save-manager/save-manager-authorize.component').then((m) => m.SaveManagerAuthorizeComponent),
    },
    {
        path: 'not-found',
        loadComponent: () =>
            import('./shared/components/not-found/not-found.component').then((m) => m.NotFoundComponent),
    },
    {
        path: 'qs/:id',
        loadComponent: () =>
            import('./features/redirect/short-url-redirect.component').then((m) => m.ShortUrlRedirectComponent),
    },
    {
        path: 'internal/icon-batch',
        loadComponent: () =>
            import('./features/internal/icon-batch-render.component').then((m) => m.IconBatchRenderComponent),
    },
    {

        matcher: translationsUrl,
        loadComponent: () =>
            import('./features/translations/translations.component').then((m) => m.TranslationsComponent),
    },
    {
        path: 'internal/i18n-harness',
        loadComponent: () =>
            import('./features/internal/i18n-harness.component').then((m) => m.I18nHarnessComponent),
    },
    {
        path: '**',
        redirectTo: 'not-found',
    },
];
