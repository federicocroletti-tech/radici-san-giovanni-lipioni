import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { PLATFORM_ID } from '@angular/core';
import { catchError, Observable, tap, throwError } from 'rxjs';

export type EditorialContentResource =
  | 'places'
  | 'itineraries'
  | 'stories'
  | 'sources'
  | 'events';

export const EDITORIAL_API_BASE_URL = new InjectionToken<string | null>(
  'EDITORIAL_API_BASE_URL',
  {
    providedIn: 'root',
    factory: () =>
      inject(DOCUMENT)
        .querySelector<HTMLMetaElement>('meta[name="editorial-api-base-url"]')
        ?.content.trim() || null,
  },
);

@Injectable({ providedIn: 'root' })
export class EditorialContentApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(EDITORIAL_API_BASE_URL);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly fallbackResources = signal<ReadonlySet<EditorialContentResource>>(new Set());

  getPublicCollection<T>(
    resource: EditorialContentResource,
    fallbackAssetUrl: string,
  ): Observable<T[]> {
    if (!this.apiBaseUrl || !this.isBrowser) return this.http.get<T[]>(fallbackAssetUrl);

    const apiUrl = `${this.apiBaseUrl.replace(/\/+$/, '')}/public/${resource}`;
    return this.http.get<T[]>(apiUrl).pipe(
      tap(() => this.setFallback(resource, false)),
      catchError((error: unknown) => {
        if (isApiUnavailable(error)) {
          this.setFallback(resource, true);
          return this.http.get<T[]>(fallbackAssetUrl);
        }
        return throwError(() => error);
      }),
    );
  }

  private setFallback(resource: EditorialContentResource, active: boolean): void {
    this.fallbackResources.update((resources) => {
      const next = new Set(resources);
      if (active) next.add(resource);
      else next.delete(resource);
      return next;
    });
  }
}

function isApiUnavailable(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status === 0 || error.status === 404 || error.status >= 500)
  );
}
