import { vi } from 'vitest';

import '@angular/compiler';

vi.mock('@angular/common/http', () => ({ HttpClient: class HttpClient {} }));
vi.mock('./language.service', () => ({ LanguageService: class LanguageService {} }));
vi.mock('./itineraries.service', () => ({ ItinerariesService: class ItinerariesService {} }));
vi.mock('./places.service', () => ({ PlacesService: class PlacesService {} }));
vi.mock('./stories.service', () => ({ StoriesService: class StoriesService {} }));
vi.mock('./sources.service', () => ({ SourcesService: class SourcesService {} }));

import { HttpClient } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { ChatbotKnowledgeBase } from '../models/chatbot.model';
import { Itinerary } from '../models/itinerary.model';
import { Place } from '../models/place.model';
import { Source } from '../models/source.model';
import { LanguageService } from './language.service';
import { ItinerariesService } from './itineraries.service';
import { PlacesService } from './places.service';
import { StoriesService } from './stories.service';
import { SourcesService } from './sources.service';
import { ChatbotService } from './chatbot.service';

const places: Place[] = [
  {
    id: 'centro-storico',
    name: { it: 'Centro storico', en: 'Historic centre', fr: 'Centre historique' },
    category: 'heritage',
    shortDescription: { it: 'Borgo storico', en: 'Historic village', fr: 'Village historique' },
    description: {
      it: 'Un borgo da visitare a piedi.',
      en: 'A village to explore on foot.',
      fr: 'Un village à explorer à pied.',
    },
    latitude: 41.84,
    longitude: 14.56,
    image: '',
    alt: { it: '', en: '', fr: '' },
    tags: ['centro', 'borgo'],
    relatedPlaceIds: ['fontana-vecchia'],
    isVerifiedContent: true,
  },
  {
    id: 'fontana-vecchia',
    name: { it: 'Fontana Vecchia', en: 'Fontana Vecchia', fr: 'Fontana Vecchia' },
    category: 'memory',
    shortDescription: {
      it: 'Fontana storica in pietra.',
      en: 'Historic stone fountain.',
      fr: 'Fontaine historique en pierre.',
    },
    description: {
      it: 'Un luogo legato agli usi quotidiani dell’acqua.',
      en: 'A place connected to everyday water use.',
      fr: 'Un lieu lié aux usages quotidiens de l’eau.',
    },
    latitude: 41.84,
    longitude: 14.56,
    image: '',
    alt: { it: '', en: '', fr: '' },
    tags: ['fontana', 'fontana vecchia'],
    relatedPlaceIds: ['centro-storico'],
    isVerifiedContent: true,
  },
];

const itineraries: Itinerary[] = [
  {
    id: 'cuore-del-borgo',
    title: {
      it: 'Centro, piazza e memoria valdese',
      en: 'Centre, square and Waldensian memory',
      fr: 'Centre, place et mémoire vaudoise',
    },
    duration: { it: '30-45 minuti', en: '30-45 minutes', fr: '30-45 minutes' },
    difficulty: { it: 'Facile', en: 'Easy', fr: 'Facile' },
    shortDescription: { it: '', en: '', fr: '' },
    description: { it: '', en: '', fr: '' },
    placeIds: ['centro-storico', 'fontana-vecchia'],
    tags: ['centro'],
    verificationStatus: 'unverified',
  },
];

const sources: Source[] = [
  {
    id: 'source-centro',
    title: 'Fonte documentale sul centro',
    creator: 'Archivio locale',
    publisher: null,
    citation: 'Scheda relativa al centro storico.',
    url: 'https://example.test/centro',
    consultedAt: '2026-11-25',
    supports: [
      {
        placeId: 'centro-storico',
        approvalStatus: 'approved',
        claims: ['Il centro occupa il crinale del borgo.'],
      },
    ],
  },
  {
    id: 'source-fountain',
    title: 'Fonte sulla fontana',
    creator: 'Archivio locale',
    publisher: null,
    citation: 'Scheda relativa alla fontana.',
    url: 'https://example.test/fontana',
    consultedAt: '2026-11-25',
    supports: [
      {
        placeId: 'fontana-vecchia',
        approvalStatus: 'approved',
        claims: ['La fontana è un luogo storico.'],
      },
    ],
  },
];

describe('ChatbotService', () => {
  let service: ChatbotService;
  let currentLanguage: 'it' | 'en' | 'fr';

  beforeEach(() => {
    currentLanguage = 'it';
    const knowledge: ChatbotKnowledgeBase = {
      entries: [
        {
          id: 'itinerari',
          intent: 'itinerary_help',
          keywords: ['itinerari', 'percorsi', 'route', 'itineraries'],
          answer: {
            it: 'Itinerari dimostrativi',
            en: 'Demonstration itineraries',
            fr: 'Itinéraires de démonstration',
          },
          source: 'chatbot-knowledge.json',
          contentClass: 'demo',
        },
      ],
    };
    const injector = Injector.create({
      providers: [
        {
          provide: HttpClient,
          useValue: { get: () => of(knowledge) },
        },
        {
          provide: LanguageService,
          useValue: {
            currentLanguage: () => currentLanguage,
            localize: (value: { it: string; en?: string; fr?: string } | string | undefined) =>
              typeof value === 'string' ? value : (value?.[currentLanguage] ?? value?.it ?? ''),
            t: (key: string) => (key === 'location.intro' ? 'Nell’Alto Vastese, in Abruzzo.' : key),
          },
        },
        { provide: PlacesService, useValue: { getPlaces: () => of(places) } },
        { provide: ItinerariesService, useValue: { getItineraries: () => of(itineraries) } },
        { provide: StoriesService, useValue: { getStories: () => of([]) } },
        { provide: SourcesService, useValue: { getSources: () => of(sources) } },
      ],
    });
    service = runInInjectionContext(injector, () => new ChatbotService());
  });

  it('keeps fallback itinerary guidance explicitly classified as demo content', async () => {
    const response = await service.ask('Cosa vedere in paese?');

    expect(response.text).toBe('Itinerari dimostrativi');
    expect(response.evidenceStatus).toBe('demo');
    expect(response.citations).toBeUndefined();
  });

  it('retrieves only explicitly approved source claims with their citations', async () => {
    const response = await service.ask('Parlami del centro storico');

    expect(response.evidenceStatus).toBe('attributed');
    expect(response.citations).toEqual([
      expect.objectContaining({
        id: 'source-centro',
        title: 'Fonte documentale sul centro',
        claims: ['Il centro occupa il crinale del borgo.'],
      }),
    ]);
  });

  it('does not return unreviewed historical claims as facts', async () => {
    const response = await service.ask(
      'In quale secolo è stata costruita la Fontana Vecchia?',
    );

    expect(response.evidenceStatus).toBe('unknown');
    expect(response.citations).toBeUndefined();
  });

  it('does not invent practical details such as opening hours', async () => {
    const response = await service.ask('Quali sono gli orari della Fontana Vecchia?');

    expect(response.evidenceStatus).toBe('practical-unverified');
    expect(response.citations).toBeUndefined();
  });

  it('blocks questions outside the guide domain', async () => {
    const response = await service.ask('Qual è la capitale del Giappone?');

    expect(response.evidenceStatus).toBe('out-of-domain');
    expect(response.citations).toBeUndefined();
  });

  it('retrieves cited records from English and French place names', async () => {
    currentLanguage = 'en';
    const english = await service.ask('Tell me about the Historic centre');
    currentLanguage = 'fr';
    const french = await service.ask('Parle-moi du Centre historique');

    expect(english.evidenceStatus).toBe('attributed');
    expect(english.citations?.[0]?.id).toBe('source-centro');
    expect(french.evidenceStatus).toBe('attributed');
    expect(french.citations?.[0]?.id).toBe('source-centro');
  });
});
