import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { Itinerary } from '../models/itinerary.model';
import { EditorialContentApiService } from './editorial-content-api.service';

@Injectable({ providedIn: 'root' })
export class ItinerariesService {
  private readonly contentApi = inject(EditorialContentApiService);
  private readonly itineraries$ = this.contentApi
    .getPublicCollection<Itinerary>('itineraries', 'assets/data/itineraries.json')
    .pipe(shareReplay(1));

  getItineraries(): Observable<Itinerary[]> {
    return this.itineraries$;
  }
}
