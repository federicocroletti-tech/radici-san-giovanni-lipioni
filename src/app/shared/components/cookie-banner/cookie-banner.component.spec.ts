import '@angular/compiler';

import { Injector, runInInjectionContext } from '@angular/core';
import { CookieConsentService } from '../../../core/services/cookie-consent.service';
import { LanguageService } from '../../../core/services/language.service';
import { CookieBannerComponent } from './cookie-banner.component';

describe('CookieBannerComponent', () => {
  it('saves the selected optional cookie preferences', () => {
    const cookies = { save: vi.fn() };
    const injector = Injector.create({
      providers: [
        { provide: CookieConsentService, useValue: cookies },
        { provide: LanguageService, useValue: { t: (key: string) => key } },
      ],
    });
    const component = runInInjectionContext(injector, () => new CookieBannerComponent());
    component.analytics = true;
    component.marketing = false;
    component.preferences = true;

    component.save();

    expect(cookies.save).toHaveBeenCalledWith({
      necessary: true,
      analytics: true,
      marketing: false,
      preferences: true,
    });
  });
});
