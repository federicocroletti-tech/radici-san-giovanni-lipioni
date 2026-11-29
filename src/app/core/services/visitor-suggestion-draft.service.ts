import { isPlatformBrowser } from '@angular/common';
import { Injectable, inject, PLATFORM_ID } from '@angular/core';

export const SUGGESTION_MIN_LENGTH = 20;
export const SUGGESTION_MAX_LENGTH = 500;

export type SuggestionValidationError = 'required' | 'tooShort' | 'tooLong';

const STORAGE_KEY = 'radici-visitor-suggestion-draft-v1';

export function validateSuggestionMessage(message: string): SuggestionValidationError | null {
  if (!message.trim()) return 'required';
  if (message.length > SUGGESTION_MAX_LENGTH) return 'tooLong';
  if (message.trim().length < SUGGESTION_MIN_LENGTH) return 'tooShort';
  return null;
}

@Injectable({ providedIn: 'root' })
export class VisitorSuggestionDraftService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  load(): string | null {
    if (!this.isBrowser) return null;

    const rawDraft = window.sessionStorage.getItem(STORAGE_KEY);
    if (!rawDraft) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawDraft);
    } catch {
      throw new Error('The saved suggestion draft is invalid.');
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('message' in parsed) ||
      typeof parsed.message !== 'string' ||
      validateSuggestionMessage(parsed.message)
    ) {
      throw new Error('The saved suggestion draft is invalid.');
    }

    return parsed.message;
  }

  save(message: string): void {
    if (!this.isBrowser) throw new Error('Suggestion drafts are only available in a browser.');
    if (validateSuggestionMessage(message)) throw new Error('The suggestion is invalid.');

    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ message: message.trim() }));
  }

  clear(): void {
    if (!this.isBrowser) throw new Error('Suggestion drafts are only available in a browser.');
    window.sessionStorage.removeItem(STORAGE_KEY);
  }
}
