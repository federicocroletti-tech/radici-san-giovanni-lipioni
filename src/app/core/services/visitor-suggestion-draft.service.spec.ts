import '@angular/compiler';

import { Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import {
  SUGGESTION_MAX_LENGTH,
  SUGGESTION_MIN_LENGTH,
  validateSuggestionMessage,
  VisitorSuggestionDraftService,
} from './visitor-suggestion-draft.service';

describe('visitor suggestion drafts', () => {
  function createService(): VisitorSuggestionDraftService {
    const injector = Injector.create({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }, VisitorSuggestionDraftService],
    });
    return runInInjectionContext(injector, () => injector.get(VisitorSuggestionDraftService));
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('validates required, minimum and maximum message lengths', () => {
    expect(validateSuggestionMessage('   ')).toBe('required');
    expect(validateSuggestionMessage('short')).toBe('tooShort');
    expect(validateSuggestionMessage('a'.repeat(SUGGESTION_MIN_LENGTH))).toBeNull();
    expect(validateSuggestionMessage('a'.repeat(SUGGESTION_MAX_LENGTH))).toBeNull();
    expect(validateSuggestionMessage('a'.repeat(SUGGESTION_MAX_LENGTH + 1))).toBe('tooLong');
  });

  it('stores, restores and clears a draft only in the current tab session', () => {
    const service = createService();
    const message = 'A useful suggestion for the village guide.';

    service.save(message);
    expect(service.load()).toBe(message);

    service.clear();
    expect(service.load()).toBeNull();
  });

  it('surfaces browser storage failures instead of reporting a successful save', () => {
    const service = createService();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });

    expect(() => service.save('A useful suggestion for the village guide.')).toThrow(
      'Storage is full',
    );
  });

  it('rejects malformed saved drafts so the page can offer recovery', () => {
    sessionStorage.setItem('radici-visitor-suggestion-draft-v1', '{');

    expect(() => createService().load()).toThrow('The saved suggestion draft is invalid.');
  });
});
