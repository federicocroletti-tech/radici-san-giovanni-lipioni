import '@angular/compiler';

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import {
  EDITORIAL_API_BASE_URL,
  EditorialContentApiService,
} from './editorial-content-api.service';

function createHttpClient(
  get: (url: string) => Observable<unknown>,
): { get: ReturnType<typeof vi.fn> } {
  return { get: vi.fn(get) };
}

function createService(
  http: { get: ReturnType<typeof vi.fn> },
  apiBaseUrl: string | null,
  platformId = 'browser',
) {
  const injector = Injector.create({
    providers: [
      { provide: HttpClient, useValue: http },
      { provide: EDITORIAL_API_BASE_URL, useValue: apiBaseUrl },
      { provide: PLATFORM_ID, useValue: platformId },
      EditorialContentApiService,
    ],
  });
  return runInInjectionContext(injector, () => new EditorialContentApiService());
}

describe('EditorialContentApiService', () => {
  it('uses the versioned public API and returns its legacy-compatible collection', () => {
    const records = [{ id: 'place-one' }];
    const http = createHttpClient(() => of(records));
    const service = createService(http, '/api/v1/');
    const result: unknown[] = [];

    service.getPublicCollection('places', 'assets/data/places.json').subscribe((value) => {
      result.push(value);
    });

    expect(http.get).toHaveBeenCalledWith('/api/v1/public/places');
    expect(result).toEqual([records]);
  });

  it.each(['itineraries', 'stories', 'sources', 'events'] as const)(
    'uses the public %s route',
    (resource) => {
      const http = createHttpClient(() => of([]));
      const service = createService(http, '/api/v1');

      service.getPublicCollection(resource, `assets/data/${resource}.json`).subscribe();

      expect(http.get).toHaveBeenCalledWith(`/api/v1/public/${resource}`);
    },
  );

  it('falls back to the JSON asset when the API is offline', () => {
    const records = [{ id: 'place-one' }];
    const http = createHttpClient((url) =>
      url.startsWith('/api/')
        ? throwError(() => new HttpErrorResponse({ status: 0 }))
        : of(records),
    );
    const service = createService(http, '/api/v1');
    const result: unknown[] = [];

    service.getPublicCollection('places', 'assets/data/places.json').subscribe((value) => {
      result.push(value);
    });

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/v1/public/places');
    expect(http.get).toHaveBeenNthCalledWith(2, 'assets/data/places.json');
    expect(result).toEqual([records]);
    expect(service.fallbackResources().has('places')).toBe(true);
  });

  it('uses JSON assets during server-side rendering', () => {
    const records = [{ id: 'place-one' }];
    const http = createHttpClient(() => of(records));
    const service = createService(http, '/api/v1', 'server');

    service.getPublicCollection('places', 'assets/data/places.json').subscribe();

    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith('assets/data/places.json');
  });

  it('does not hide authorization failures behind static content', () => {
    const error = new HttpErrorResponse({ status: 403 });
    const http = createHttpClient(() => throwError(() => error));
    const service = createService(http, '/api/v1');
    const errors: unknown[] = [];

    service.getPublicCollection('places', 'assets/data/places.json').subscribe({
      error: (requestError: unknown) => errors.push(requestError),
    });

    expect(http.get).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([error]);
  });
});
