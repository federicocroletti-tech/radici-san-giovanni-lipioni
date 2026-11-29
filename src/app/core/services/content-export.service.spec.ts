import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { ContentExportService } from './content-export.service';

describe('ContentExportService', () => {
  it('reports that PDF export is unavailable during server rendering', () => {
    const injector = Injector.create({
      providers: [
        { provide: DOCUMENT, useValue: { defaultView: null } },
        { provide: PLATFORM_ID, useValue: 'server' },
      ],
    });
    const service = runInInjectionContext(injector, () => new ContentExportService());

    expect(() => service.exportPdf({ title: 'Test', sections: [] }, 'test')).toThrow(
      'PDF export is only available in a browser',
    );
  });
});
