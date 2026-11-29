import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { Story } from '../models/story.model';
import { EditorialContentApiService } from './editorial-content-api.service';

@Injectable({ providedIn: 'root' })
export class StoriesService {
  private readonly contentApi = inject(EditorialContentApiService);
  private readonly stories$ = this.contentApi
    .getPublicCollection<Story>('stories', 'assets/data/stories.json')
    .pipe(shareReplay(1));

  getStories(): Observable<Story[]> {
    return this.stories$;
  }
}
