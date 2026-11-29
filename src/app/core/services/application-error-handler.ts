import { ErrorHandler, inject, Injectable } from '@angular/core';
import { ApplicationMonitoringService } from './application-monitoring.service';

@Injectable()
export class ApplicationErrorHandler extends ErrorHandler {
  private readonly monitoring = inject(ApplicationMonitoringService);

  override handleError(error: unknown): void {
    this.monitoring.captureError(error);
    super.handleError(error);
  }
}
