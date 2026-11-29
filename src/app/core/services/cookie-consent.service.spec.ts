import '@angular/compiler';

import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { CookieConsentService } from './cookie-consent.service';

function createService(): CookieConsentService {
  const injector = Injector.create({
    providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
  });
  return runInInjectionContext(injector, () => new CookieConsentService());
}

describe('CookieConsentService', () => {
  it('always keeps necessary cookies enabled when accepting or rejecting optional cookies', () => {
    const service = createService();

    service.acceptAll();
    expect(service.preferences()).toMatchObject({
      necessary: true,
      analytics: true,
      marketing: true,
      preferences: true,
    });

    service.rejectOptional();
    expect(service.preferences()).toMatchObject({
      necessary: true,
      analytics: false,
      marketing: false,
      preferences: false,
    });
  });

  it('clears the current consent when reset', () => {
    const service = createService();
    service.acceptAll();

    service.reset();

    expect(service.preferences()).toBeNull();
  });
});
