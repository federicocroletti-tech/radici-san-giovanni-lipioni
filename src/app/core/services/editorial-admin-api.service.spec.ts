import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { EditorialAuthService } from './editorial-auth.service';
import { EditorialAdminApiService } from './editorial-admin-api.service';
import { EDITORIAL_API_BASE_URL } from './editorial-content-api.service';

describe('EditorialAdminApiService', () => {
  it('sends authenticated requests and protects updates with the record version', async () => {
    const saved = { id: 'place-one', editorialStatus: 'draft', version: 3 };
    const http = {
      get: vi.fn((...args: unknown[]) => {
        void args;
        return of([]);
      }),
      post: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      put: vi.fn((...args: unknown[]) => {
        void args;
        return of(saved);
      }),
      patch: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      delete: vi.fn((...args: unknown[]) => {
        void args;
        return of(undefined);
      }),
    };
    const service = createService(http);

    await service.listRecords('places', 'draft');
    expect(http.get).toHaveBeenCalledWith(
      '/api/v1/editorial/places?status=draft',
      expect.objectContaining({ headers: expect.any(HttpHeaders) }),
    );
    const listOptions = http.get.mock.calls[0][1] as { headers: HttpHeaders };
    expect(listOptions.headers.get('Authorization')).toBe('Bearer editor-token');

    await service.updateRecord(
      'places',
      { id: 'place-one', editorialStatus: 'draft', version: 2 },
      { category: 'historic' },
    );

    expect(http.put).toHaveBeenCalledTimes(1);
    expect(http.put.mock.calls[0][0]).toBe('/api/v1/editorial/places/place-one');
    expect(http.put.mock.calls[0][1]).toEqual({ category: 'historic' });
    const options = http.put.mock.calls[0][2] as { headers: HttpHeaders };
    expect(options.headers.get('Authorization')).toBe('Bearer editor-token');
    expect(options.headers.get('If-Match')).toBe('"2"');
  });

  it('uses the upload-intent contract and returns a same-origin asset path', async () => {
    const http = {
      get: vi.fn((...args: unknown[]) => {
        void args;
        return of([]);
      }),
      post: vi.fn((url: string, ...args: unknown[]) => {
        void args;
        return url.endsWith('/upload-intents')
          ? of({ id: 'asset-id', uploadUrl: '/api/v1/assets/asset-id/content' })
          : of({ id: 'asset-id', url: '/api/v1/public/assets/asset-id' });
      }),
      put: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      patch: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      delete: vi.fn((...args: unknown[]) => {
        void args;
        return of(undefined);
      }),
    };
    const service = createService(http);
    const result = await service.uploadImage(
      new File(['image data'], 'photo.png', { type: 'image/png' }),
      { author: '', source: 'Archivio locale', license: '', attribution: '' },
    );

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      '/api/v1/assets/upload-intents',
      { source: 'Archivio locale' },
      expect.objectContaining({ headers: expect.any(HttpHeaders) }),
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      '/api/v1/assets/asset-id/content',
      expect.any(File),
      expect.objectContaining({ headers: expect.any(HttpHeaders) }),
    );
    expect(result).toEqual({ id: 'asset-id', url: '/api/v1/public/assets/asset-id' });
  });

  it('does not send requests without an active editorial token', async () => {
    const http = {
      get: vi.fn((...args: unknown[]) => {
        void args;
        return of([]);
      }),
      post: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      put: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      patch: vi.fn((...args: unknown[]) => {
        void args;
        return of({});
      }),
      delete: vi.fn((...args: unknown[]) => {
        void args;
        return of(undefined);
      }),
    };
    const service = createService(http, null);

    await expect(service.listRecords('places')).rejects.toThrow(
      'Sessione editoriale assente o scaduta.',
    );
    expect(http.get).not.toHaveBeenCalled();
  });
});

function createService(
  http: Record<string, ReturnType<typeof vi.fn>>,
  token: string | null = 'editor-token',
  apiBaseUrl = '/api/v1/',
) {
  const injector = Injector.create({
    providers: [
      { provide: HttpClient, useValue: http },
      { provide: EditorialAuthService, useValue: { accessToken: () => token } },
      { provide: EDITORIAL_API_BASE_URL, useValue: apiBaseUrl },
      { provide: DOCUMENT, useValue: document },
      EditorialAdminApiService,
    ],
  });
  return runInInjectionContext(injector, () => new EditorialAdminApiService());
}
