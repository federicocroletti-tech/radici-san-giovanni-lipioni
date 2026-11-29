import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home.page').then((component) => component.HomePage),
  },
  {
    path: 'esplora',
    loadComponent: () =>
      import('./pages/explore/explore.page').then((component) => component.ExplorePage),
  },
  {
    path: 'itinerari',
    loadComponent: () =>
      import('./pages/itineraries/itineraries.page').then((component) => component.ItinerariesPage),
  },
  {
    path: 'racconti',
    loadComponent: () =>
      import('./pages/stories/stories.page').then((component) => component.StoriesPage),
  },
  {
    path: 'cronologia',
    loadComponent: () =>
      import('./pages/timeline/timeline.page').then((component) => component.TimelinePage),
  },
  {
    path: 'fonti',
    loadComponent: () =>
      import('./pages/source-registry/source-registry.page').then(
        (component) => component.SourceRegistryPage,
      ),
  },
  {
    path: 'suggerimenti',
    loadComponent: () =>
      import('./pages/suggestions/suggestions.page').then((component) => component.SuggestionsPage),
  },
  {
    path: 'admin',
    loadComponent: () =>
      import('./pages/editorial-admin/editorial-admin.page').then(
        (component) => component.EditorialAdminPage,
      ),
  },
  {
    path: 'admin/callback',
    loadComponent: () =>
      import('./pages/editorial-admin/editorial-admin.page').then(
        (component) => component.EditorialLoginCallbackPage,
      ),
  },
  {
    path: 'privacy-cookie',
    loadComponent: () =>
      import('./pages/privacy-cookie/privacy-cookie.page').then(
        (component) => component.PrivacyCookiePage,
      ),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./pages/not-found/not-found.page').then((component) => component.NotFoundPage),
  },
];
