import { Component, OnInit, inject, DestroyRef, effect, signal } from '@angular/core';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { FooterComponent } from './shared/components/footer/footer.component';
import { NavbarComponent } from './shared/components/navbar/navbar.component';
import { TitleSpotlightComponent } from './shared/components/title-spotlight/title-spotlight.component';
import { LiveMessageTextComponent } from './shared/components/live-message-text/live-message-text.component';
import { AdminService } from './api/admin';
import { RealtimeService } from './core/services/realtime.service';
import { ThemeService } from './core/services/theme.service';
import { ScrollRestoreService } from './core/services/scroll-restore.service';
import { translateText } from './core/i18n/translation.store';
import { PAGE_TITLES } from './i18n/labels';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, FooterComponent, TitleSpotlightComponent, LiveMessageTextComponent, MatIconModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private adminApi = inject(AdminService);
  private router = inject(Router);
  private titleService = inject(Title);
  private destroyRef = inject(DestroyRef);
  readonly realtime = inject(RealtimeService);

  private _theme = inject(ThemeService);
  private readonly scrollRestore = inject(ScrollRestoreService);

  private readonly siteName = 'Choculaterie';

  private readonly selfTitledRoutes = new Set(['schematics', 'users', 'qs', 'videos']);

  readonly announcements = this.realtime.announcements;

  private readonly titleLabel = signal<string | null>(null);

  constructor() {
    const sanitizer = inject(DomSanitizer);
    const build = typeof document === 'undefined' ? null
      : /main-([A-Z0-9]+)\.js/i.exec(document.querySelector<HTMLScriptElement>('script[src*="main-"]')?.src ?? '')?.[1];
    const iconBase = build ? `/icons/v${build}/` : '/icons/';
    inject(MatIconRegistry).addSvgIconResolver((name, namespace) =>
      namespace === 'mc' ? sanitizer.bypassSecurityTrustResourceUrl(`${iconBase}${name}.svg`) : null);

    effect(() => {
      const label = this.titleLabel();
      if (label === null) return;
      const title = label === this.siteName ? label : `${translateText(label)} · ${this.siteName}`;
      this.titleService.setTitle(title);
    });
  }

  ngOnInit(): void {
    this.scrollRestore.init();

    this.adminApi.getApiAdminLiveMessages().subscribe({
      next: (res) => this.realtime.seedAnnouncements(res),
    });
    this.realtime.startLiveMessagePolling();

    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((e) => {
      const segments = e.urlAfterRedirects.split('?')[0].split('/').filter(Boolean);
      const first = segments[0];

      if (first && this.selfTitledRoutes.has(first) && segments.length > 1) {
        this.titleLabel.set(null);
        return;
      }

      this.titleLabel.set(PAGE_TITLES[first as keyof typeof PAGE_TITLES] ?? this.siteName);
    });
  }
}
