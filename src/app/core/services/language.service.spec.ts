import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
  it('loads a language, updates the document and localizes fallback text', async () => {
    const http = {
      get: vi.fn((url: string) =>
        of(
          url.endsWith('/fr.json')
            ? { greeting: 'Bonjour', list: ['un', 2, 'deux'] }
            : { greeting: 'Ciao' },
        ),
      ),
    };
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: DOCUMENT, useValue: document },
        { provide: PLATFORM_ID, useValue: 'server' },
      ],
    });
    const service = runInInjectionContext(injector, () => new LanguageService());

    await service.setLanguage('fr');

    expect(service.currentLanguage()).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(service.t('greeting')).toBe('Bonjour');
    expect(service.list('list')).toEqual(['un', 'deux']);
    expect(http.get).toHaveBeenCalledWith('assets/i18n/fr.json');
  });

  it('uses the supported language fallback for localized values', async () => {
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: { get: vi.fn(() => of({})) } },
        { provide: DOCUMENT, useValue: document },
        { provide: PLATFORM_ID, useValue: 'server' },
      ],
    });
    const service = runInInjectionContext(injector, () => new LanguageService());
    await service.setLanguage('fr');

    expect(service.localize({ it: 'Italiano', en: 'English' })).toBe('English');
    expect(service.localize(undefined)).toBe('');
  });
});
