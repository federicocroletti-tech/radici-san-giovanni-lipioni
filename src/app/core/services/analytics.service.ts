import { Injectable, computed, inject, signal } from '@angular/core';
import { CookieConsentService } from './cookie-consent.service';

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly cookieConsent = inject(CookieConsentService);
  readonly analyticsEnabled = computed(() => Boolean(this.cookieConsent.preferences()?.analytics));
  readonly lastTrackedPath = signal<string | null>(null);

  trackPageView(path: string): void {
    if (!this.analyticsEnabled()) {
      return;
    }
    this.lastTrackedPath.set(path);
  }
}
