import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, inject, PLATFORM_ID, signal } from '@angular/core';
import { onCLS, onINP, onLCP, onTTFB } from 'web-vitals';
import type { Metric } from 'web-vitals';

type CoreWebVitalName = 'CLS' | 'INP' | 'LCP' | 'TTFB';

@Injectable({ providedIn: 'root' })
export class ApplicationMonitoringService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private started = false;

  readonly lastError = signal<unknown | null>(null);
  readonly coreWebVitals = signal<Partial<Record<CoreWebVitalName, Metric>>>({});

  start(): void {
    if (!this.isBrowser || this.started) return;

    const view = this.document.defaultView;
    if (!view) return;

    this.started = true;
    onCLS((metric) => this.recordCoreWebVital(metric));
    onINP((metric) => this.recordCoreWebVital(metric));
    onLCP((metric) => this.recordCoreWebVital(metric));
    onTTFB((metric) => this.recordCoreWebVital(metric));
  }

  captureError(error: unknown): void {
    this.lastError.set(error);
    const view = this.document.defaultView;
    if (!this.isBrowser || !view) return;
    view.dispatchEvent(new view.CustomEvent('radici:application-error', { detail: error }));
  }

  private recordCoreWebVital(metric: Metric): void {
    const view = this.document.defaultView;
    if (!this.isBrowser || !view) return;

    this.coreWebVitals.update((metrics) => ({ ...metrics, [metric.name]: metric }));
    view.dispatchEvent(new view.CustomEvent('radici:web-vital', { detail: metric }));
  }
}
