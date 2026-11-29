import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, shareReplay } from 'rxjs';
import {
  ChatbotCitation,
  ChatbotEvidenceStatus,
  ChatbotKnowledgeBase,
  ChatbotKnowledgeEntry,
  ChatbotResponse,
} from '../models/chatbot.model';
import { Place } from '../models/place.model';
import { Source } from '../models/source.model';
import { LanguageService } from './language.service';
import { PlacesService } from './places.service';
import { SourcesService } from './sources.service';

interface IndexedClaim {
  source: Source;
  claim: string;
}

@Injectable({ providedIn: 'root' })
export class ChatbotService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService);
  private readonly placesService = inject(PlacesService);
  private readonly sourcesService = inject(SourcesService);
  private readonly knowledge$ = this.http
    .get<ChatbotKnowledgeBase>('assets/data/chatbot-knowledge.json')
    .pipe(shareReplay(1));

  async ask(question: string, contextPlaceId?: string | null): Promise<ChatbotResponse> {
    const normalizedQuestion = this.normalize(question);
    const [knowledge, places, sources] = await Promise.all([
      firstValueFrom(this.knowledge$),
      firstValueFrom(this.placesService.getPlaces()),
      firstValueFrom(this.sourcesService.getSources()),
    ]);

    const contextualPlace = contextPlaceId
      ? places.find((place) => place.id === contextPlaceId)
      : undefined;
    const placeMatch =
      this.bestPlaceMatch(normalizedQuestion, places) ??
      (contextualPlace && this.isContextualQuestion(normalizedQuestion)
        ? { item: contextualPlace, score: 1 }
        : null);
    const isInDomain =
      Boolean(placeMatch?.score) ||
      this.matchesAny(normalizedQuestion, this.domainTerms()) ||
      Boolean(contextualPlace && this.isContextualQuestion(normalizedQuestion));

    if (!isInDomain) {
      return this.response('chatbot.responses.outOfDomain', 'out-of-domain');
    }

    if (this.matchesAny(normalizedQuestion, this.practicalTerms())) {
      return this.response(
        'chatbot.responses.practicalUnavailable',
        'practical-unverified',
        placeMatch?.item,
      );
    }

    if (placeMatch?.item) {
      const claims = this.retrieveApprovedClaims(placeMatch.item, normalizedQuestion, sources);
      if (claims.length) {
        const verified =
          placeMatch.item.isVerifiedContent &&
          placeMatch.item.sourceStatus === 'verified' &&
          ['approved', 'published'].includes(placeMatch.item.editorialStatus ?? '');
        return {
          text: this.language.t(
            verified
              ? 'chatbot.responses.approvedSource'
              : 'chatbot.responses.attributedSource',
          ),
          evidenceStatus: verified ? 'verified' : 'attributed',
          relatedPlaceId: placeMatch.item.id,
          citations: this.buildCitations(claims),
        };
      }

      return this.response('chatbot.responses.unknown', 'unknown', placeMatch.item);
    }

    const knowledgeMatch = this.bestKnowledgeMatch(normalizedQuestion, knowledge.entries);
    if (knowledgeMatch?.item) {
      return this.buildDemoResponse(knowledgeMatch.item);
    }

    const guideEntry = this.findGeneralGuideEntry(normalizedQuestion, knowledge.entries);
    if (guideEntry) {
      return this.buildDemoResponse(guideEntry);
    }

    return this.response('chatbot.responses.unknown', 'unknown');
  }

  private retrieveApprovedClaims(
    place: Place,
    question: string,
    sources: Source[],
  ): IndexedClaim[] {
    const temporalQuestion = this.matchesAny(question, [
      'quando',
      'data',
      'anno',
      'secolo',
      'when',
      'date',
      'year',
      'century',
      'siecle',
      'annee',
      'date',
    ]);
    const index: IndexedClaim[] = sources.flatMap((source) =>
      source.supports.flatMap((support) =>
        support.approvalStatus === 'approved' && support.placeId === place.id
          ? support.claims
              .filter((claim) => claim.trim().length > 0)
              .map((claim) => ({ source, claim }))
          : [],
      ),
    );

    return temporalQuestion
      ? index.filter((item) => this.matchesAny(item.claim, this.temporalEvidenceTerms()))
      : index;
  }

  private buildCitations(claims: IndexedClaim[]): ChatbotCitation[] {
    const bySource = new Map<string, ChatbotCitation>();
    for (const { source, claim } of claims) {
      const citation = bySource.get(source.id) ?? {
        id: source.id,
        title: source.title,
        creator: source.creator,
        citation: source.citation,
        url: source.url,
        consultedAt: source.consultedAt,
        claims: [],
      };
      if (!citation.claims.includes(claim)) {
        citation.claims.push(claim);
      }
      bySource.set(source.id, citation);
    }
    return [...bySource.values()];
  }

  private buildDemoResponse(entry: ChatbotKnowledgeEntry): ChatbotResponse {
    return {
      text: this.language.localize(entry.answer),
      evidenceStatus: 'demo',
      relatedPlaceId: entry.relatedPlaceId,
    };
  }

  private response(
    key: string,
    evidenceStatus: ChatbotEvidenceStatus,
    place?: Place,
  ): ChatbotResponse {
    return {
      text: this.language.t(key),
      evidenceStatus,
      relatedPlaceId: place?.id,
    };
  }

  private bestPlaceMatch(
    question: string,
    places: Place[],
  ): { item: Place; score: number } | null {
    return (
      places
        .map((place) => {
          const names = [this.language.localize(place.name), ...place.tags].map((value) =>
            this.normalize(value),
          );
          const score = Math.max(
            ...names.map((name) => {
              if (!name) {
                return 0;
              }
              if (question.includes(name)) {
                return 8;
              }
              const tokens = name.split(' ').filter((token) => token.length > 2);
              return tokens.filter((token) => question.includes(token)).length >= 2 ? 3 : 0;
            }),
          );
          return { item: place, score };
        })
        .filter((match) => match.score > 0)
        .sort((left, right) => right.score - left.score)[0] ?? null
    );
  }

  private bestKnowledgeMatch(
    question: string,
    entries: ChatbotKnowledgeEntry[],
  ): { item: ChatbotKnowledgeEntry; score: number } | null {
    return (
      entries
        .filter((entry) => entry.contentClass === 'demo')
        .map((entry) => ({
          item: entry,
          score: this.score(question, [entry.intent, ...entry.keywords]),
        }))
        .filter((match) => match.score >= 2)
        .sort((left, right) => right.score - left.score)[0] ?? null
    );
  }

  private findGeneralGuideEntry(
    question: string,
    entries: ChatbotKnowledgeEntry[],
  ): ChatbotKnowledgeEntry | undefined {
    if (
      this.matchesAny(question, [
        'cosa vedere',
        'cosa visitare',
        'what to see',
        'what to visit',
        'quoi voir',
        'que visiter',
      ])
    ) {
      return entries.find(
        (entry) => entry.intent === 'itinerary_help' && entry.contentClass === 'demo',
      );
    }
    return undefined;
  }

  private score(question: string, candidates: string[]): number {
    return candidates.reduce((score, candidate) => {
      const normalized = this.normalize(candidate);
      if (!normalized) {
        return score;
      }
      if (question.includes(normalized)) {
        return score + 8;
      }
      const tokens = normalized.split(' ').filter((token) => token.length > 2);
      return score + tokens.filter((token) => question.includes(token)).length;
    }, 0);
  }

  private domainTerms(): string[] {
    return [
      'san giovanni lipioni',
      'radici',
      'borgo',
      'paese',
      'mappa',
      'map',
      'carte',
      'itinerario',
      'itinerari',
      'percorso',
      'route',
      'itineraire',
      'racconto',
      'racconti',
      'story',
      'stories',
      'histoire',
      'privacy',
      'cookie',
      'progetto',
      'project',
      'projet',
      'guida',
      'guide',
    ];
  }

  private isContextualQuestion(question: string): boolean {
    return this.matchesAny(question, [
      'questo luogo',
      'questo posto',
      'dimmi di piu',
      'dettagli',
      'this place',
      'tell me more',
      'more details',
      'more information',
      'ce lieu',
      'plus de details',
      'plus d information',
    ]);
  }

  private practicalTerms(): string[] {
    return [
      'orari',
      'aperto',
      'apertura',
      'parcheggio',
      'parcheggiare',
      'trasporti',
      'autobus',
      'ristorante',
      'ristoranti',
      'mangiare',
      'dormire',
      'alloggio',
      'prezzo',
      'prezzi',
      'costo',
      'meteo',
      'eventi',
      'accessibilita',
      'accommodation',
      'lodging',
      'weather',
      'events',
      'event',
      'ticket',
      'price',
      'cost',
      'parking',
      'hours',
      'hour',
      'opening',
      'opening hours',
      'opening time',
      'public transport',
      'restaurant',
      'accessible',
      'accessibility',
      'heures',
      'ouvert',
      'ouverture',
      'horaires',
      'stationnement',
      'transport',
      'hebergement',
      'meteo',
      'evenement',
      'prix',
      'accessibilite',
    ];
  }

  private temporalEvidenceTerms(): string[] {
    return [
      'secolo',
      'anni',
      'century',
      'old',
      'siecle',
      '1504',
      '1600',
      '1700',
      '1800',
      '1900',
      'anno',
      'year',
      'annee',
      'datazione',
      'dating',
    ];
  }

  private matchesAny(question: string, terms: string[]): boolean {
    const paddedQuestion = ` ${this.normalize(question)} `;
    return terms.some((term) => paddedQuestion.includes(` ${this.normalize(term)} `));
  }

  private normalize(value: string): string {
    return value
      .toLocaleLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
