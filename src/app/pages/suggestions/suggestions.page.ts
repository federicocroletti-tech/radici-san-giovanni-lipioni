import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, DestroyRef, inject, signal } from '@angular/core';
import { LanguageService } from '../../core/services/language.service';
import {
  SUGGESTION_MAX_LENGTH,
  SuggestionValidationError,
  validateSuggestionMessage,
  VisitorSuggestionDraftService,
} from '../../core/services/visitor-suggestion-draft.service';
import { SeoService } from '../../core/services/seo.service';

type DraftStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-suggestions-page',
  template: `
    <section class="page-heading">
      <p class="eyebrow">{{ i18n.t('suggestions.eyebrow') }}</p>
      <h1>{{ i18n.t('suggestions.title') }}</h1>
      <p>{{ i18n.t('suggestions.intro') }}</p>
    </section>

    <section class="section suggestion-card content-card">
      <p [attr.role]="online() ? 'status' : 'alert'">
        {{ i18n.t(online() ? 'suggestions.online' : 'suggestions.offline') }}
      </p>

      @if (status() === 'loading') {
        <p role="status" aria-live="polite">{{ i18n.t('suggestions.loading') }}</p>
      } @else {
        <form (submit)="saveDraft($event)" novalidate [attr.aria-busy]="status() === 'saving'">
          <label for="suggestion-message">{{ i18n.t('suggestions.messageLabel') }}</label>
          <p id="suggestion-help" class="muted">{{ i18n.t('suggestions.messageHelp') }}</p>
          <textarea
            id="suggestion-message"
            [value]="message()"
            (input)="updateMessage($event)"
            [attr.maxlength]="maxLength"
            [attr.aria-invalid]="validationError() ? 'true' : null"
            aria-describedby="suggestion-help suggestion-error"
          ></textarea>
          <p class="character-count">{{ message().length }} / {{ maxLength }}</p>
          @if (validationError()) {
            <p id="suggestion-error" class="error-message" role="alert">
              {{ i18n.t('suggestions.validation.' + validationError()) }}
            </p>
          }

          <p class="privacy-note">{{ i18n.t('suggestions.privacy') }}</p>

          <div class="actions-row">
            <button type="submit" class="button" [disabled]="status() === 'saving'">
              {{ i18n.t(status() === 'saving' ? 'suggestions.saving' : 'suggestions.saveDraft') }}
            </button>
            <button
              type="button"
              class="button secondary"
              [disabled]="!message().trim()"
              (click)="copyDraft()"
            >
              {{ i18n.t('suggestions.copyDraft') }}
            </button>
          </div>
        </form>

        @if (status() === 'saved') {
          <p class="success-message" role="status" aria-live="polite">
            {{ i18n.t('suggestions.saved') }}
          </p>
          <button type="button" class="text-button" (click)="clearDraft()">
            {{ i18n.t('suggestions.deleteDraft') }}
          </button>
        } @else if (status() === 'error') {
          <p class="error-message" role="alert">{{ i18n.t('suggestions.saveError') }}</p>
          <div class="actions-row">
            <button type="button" class="text-button" (click)="saveDraft()">
              {{ i18n.t('suggestions.retrySave') }}
            </button>
            <button type="button" class="text-button" (click)="clearDraft()">
              {{ i18n.t('suggestions.clearSavedDraft') }}
            </button>
          </div>
        }

        @if (copyStatus() === 'copied') {
          <p role="status" aria-live="polite">{{ i18n.t('suggestions.copied') }}</p>
        } @else if (copyStatus() === 'error') {
          <p class="error-message" role="alert">{{ i18n.t('suggestions.copyError') }}</p>
        }

        <h2>{{ i18n.t('suggestions.handoffTitle') }}</h2>
        <p>{{ i18n.t('suggestions.handoffText') }}</p>
        <p class="muted">{{ i18n.t('suggestions.externalPrivacy') }}</p>
        <div class="actions-row">
          <a
            class="button"
            href="https://www.comune.sangiovannilipioni.ch.it/it/new-issue"
            target="_blank"
            rel="noopener noreferrer"
            referrerpolicy="no-referrer"
          >
            {{ i18n.t('suggestions.openOfficialForm') }}
          </a>
          <a class="button secondary" href="tel:+390873952231">
            {{ i18n.t('suggestions.callMunicipality') }}
          </a>
        </div>
      }
    </section>
  `,
  styleUrl: './suggestions.page.scss',
})
export class SuggestionsPage {
  readonly i18n = inject(LanguageService);
  readonly message = signal('');
  readonly status = signal<DraftStatus>('loading');
  readonly online = signal(true);
  readonly validationError = signal<SuggestionValidationError | null>(null);
  readonly copyStatus = signal<'idle' | 'copied' | 'error'>('idle');
  readonly maxLength = SUGGESTION_MAX_LENGTH;

  private readonly draftService = inject(VisitorSuggestionDraftService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    inject(SeoService).usePage('suggestions');

    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view) return;

      const updateConnection = () => this.online.set(view.navigator.onLine);
      updateConnection();
      view.addEventListener('online', updateConnection);
      view.addEventListener('offline', updateConnection);
      this.destroyRef.onDestroy(() => {
        view.removeEventListener('online', updateConnection);
        view.removeEventListener('offline', updateConnection);
      });

      this.restoreDraft();
    });
  }

  updateMessage(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement)) return;
    this.message.set(target.value);
    this.copyStatus.set('idle');
    if (this.validationError()) {
      this.validationError.set(validateSuggestionMessage(target.value));
    }
  }

  saveDraft(event?: Event): void {
    event?.preventDefault();
    const message = this.message();
    const validationError = validateSuggestionMessage(message);
    this.validationError.set(validationError);
    if (validationError) return;

    this.status.set('saving');
    try {
      this.draftService.save(message);
      this.message.set(message.trim());
      this.status.set('saved');
    } catch {
      this.status.set('error');
    }
  }

  async copyDraft(): Promise<void> {
    try {
      const clipboard = this.document.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('Clipboard access is unavailable.');
      await clipboard.writeText(this.message().trim());
      this.copyStatus.set('copied');
    } catch {
      this.copyStatus.set('error');
    }
  }

  clearDraft(): void {
    try {
      this.draftService.clear();
      this.message.set('');
      this.validationError.set(null);
      this.copyStatus.set('idle');
      this.status.set('ready');
    } catch {
      this.status.set('error');
    }
  }

  private restoreDraft(): void {
    try {
      const draft = this.draftService.load();
      this.message.set(draft ?? '');
      this.status.set(draft ? 'saved' : 'ready');
    } catch {
      this.status.set('error');
    }
  }
}
