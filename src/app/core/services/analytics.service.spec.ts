import '@angular/compiler';

import {
  Injector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { CookieConsentService } from './cookie-consent.service';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  it('does not track page views before analytics consent is granted', () => {
    const injector = Injector.create({
      providers: [
        { provide: CookieConsentService, useValue: { preferences: signal(null) } },
      ],
    });
    const service = runInInjectionContext(injector, () => new AnalyticsService());

    service.trackPageView('/esplora');

    expect(service.analyticsEnabled()).toBe(false);
    expect(service.lastTrackedPath()).toBeNull();
  });
});
