import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { TimelineEvent } from '../models/timeline-event.model';
import { EditorialContentApiService } from './editorial-content-api.service';

@Injectable({ providedIn: 'root' })
export class TimelineService {
  private readonly contentApi = inject(EditorialContentApiService);
  private readonly events$ = this.contentApi
    .getPublicCollection<TimelineEvent>('events', 'assets/data/timeline.json')
    .pipe(shareReplay(1));

  getEvents(): Observable<TimelineEvent[]> {
    return this.events$;
  }
}
