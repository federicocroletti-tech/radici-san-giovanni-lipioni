import { HttpClient, HttpHeaders } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { EDITORIAL_API_BASE_URL } from './editorial-content-api.service';
import { EditorialAuthService } from './editorial-auth.service';

export type AdminContentResource =
  | 'places'
  | 'itineraries'
  | 'stories'
  | 'sources'
  | 'events';

export interface EditorialRecord {
  id: string;
  editorialStatus: string;
  version: number;
  [field: string]: unknown;
}

export interface EditorialUser {
  subject: string;
  email: string;
  display_name: string;
  role: 'editor' | 'reviewer' | 'publisher' | 'admin';
  active: boolean;
}

@Injectable({ providedIn: 'root' })
export class EditorialAdminApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(EditorialAuthService);
  private readonly document = inject(DOCUMENT);
  private readonly apiBaseUrl =
    (inject(EDITORIAL_API_BASE_URL) ?? '/api/v1').replace(/\/+$/, '') || '/api/v1';

  async currentUser(): Promise<{ subject: string; role: string }> {
    return firstValueFrom(
      this.http.get<{ subject: string; role: string }>(`${this.apiBaseUrl}/editorial/me`, {
        headers: this.authorizationHeaders(),
      }),
    );
  }

  async listRecords(
    resource: AdminContentResource,
    status?: string,
  ): Promise<EditorialRecord[]> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return firstValueFrom(
      this.http.get<EditorialRecord[]>(
        `${this.apiBaseUrl}/editorial/${resource}${query}`,
        { headers: this.authorizationHeaders() },
      ),
    );
  }

  async createRecord(
    resource: AdminContentResource,
    record: Record<string, unknown>,
  ): Promise<EditorialRecord> {
    return firstValueFrom(
      this.http.post<EditorialRecord>(`${this.apiBaseUrl}/editorial/${resource}`, record, {
        headers: this.authorizationHeaders(),
      }),
    );
  }

  async updateRecord(
    resource: AdminContentResource,
    record: EditorialRecord,
    content: Record<string, unknown>,
  ): Promise<EditorialRecord> {
    return firstValueFrom(
      this.http.put<EditorialRecord>(
        `${this.apiBaseUrl}/editorial/${resource}/${encodeURIComponent(record.id)}`,
        content,
        {
          headers: this.authorizationHeaders().set('If-Match', `"${record.version}"`),
        },
      ),
    );
  }

  async transition(
    resource: AdminContentResource,
    record: EditorialRecord,
    to: string,
    comment: string,
  ): Promise<EditorialRecord> {
    return firstValueFrom(
      this.http.post<EditorialRecord>(
        `${this.apiBaseUrl}/editorial/${resource}/${encodeURIComponent(record.id)}/transitions`,
        { to, comment },
        {
          headers: this.authorizationHeaders().set('If-Match', `"${record.version}"`),
        },
      ),
    );
  }

  async archive(
    resource: AdminContentResource,
    record: EditorialRecord,
    comment: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${this.apiBaseUrl}/editorial/${resource}/${encodeURIComponent(record.id)}`,
        {
          body: { comment },
          headers: this.authorizationHeaders().set('If-Match', `"${record.version}"`),
        },
      ),
    );
  }

  async history(resource: AdminContentResource, record: EditorialRecord): Promise<unknown[]> {
    return firstValueFrom(
      this.http.get<unknown[]>(
        `${this.apiBaseUrl}/editorial/${resource}/${encodeURIComponent(record.id)}/history`,
        { headers: this.authorizationHeaders() },
      ),
    );
  }

  async uploadImage(file: File, rights: Record<string, string>): Promise<{ id: string; url: string }> {
    const headers = this.authorizationHeaders();
    const origin = this.document.defaultView?.location.origin;
    if (!origin) throw new Error('Il caricamento delle immagini richiede un browser.');
    const apiOrigin = new URL(this.apiBaseUrl, origin).origin;
    if (apiOrigin !== origin) {
      throw new Error('Per associare immagini, configura l’API editoriale dietro lo stesso dominio del sito.');
    }
    const metadata = Object.fromEntries(
      Object.entries(rights).filter(([, value]) => value.trim().length > 0),
    );
    const intent = await firstValueFrom(
      this.http.post<{ id: string; uploadUrl: string }>(
        `${this.apiBaseUrl}/assets/upload-intents`,
        metadata,
        { headers },
      ),
    );
    const uploaded = await firstValueFrom(
      this.http.post<{ id: string; url: string }>(
        `${this.apiBaseUrl.replace(/\/+$/, '')}/assets/${encodeURIComponent(intent.id)}/content`,
        file,
        {
          headers: headers.set('Content-Type', file.type || 'application/octet-stream'),
        },
      ),
    );
    const publicAsset = new URL(uploaded.url, apiOrigin);
    return { ...uploaded, url: `${publicAsset.pathname}${publicAsset.search}` };
  }

  async documentImageRights(
    assetId: string,
    rights: Record<string, string>,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${this.apiBaseUrl}/assets/${encodeURIComponent(assetId)}/rights`,
        rights,
        { headers: this.authorizationHeaders() },
      ),
    );
  }

  async listUsers(): Promise<EditorialUser[]> {
    return firstValueFrom(
      this.http.get<EditorialUser[]>(`${this.apiBaseUrl}/editorial/users`, {
        headers: this.authorizationHeaders(),
      }),
    );
  }

  async saveUser(subject: string, user: Omit<EditorialUser, 'subject'>): Promise<EditorialUser> {
    return firstValueFrom(
      this.http.put<EditorialUser>(
        `${this.apiBaseUrl}/editorial/users/${encodeURIComponent(subject)}`,
        {
          email: user.email,
          displayName: user.display_name,
          role: user.role,
          active: user.active,
        },
        { headers: this.authorizationHeaders() },
      ),
    );
  }

  private authorizationHeaders(): HttpHeaders {
    const token = this.auth.accessToken();
    if (!token) throw new Error('Sessione editoriale assente o scaduta. Accedi di nuovo.');
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }
}
