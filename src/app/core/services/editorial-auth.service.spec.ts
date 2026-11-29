import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { EDITORIAL_OIDC_CONFIGURATION, EditorialAuthService } from './editorial-auth.service';

describe('EditorialAuthService', () => {
  it('passes a configured API audience to the OIDC authorization request', () => {
    const injector = Injector.create({
      providers: [
        { provide: DOCUMENT, useValue: document },
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: EDITORIAL_OIDC_CONFIGURATION,
          useValue: {
            authority: 'https://radici-example.eu.auth0.com/',
            clientId: 'editorial-spa',
            apiScope: 'read:editorial',
            apiAudience: 'https://api.radici-example.it',
          },
        },
        EditorialAuthService,
      ],
    });
    const service = runInInjectionContext(injector, () => new EditorialAuthService());

    expect(service['manager']?.settings.extraQueryParams).toEqual({
      audience: 'https://api.radici-example.it',
    });
  });
});
