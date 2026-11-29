import '@angular/compiler';

import { HttpClient } from '@angular/common/http';
import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { Observable, of } from 'rxjs';
import { ItinerariesService } from './itineraries.service';
import { PlacesService } from './places.service';
import { SourcesService } from './sources.service';
import { StoriesService } from './stories.service';
import { TimelineService } from './timeline.service';
import {
  EDITORIAL_API_BASE_URL,
  EditorialContentApiService,
} from './editorial-content-api.service';

function createHttpClient(): { get: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn((url: string) => of([{ url }])),
  };
}

function expectCachedRequest(
  request: () => Observable<unknown>,
  http: { get: ReturnType<typeof vi.fn> },
  url: string,
  expectedCalls = 1,
): void {
  const first: unknown[] = [];
  const second: unknown[] = [];

  request().subscribe((value) => first.push(value));
  request().subscribe((value) => second.push(value));

  expect(first).toEqual(second);
  expect(http.get).toHaveBeenCalledTimes(expectedCalls);
  expect(http.get).toHaveBeenCalledWith(url);
}

describe('content data services', () => {
  it('loads places and categories once for later subscribers', () => {
    const http = createHttpClient();
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: EDITORIAL_API_BASE_URL, useValue: null },
        { provide: PLATFORM_ID, useValue: 'browser' },
        EditorialContentApiService,
      ],
    });
    const service = runInInjectionContext(injector, () => new PlacesService());

    expectCachedRequest(() => service.getPlaces(), http, 'assets/data/places.json', 2);
    expectCachedRequest(() => service.getCategories(), http, 'assets/data/categories.json', 2);
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('shares the itinerary request', () => {
    const http = createHttpClient();
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: EDITORIAL_API_BASE_URL, useValue: null },
        { provide: PLATFORM_ID, useValue: 'browser' },
        EditorialContentApiService,
      ],
    });
    const service = runInInjectionContext(injector, () => new ItinerariesService());

    expectCachedRequest(() => service.getItineraries(), http, 'assets/data/itineraries.json');
  });

  it('shares the story request', () => {
    const http = createHttpClient();
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: EDITORIAL_API_BASE_URL, useValue: null },
        { provide: PLATFORM_ID, useValue: 'browser' },
        EditorialContentApiService,
      ],
    });
    const service = runInInjectionContext(injector, () => new StoriesService());

    expectCachedRequest(() => service.getStories(), http, 'assets/data/stories.json');
  });

  it('shares the timeline request', () => {
    const http = createHttpClient();
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: EDITORIAL_API_BASE_URL, useValue: null },
        { provide: PLATFORM_ID, useValue: 'browser' },
        EditorialContentApiService,
      ],
    });
    const service = runInInjectionContext(injector, () => new TimelineService());

    expectCachedRequest(() => service.getEvents(), http, 'assets/data/timeline.json');
  });

  it('shares the source registry request', () => {
    const http = createHttpClient();
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: EDITORIAL_API_BASE_URL, useValue: null },
        { provide: PLATFORM_ID, useValue: 'browser' },
        EditorialContentApiService,
      ],
    });
    const service = runInInjectionContext(injector, () => new SourcesService());

    expectCachedRequest(() => service.getSources(), http, 'assets/data/sources.json');
  });
});
