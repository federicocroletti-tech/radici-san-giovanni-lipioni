import { JsonPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  AdminContentResource,
  EditorialAdminApiService,
  EditorialRecord,
  EditorialUser,
} from '../../core/services/editorial-admin-api.service';
import { EditorialAuthService } from '../../core/services/editorial-auth.service';

const RESOURCES: { id: AdminContentResource; label: string }[] = [
  { id: 'places', label: 'Luoghi' },
  { id: 'itineraries', label: 'Itinerari' },
  { id: 'stories', label: 'Racconti' },
  { id: 'events', label: 'Cronologia' },
  { id: 'sources', label: 'Fonti' },
];

const EDITORIAL_STATUSES = ['draft', 'review', 'approved', 'published', 'archived'];

@Component({
  selector: 'app-editorial-admin-page',
  standalone: true,
  imports: [FormsModule, JsonPipe],
  template: `
    <main class="editorial-admin">
      <header class="admin-heading">
        <div>
          <p class="eyebrow">Area redazione</p>
          <h1>Gestione editoriale</h1>
          <p>Modifica i contenuti, inviali in revisione e controlla la cronologia.</p>
        </div>
        @if (auth.user(); as user) {
          <div class="session">
            <span>{{ user.profile['email'] ?? user.profile['sub'] }}</span>
            <button type="button" class="secondary" (click)="logout()">Esci</button>
          </div>
        }
      </header>

      @if (error()) {
        <p class="notice error" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="notice" role="status">{{ notice() }}</p>
      }

      @if (!auth.user()) {
        <section class="panel login-panel">
          <h2>Accesso redazione</h2>
          <p>Accedi con l’account autorizzato per gestire i contenuti.</p>
          @if (auth.error()) {
            <p class="notice error" role="alert">{{ auth.error() }}</p>
          }
          <button type="button" [disabled]="!auth.isConfigured()" (click)="login()">
            Accedi con OIDC
          </button>
        </section>
      } @else {
        <section class="panel toolbar" aria-label="Filtri contenuti">
          <label>
            Tipo di contenuto
            <select [(ngModel)]="resource" (ngModelChange)="loadRecords()">
              @for (item of resources; track item.id) {
                <option [value]="item.id">{{ item.label }}</option>
              }
            </select>
          </label>
          <label>
            Stato editoriale
            <select [(ngModel)]="statusFilter" (ngModelChange)="loadRecords()">
              <option value="">Tutti</option>
              @for (status of statuses; track status) {
                <option [value]="status">{{ status }}</option>
              }
            </select>
          </label>
          <button type="button" class="secondary" (click)="loadRecords()">Aggiorna elenco</button>
          @if (canEdit()) {
            <button type="button" (click)="createDraft()">Nuova bozza</button>
          }
        </section>

        <div class="workspace">
          <section class="panel record-list" aria-label="Elenco contenuti">
            <h2>{{ resourceLabel }}</h2>
            @if (loading()) {
              <p>Caricamento…</p>
            } @else if (records().length === 0) {
              <p>Nessun contenuto per questo filtro.</p>
            } @else {
              @for (record of records(); track record.id) {
                <button
                  type="button"
                  class="record-row"
                  [class.selected]="selectedRecord()?.id === record.id"
                  (click)="selectRecord(record)"
                >
                  <strong>{{ recordTitle(record) }}</strong>
                  <span>{{ record.editorialStatus }} · v{{ record.version }}</span>
                  <small>{{ record.id }}</small>
                </button>
              }
            }
          </section>

          <section class="panel editor-panel" aria-label="Scheda editoriale">
            @if (selectedRecord(); as record) {
              <div class="record-heading">
                <div>
                  <h2>{{ recordTitle(record) }}</h2>
                  <p>{{ record.editorialStatus }} · versione {{ record.version }}</p>
                </div>
                @if (canReview()) {
                  <button type="button" class="secondary" (click)="loadHistory()">Cronologia</button>
                }
              </div>
              <p class="help">
                Compila i campi della scheda e le traduzioni <code>it</code>, <code>en</code> e
                <code>fr</code>. Le modifiche vengono salvate come bozza.
              </p>
              <label for="editorial-json">Dati della scheda</label>
              <textarea
                id="editorial-json"
                name="editorial-json"
                [(ngModel)]="editorText"
                rows="20"
                spellcheck="false"
                [readonly]="record.editorialStatus !== 'draft'"
              ></textarea>
              <div class="actions">
                @if (record.editorialStatus === 'draft' && canEdit()) {
                  <button type="button" (click)="saveDraft()">Salva bozza</button>
                }
                @if (availableTransitions().length > 0) {
                  <select name="next-status" [(ngModel)]="nextStatus">
                    @for (status of availableTransitions(); track status) {
                      <option [value]="status">{{ status }}</option>
                    }
                  </select>
                  <input
                    name="transition-comment"
                    [(ngModel)]="transitionComment"
                    placeholder="Motivazione della transizione"
                    aria-label="Motivazione della transizione"
                  />
                  <button type="button" class="secondary" (click)="transition()">Applica stato</button>
                }
              </div>
              @if (resource === 'places' && canEdit()) {
                <div class="upload-panel">
                  <label for="editorial-image">Carica immagine JPEG, PNG o WebP (max 8 MB)</label>
                  <input
                    id="editorial-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    (change)="uploadImage($event)"
                  />
                  <div class="rights-fields">
                    <input name="image-author" [(ngModel)]="imageRights.author" placeholder="Autore" aria-label="Autore immagine" />
                    <input name="image-source" [(ngModel)]="imageRights.source" placeholder="Fonte immagine" aria-label="Fonte immagine" />
                    <input name="image-license" [(ngModel)]="imageRights.license" placeholder="Licenza" aria-label="Licenza immagine" />
                    <input
                      name="image-attribution"
                      [(ngModel)]="imageRights.attribution"
                      placeholder="Attribuzione"
                      aria-label="Attribuzione immagine"
                    />
                    @if (currentRole() === 'publisher' || currentRole() === 'admin') {
                      <button type="button" class="secondary" (click)="documentRights()">
                        Registra i diritti documentati
                      </button>
                    }
                  </div>
                  @if (uploadedAssetUrl()) {
                    <p>
                      Immagine pronta: il riferimento è stato aggiunto alla scheda; salva la bozza.
                      <code>{{ uploadedAssetUrl() }}</code>
                    </p>
                  }
                </div>
              }
              @if (history().length > 0) {
                <details>
                  <summary>Registro modifiche</summary>
                  <pre>{{ history() | json }}</pre>
                </details>
              }
            } @else {
              <h2>Seleziona un contenuto</h2>
              <p>Oppure crea una nuova bozza dall’elenco.</p>
            }
          </section>
        </div>

        @if (currentRole() === 'admin') {
          <section class="panel user-panel">
            <h2>Utenti redazione</h2>
            <div class="user-form">
              <input name="user-subject" [(ngModel)]="userForm.subject" placeholder="OIDC subject" aria-label="OIDC subject" />
              <input name="user-email" [(ngModel)]="userForm.email" placeholder="Email" aria-label="Email utente" />
              <input name="user-name" [(ngModel)]="userForm.display_name" placeholder="Nome visualizzato" aria-label="Nome visualizzato" />
              <select name="user-role" [(ngModel)]="userForm.role">
                <option value="editor">Editor</option>
                <option value="reviewer">Revisore</option>
                <option value="publisher">Publisher</option>
                <option value="admin">Admin</option>
              </select>
              <label class="active-toggle">
                <input name="user-active" type="checkbox" [(ngModel)]="userForm.active" />
                Utente attivo
              </label>
              <button type="button" (click)="saveUser()">Salva utente</button>
            </div>
            @for (user of users(); track user.subject) {
              <p>
                {{ user.email }} · {{ user.role }} · {{ user.active ? 'attivo' : 'disattivato' }}
                <button type="button" class="secondary" (click)="editUser(user)">Modifica</button>
              </p>
            }
          </section>
        }
      }
    </main>
  `,
  styles: [
    `
      :host { display: block; padding: 2rem 1rem 5rem; }
      .editorial-admin { max-width: 1280px; margin: 0 auto; color: var(--color-text, #29251f); }
      .admin-heading, .record-heading, .toolbar, .actions, .session { display: flex; align-items: center; gap: 1rem; }
      .admin-heading, .record-heading { justify-content: space-between; }
      .admin-heading { margin-bottom: 1.5rem; }
      .admin-heading h1 { margin: .25rem 0; }
      .panel { padding: 1.25rem; border: 1px solid #d8cbb8; border-radius: 12px; background: #fffdf9; }
      .toolbar { flex-wrap: wrap; margin-bottom: 1rem; }
      label { display: grid; gap: .35rem; font-weight: 600; }
      input, select, textarea { min-width: 0; padding: .65rem; border: 1px solid #a79a87; border-radius: 6px; font: inherit; }
      button { padding: .65rem .9rem; border: 0; border-radius: 6px; background: #6b472b; color: white; font: inherit; cursor: pointer; }
      button.secondary { background: #e9e1d5; color: #29251f; }
      button:disabled { opacity: .6; cursor: wait; }
      .workspace { display: grid; grid-template-columns: minmax(230px, .7fr) minmax(0, 1.8fr); gap: 1rem; }
      .record-list { align-self: start; max-height: 75vh; overflow: auto; }
      .record-row { display: grid; width: 100%; margin-top: .5rem; text-align: left; background: transparent; color: inherit; border: 1px solid #e2d8ca; }
      .record-row.selected { border-color: #6b472b; background: #f5eee4; }
      .record-row span, .record-row small, .muted, .help { color: #625a4f; }
      .record-row small { overflow-wrap: anywhere; }
      .editor-panel textarea { width: 100%; margin: .5rem 0 1rem; resize: vertical; font-family: ui-monospace, monospace; }
      .actions { flex-wrap: wrap; margin-bottom: 1.5rem; }
      .actions input { flex: 1 1 220px; }
      .upload-panel { display: grid; gap: .75rem; padding-top: 1rem; border-top: 1px solid #e2d8ca; }
      .rights-fields, .user-form { display: flex; flex-wrap: wrap; gap: .5rem; }
      .rights-fields input, .user-form input { flex: 1 1 180px; }
      .notice { margin: 1rem 0; padding: .8rem 1rem; border-radius: 6px; background: #e9f2e7; }
      .notice.error { background: #fbe7e2; color: #762d1d; }
      .login-panel { max-width: 520px; }
      .user-panel { margin-top: 1rem; }
      pre { max-height: 30rem; overflow: auto; white-space: pre-wrap; }
      @media (max-width: 760px) {
        .workspace { grid-template-columns: 1fr; }
        .admin-heading, .record-heading { align-items: flex-start; flex-direction: column; }
        .record-list { max-height: 40vh; }
      }
    `,
  ],
})
export class EditorialAdminPage {
  readonly auth = inject(EditorialAuthService);
  readonly resources = RESOURCES;
  readonly statuses = EDITORIAL_STATUSES;
  readonly records = signal<EditorialRecord[]>([]);
  readonly selectedRecord = signal<EditorialRecord | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly loading = signal(false);
  readonly history = signal<unknown[]>([]);
  readonly uploadedAssetUrl = signal<string | null>(null);
  readonly users = signal<EditorialUser[]>([]);
  readonly currentRole = signal('');
  resource: AdminContentResource = 'places';
  statusFilter = '';
  editorText = '';
  nextStatus = 'review';
  transitionComment = '';
  imageRights = { author: '', source: '', license: '', attribution: '' };
  userForm = {
    subject: '',
    email: '',
    display_name: '',
    role: 'editor' as EditorialUser['role'],
    active: true,
  };
  private readonly api = inject(EditorialAdminApiService);

  constructor() {
    void this.initialize();
  }

  get resourceLabel(): string {
    return RESOURCES.find((item) => item.id === this.resource)?.label ?? this.resource;
  }

  canEdit(): boolean {
    return this.currentRole() === 'editor' || this.currentRole() === 'admin';
  }

  canReview(): boolean {
    return ['reviewer', 'publisher', 'admin'].includes(this.currentRole());
  }

  editUser(user: EditorialUser): void {
    this.userForm = {
      subject: user.subject,
      email: user.email,
      display_name: user.display_name,
      role: user.role,
      active: user.active,
    };
  }

  async login(): Promise<void> {
    await this.runAction(() => this.auth.login());
  }

  async logout(): Promise<void> {
    await this.runAction(() => this.auth.logout());
  }

  async loadRecords(): Promise<void> {
    await this.runAction(async () => {
      this.loading.set(true);
      this.records.set(await this.api.listRecords(this.resource, this.statusFilter || undefined));
    });
    this.loading.set(false);
  }

  async createDraft(): Promise<void> {
    await this.runAction(async () => {
      const created = await this.api.createRecord(this.resource, {});
      this.selectRecord(created);
      this.notice.set('Bozza creata.');
      await this.refreshRecords();
    });
  }

  selectRecord(record: EditorialRecord): void {
    this.selectedRecord.set(record);
    this.editorText = JSON.stringify(record, null, 2);
    this.history.set([]);
    this.uploadedAssetUrl.set(null);
    this.nextStatus = record.editorialStatus === 'review' ? 'approved' : 'review';
  }

  recordTitle(record: EditorialRecord): string {
    const title = record['title'] ?? record['name'];
    if (typeof title === 'string') return title;
    if (title && typeof title === 'object') {
      const localized = title as Record<string, unknown>;
      return String(localized['it'] ?? localized['en'] ?? localized['fr'] ?? record.id);
    }
    return record.id;
  }

  availableTransitions(): string[] {
    const status = this.selectedRecord()?.editorialStatus;
    const role = this.currentRole();
    const transitions: Record<string, Record<string, string[]>> = {
      draft: { review: ['editor', 'admin'], archived: ['admin'] },
      review: {
        draft: ['editor', 'reviewer', 'admin'],
        approved: ['reviewer', 'admin'],
        archived: ['admin'],
      },
      approved: {
        draft: ['reviewer', 'admin'],
        published: ['publisher', 'admin'],
        archived: ['admin'],
      },
      published: { archived: ['admin'] },
      archived: { draft: ['admin'] },
    };
    return Object.entries(transitions[status ?? ''] ?? {})
      .filter(([, roles]) => roles.includes(role))
      .map(([target]) => target);
  }

  async saveDraft(): Promise<void> {
    await this.runAction(async () => {
      const current = this.selectedRecord();
      if (!current) return;
      const content = this.parseEditorText();
      const updated = await this.api.updateRecord(this.resource, current, content);
      this.selectRecord(updated);
      this.notice.set('Bozza salvata.');
      await this.refreshRecords();
    });
  }

  async transition(): Promise<void> {
    await this.runAction(async () => {
      const current = this.selectedRecord();
      if (!current) return;
      if (['draft', 'archived'].includes(this.nextStatus) && !this.transitionComment.trim()) {
        throw new Error('Indica la motivazione per restituire o archiviare il contenuto.');
      }
      const updated = await this.api.transition(
        this.resource,
        current,
        this.nextStatus,
        this.transitionComment,
      );
      this.selectRecord(updated);
      this.transitionComment = '';
      this.notice.set(`Stato aggiornato: ${updated.editorialStatus}.`);
      await this.refreshRecords();
    });
  }

  async loadHistory(): Promise<void> {
    await this.runAction(async () => {
      const current = this.selectedRecord();
      if (current) this.history.set(await this.api.history(this.resource, current));
    });
  }

  async uploadImage(event: Event): Promise<void> {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return;
    const file = input.files[0];
    await this.runAction(async () => {
      const uploaded = await this.api.uploadImage(file, this.imageRights);
      this.uploadedAssetUrl.set(uploaded.url);
      const current = this.selectedRecord();
      if (current && this.resource === 'places') {
        const record = this.parseEditorText();
        record['image'] = uploaded.url;
        this.editorText = JSON.stringify(record, null, 2);
      }
      this.notice.set('Immagine pronta. Salva la bozza per applicare il nuovo riferimento.');
    });
    input.value = '';
  }

  async documentRights(): Promise<void> {
    await this.runAction(async () => {
      const assetId = this.uploadedAssetUrl()?.split('/').pop();
      if (!assetId) throw new Error('Carica prima una nuova immagine.');
      if (Object.values(this.imageRights).some((value) => !value.trim())) {
        throw new Error('Completa autore, fonte, licenza e attribuzione prima di registrare i diritti.');
      }
      await this.api.documentImageRights(assetId, this.imageRights);
      this.notice.set('Provenienza e diritti immagine registrati.');
    });
  }

  async saveUser(): Promise<void> {
    await this.runAction(async () => {
      const { subject, ...user } = this.userForm;
      if (!subject.trim()) throw new Error('Inserisci il subject OIDC dell’utente.');
      await this.api.saveUser(subject.trim(), user);
      this.users.set(await this.api.listUsers());
      this.userForm = {
        subject: '',
        email: '',
        display_name: '',
        role: 'editor',
        active: true,
      };
      this.notice.set('Utente redazione salvato.');
    });
  }

  private async initialize(): Promise<void> {
    try {
      await this.auth.initialize();
      if (!this.auth.user()) return;
      const current = await this.api.currentUser();
      this.currentRole.set(current.role);
      await this.loadRecords();
      if (current.role === 'admin') this.users.set(await this.api.listUsers());
    } catch (error) {
      this.error.set(describeApiError(error));
    }
  }

  private parseEditorText(): Record<string, unknown> {
    let value: unknown;
    try {
      value = JSON.parse(this.editorText);
    } catch {
      throw new Error('La scheda non contiene JSON valido.');
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('La scheda deve essere un oggetto.');
    }
    return value as Record<string, unknown>;
  }

  private async runAction(action: () => Promise<unknown>): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(describeApiError(error));
    }
  }

  private async refreshRecords(): Promise<void> {
    this.records.set(await this.api.listRecords(this.resource, this.statusFilter || undefined));
  }
}

@Component({
  selector: 'app-editorial-login-callback',
  standalone: true,
  template: `<main class="callback"><p>{{ message }}</p></main>`,
  styles: [`.callback { max-width: 42rem; margin: 4rem auto; padding: 1rem; }`],
})
export class EditorialLoginCallbackPage {
  message = 'Verifica della sessione OIDC…';
  private readonly auth = inject(EditorialAuthService);
  private readonly router = inject(Router);

  constructor() {
    void this.completeSignIn();
  }

  private async completeSignIn(): Promise<void> {
    try {
      await this.auth.completeSignIn();
      await this.router.navigateByUrl('/admin');
    } catch (error) {
      this.message = describeApiError(error);
    }
  }
}

function describeApiError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const detail = error.error?.detail;
    return typeof detail === 'string' ? detail : `Richiesta non riuscita (HTTP ${error.status}).`;
  }
  return error instanceof Error ? error.message : 'Operazione non riuscita.';
}
