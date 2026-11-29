import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { Source } from '../models/source.model';
import { EditorialContentApiService } from './editorial-content-api.service';

@Injectable({ providedIn: 'root' })
export class SourcesService {
  private readonly contentApi = inject(EditorialContentApiService);
  private readonly sources$ = this.contentApi
    .getPublicCollection<Source>('sources', 'assets/data/sources.json')
    .pipe(shareReplay(1));

  getSources(): Observable<Source[]> {
    return this.sources$;
  }
}
