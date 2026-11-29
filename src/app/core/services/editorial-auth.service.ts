import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, PLATFORM_ID, signal } from '@angular/core';
import { User, UserManager, WebStorageStateStore } from 'oidc-client-ts';

export interface EditorialOidcConfiguration {
  authority: string;
  clientId: string;
  apiScope: string;
  apiAudience?: string;
}

export const EDITORIAL_OIDC_CONFIGURATION =
  new InjectionToken<EditorialOidcConfiguration | null>('EDITORIAL_OIDC_CONFIGURATION', {
    providedIn: 'root',
    factory: () => {
      const document = inject(DOCUMENT);
      const readMeta = (name: string) =>
        document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content.trim() ?? '';
      const authority = readMeta('editorial-oidc-authority');
      const clientId = readMeta('editorial-oidc-client-id');
      const apiScope = readMeta('editorial-oidc-api-scope');
      const apiAudience = readMeta('editorial-oidc-api-audience');
      return authority && clientId && apiScope
        ? { authority, clientId, apiScope, ...(apiAudience ? { apiAudience } : {}) }
        : null;
    },
  });

@Injectable({ providedIn: 'root' })
export class EditorialAuthService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly configuration = inject(EDITORIAL_OIDC_CONFIGURATION);
  private readonly manager = this.createManager();
  private initialization: Promise<void> | null = null;

  readonly user = signal<User | null>(null);
  readonly error = signal<string | null>(null);

  initialize(): Promise<void> {
    this.initialization ??= this.loadUser();
    return this.initialization;
  }

  async login(): Promise<void> {
    this.error.set(null);
    if (!this.manager) {
      throw new Error('OIDC editor login is not configured for this deployment.');
    }
    await this.manager.signinRedirect({ state: { returnUrl: '/admin' } });
  }

  async completeSignIn(): Promise<void> {
    if (!this.manager) {
      throw new Error('OIDC editor login is not configured for this deployment.');
    }
    const user = await this.manager.signinRedirectCallback();
    this.user.set(user);
    this.error.set(null);
  }

  async logout(): Promise<void> {
    if (!this.manager) return;
    await this.manager.signoutRedirect();
    this.user.set(null);
  }

  accessToken(): string | null {
    const user = this.user();
    return user && !user.expired ? user.access_token : null;
  }

  isConfigured(): boolean {
    return this.manager !== null;
  }

  private async loadUser(): Promise<void> {
    if (!this.isBrowser) return;
    if (!this.manager) {
      this.error.set('Configura authority, client ID e API scope OIDC per abilitare il CMS.');
      return;
    }
    try {
      const user = await this.manager.getUser();
      this.user.set(user && !user.expired ? user : null);
    } catch (error) {
      this.error.set(describeError(error));
      throw error;
    }
  }

  private createManager(): UserManager | null {
    const view = this.document.defaultView;
    if (!this.isBrowser || !view || !this.configuration) return null;

    return new UserManager({
      authority: this.configuration.authority,
      client_id: this.configuration.clientId,
      redirect_uri: new URL('/admin/callback', view.location.origin).toString(),
      post_logout_redirect_uri: new URL('/admin', view.location.origin).toString(),
      response_type: 'code',
      scope: `openid profile email ${this.configuration.apiScope}`,
      ...(this.configuration.apiAudience
        ? { extraQueryParams: { audience: this.configuration.apiAudience } }
        : {}),
      automaticSilentRenew: false,
      userStore: new WebStorageStateStore({ store: view.sessionStorage }),
    });
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Autenticazione non riuscita.';
}
