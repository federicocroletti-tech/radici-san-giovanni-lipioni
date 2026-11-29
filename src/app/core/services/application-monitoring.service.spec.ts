import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import {
  ErrorHandler,
  Injector,
  PLATFORM_ID,
  runInInjectionContext,
} from '@angular/core';
import { vi } from 'vitest';

vi.mock('web-vitals', () => ({
  onCLS: vi.fn(),
  onINP: vi.fn(),
  onLCP: vi.fn(),
  onTTFB: vi.fn(),
}));

import { Metric, onCLS, onINP, onLCP, onTTFB } from 'web-vitals';
import { ApplicationErrorHandler } from './application-error-handler';
import { ApplicationMonitoringService } from './application-monitoring.service';

class MockCustomEvent extends Event {
  readonly detail: unknown;

  constructor(
    type: string,
    init?: { detail?: unknown },
  ) {
    super(type);
    this.detail = init?.detail;
  }
}

describe('ApplicationMonitoringService', () => {
  let view: EventTarget & { CustomEvent: typeof MockCustomEvent };
  let service: ApplicationMonitoringService;

  beforeEach(() => {
    vi.clearAllMocks();
    view = Object.assign(new EventTarget(), { CustomEvent: MockCustomEvent });
    const injector = Injector.create({
      providers: [
        { provide: DOCUMENT, useValue: { defaultView: view } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    service = runInInjectionContext(injector, () => new ApplicationMonitoringService());
  });

  it('registers global error and Core Web Vitals listeners only once', () => {
    const addEventListener = vi.spyOn(view, 'addEventListener');

    service.start();
    service.start();

    expect(addEventListener).not.toHaveBeenCalled();
    expect(onCLS).toHaveBeenCalledOnce();
    expect(onINP).toHaveBeenCalledOnce();
    expect(onLCP).toHaveBeenCalledOnce();
    expect(onTTFB).toHaveBeenCalledOnce();
  });

  it('publishes the latest Core Web Vital and emits a browser event', () => {
    const dispatchEvent = vi.spyOn(view, 'dispatchEvent');
    service.start();
    const metric: Metric = {
      name: 'LCP',
      value: 1800,
      rating: 'good',
      delta: 1800,
      id: 'metric-id',
      entries: [],
      navigationType: 'navigate',
    };
    const callback = vi.mocked(onLCP).mock.calls[0]?.[0];

    callback?.(metric);

    expect(service.coreWebVitals().LCP).toEqual(metric);
    expect(dispatchEvent.mock.calls[0]?.[0]).toMatchObject({
      type: 'radici:web-vital',
      detail: metric,
    });
  });

  it('captures application errors and preserves Angular default error handling', () => {
    const error = new Error('Application failure');
    const dispatchEvent = vi.spyOn(view, 'dispatchEvent');
    const captureError = vi.spyOn(service, 'captureError');
    const defaultHandler = vi
      .spyOn(ErrorHandler.prototype, 'handleError')
      .mockImplementation(() => undefined);
    const injector = Injector.create({
      providers: [{ provide: ApplicationMonitoringService, useValue: service }],
    });
    const handler = runInInjectionContext(injector, () => new ApplicationErrorHandler());

    handler.handleError(error);

    expect(captureError).toHaveBeenCalledWith(error);
    expect(dispatchEvent.mock.calls[0]?.[0]).toMatchObject({
      type: 'radici:application-error',
      detail: error,
    });
    expect(defaultHandler).toHaveBeenCalledWith(error);
  });
});
