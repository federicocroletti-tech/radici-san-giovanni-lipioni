# Gestione editoriale

## Struttura di implementazione

1. **Compatibilita (implementata):** i servizi Angular esistenti usano un adapter di lettura API configurabile, con fallback ai JSON in caso di rete offline o API non disponibile. I JSON non sono stati riscritti.
2. **Contratto e persistenza (implementati):** REST v1 e schema relazionale PostgreSQL; importatore in dry-run predefinito e import additivo esplicito.
3. **Amministrazione (implementata):** autenticazione OIDC, API CRUD protetta, workflow editoriale, gestione immagini, audit e console Angular all'indirizzo `/admin`. La scheda editoriale è modificabile in JSON, senza intervenire sui file sorgente.
4. **Attivazione:** configurare backend, OIDC e database per ambiente; mantenere il fallback durante il rollout e rimuoverlo solo con una decisione esplicita.

Il backend è un servizio Node/Express separato con PostgreSQL. Il provider OIDC e i valori per il deployment restano configurazioni da fornire dall'ambiente: la console non abilita l'accesso finché non sono impostati.

## Inventario dei dati esistenti

I modelli canonici si trovano in `src/app/core/models/`; i dati iniziali in `src/assets/data/`. I campi elencati come obbligatori sono quelli richiesti dai tipi TypeScript, non una garanzia che ogni record JSON sia valido: le regole più forti restano nei validatori `scripts/validate-*-data.mjs`.

| Entita | Campi obbligatori esistenti | Facoltativi / nullable | Localizzati | Relazioni |
|---|---|---|---|---|
| Luogo (`Place`) | `id`, `name`, `category`, `shortDescription`, `description`, `image`, `alt`, `tags`, `relatedPlaceIds`, `isVerifiedContent` | stati e coordinate, campi di interesse, note, crediti/licenze immagine, `detailsPath` | `name`, descrizioni, interessi, note, alt e crediti | `relatedPlaceIds` collega altri luoghi; le fonti sostengono luoghi e affermazioni |
| Itinerario (`Itinerary`) | `id`, `title`, `duration`, `difficulty`, `shortDescription`, `description`, `placeIds`, `tags`, `verificationStatus` | `fieldVerification` | tutti i campi testuali e i dettagli di verifica | `placeIds` e' una sequenza ordinata di tappe |
| Racconto (`Story`) | `id`, `title`, `theme`, `excerpt`, `content`, `relatedPlaceIds`, `isMock`, `consentRequiredNotice` | `consent`, `sourceStatus`, `editorialStatus` | titolo, estratto, testo e avviso | `relatedPlaceIds`; una testimonianza reale deve avere evidenza del consenso |
| Fonte (`Source`) | `id`, `title`, `creator`, `citation`, `consultedAt`, `supports` | `publisher` e `url` sono nullable | nessun campo localizzato nel modello corrente | `supports[]` collega `placeId` e affermazioni |
| Evento (`TimelineEvent`) | `id`, `kind`, `dateLabel`, `title`, `summary`, `sourceStatus`, `sourceIds` | `placeId` nullable/opzionale | titolo e sintesi | `sourceIds` e `placeId` |

`LocalizedText` richiede le chiavi `it`, `en` e `fr`. La localizzazione dei campi fonte e' una capacita' nuova del modello editoriale proposto; il DTO pubblico legacy continua a usare le stringhe attuali. `categories.json` resta un dizionario statico di supporto in questa fase.

`sourceStatus`, `coordinateStatus`, `verificationStatus` e `editorialStatus` descrivono dimensioni diverse e non vanno accorpati. Il workflow editoriale usa `draft`, `review`, `approved`, `published`, `archived`; l'archiviazione non equivale alla cancellazione e i contenuti archiviati non sono serviti dalle API pubbliche.

## Modello relazionale implementato

Lo schema corrente è in `backend/migrations/001_editorial_schema.sql` e usa queste tabelle:

- `content_items` conserva ID, tipo, stato editoriale, versione e metadati di creazione/aggiornamento.
- `content_documents` conserva i campi specifici di tipo in JSONB, validati dall'API; `content_translations` separa i campi localizzati per lingua (`it`, `en`, `fr`).
- `content_relations` registra relazioni con FK, tipo e posizione (per esempio tappe itinerario e luoghi correlati).
- `editorial_users` associa il subject OIDC al ruolo applicativo e allo stato attivo.
- `editorial_assets` e `asset_upload_intents` tracciano immagini, metadati dei diritti, stato e scadenza dell'upload.
- `audit_log` conserva attore, azione, stati precedente/successivo, motivazione, request ID e timestamp.

Lo schema è volutamente additivo; non contiene `DROP` o cancellazioni dei JSON. Le relazioni usano `ON DELETE RESTRICT`. Coordinate e regole specifiche sono validate dall'API, non tutte espresse come vincoli SQL.

## API REST v1

Le API pubbliche restituiscono array nel formato legacy per non cambiare i servizi Angular:

| Metodo e percorso | Uso |
|---|---|
| `GET /api/v1/public/places`, `/itineraries`, `/stories`, `/sources`, `/events` | Contenuti pubblicati, compatibili con i modelli attuali |
| `GET /api/v1/editorial/{places\|itineraries\|stories\|sources\|events}` | Elenco paginato e filtrabile per stato, solo autenticati |
| `POST /api/v1/editorial/{resource}` | Crea bozza; `201` e `Location` |
| `GET /api/v1/editorial/{resource}/{id}` | Legge bozza/versione editoriale autorizzata |
| `PUT /api/v1/editorial/{resource}/{id}` | Aggiorna una bozza con `If-Match`/ETag; `428` se manca la precondizione, `412` su versione non aggiornata |
| `DELETE /api/v1/editorial/{resource}/{id}` | Archivia (solo admin), restituisce `204`, non elimina |
| `POST /api/v1/editorial/{resource}/{id}/transitions` | Richiesta transizione con `{ "to": "review|approved|published|archived", "comment": "..." }` |
| `POST /api/v1/assets/upload-intents` e `POST /api/v1/assets/{id}/content` | Intent monouso e upload immagine vincolato; validazione/normalizzazione sul server |
| `PATCH /api/v1/assets/{id}/rights` | Registra i diritti documentati (publisher/admin) |
| `GET /api/v1/editorial/me`, `/users` e `PUT /users/{subject}` | Ruolo corrente; gestione utenti riservata agli admin |
| `GET /api/v1/editorial/{resource}/{id}/history` | Registro versioni e attivita', visibile secondo ruolo |

Le richieste di scrittura non accettano identita' dell'attore come campo assegnabile dal client; lo stato editoriale è modificato solo dal workflow. Gli errori usano `application/problem+json`; l'autenticazione è Bearer OIDC; le collezioni editoriali supportano `limit`/`offset`. Le mutazioni non hanno fallback al JSON. Le pagine pubbliche mantengono la shape JSON attuale; i campi `editorialStatus` e `version` non sono esposti.

## Workflow e autorizzazioni

Transizioni ammesse: `draft -> review -> approved -> published`; il revisore puo' richiedere modifiche (`review -> draft`), l'editore puo' ritirare una bozza (`review -> draft`), e l'amministratore puo' archiviare (`draft|review|approved|published -> archived`). `archived` e' terminale salvo ripristino esplicito, autorizzato e registrato. Pubblicazione richiede i controlli di prontezza esistenti: fonti verificate, diritti immagine documentati, coordinate verificate dove richieste, itinerari verificati e consenso documentato per testimonianze reali.

Ruoli minimi: **editor** crea/modifica bozze e le invia in revisione; **reviewer** approva o restituisce con motivazione; **publisher** pubblica contenuti approvati; **admin** gestisce utenti, ruoli, archiviazioni e ripristini. L'autorizzazione e' applicata dal backend su ogni endpoint e transizione (deny-by-default); nascondere pulsanti nell'interfaccia non e' un controllo di sicurezza.

## Upload e registro modifiche

Il server crea un intent con scadenza di 10 minuti; accetta solo JPEG/PNG/WebP, verifica il formato dai byte, limita l'upload a 8 MB, ricodifica l'immagine e la conserva in storage locale privato sotto una chiave generata dal server. L'endpoint pubblico serve solo asset pronti. Il CMS supporta attribuzione, autore, fonte e licenza; per pubblicare un asset i diritti devono essere documentati. Storage object-store, antivirus e quota per utente non sono configurati: in produzione servono volume persistente, backup e controllo operativo. L'upload immagini nel CMS richiede l'API sullo stesso dominio (tipicamente reverse proxy), così il riferimento salvato resta compatibile con il validatore del contenuto.

Ogni mutazione e transizione scrive, in transazione, attore autenticato, entita', timestamp, request ID, versione precedente e successiva e motivazione; il log non e' modificabile dagli editor. Segreti e token non vanno salvati nel log. Conservazione e accesso ai log vanno definiti con il titolare del servizio.

## Importazione non distruttiva

1. Conservare backup/snapshot versionato dei JSON e degli asset; i sorgenti nel repository rimangono invariati.
2. `npm run api:import:legacy` esegue il dry-run predefinito e segnala conteggi/errori senza connessione DB.
3. `npm run api:import:legacy -- --apply` esegue import additivo e idempotente, preserva gli ID e crea record come `draft`; gli ID già presenti vengono saltati, non sovrascritti.
4. Riconciliazione conteggi/campi/relazioni, confronto API-JSON e verifica manuale; niente `DROP`, overwrite o cancellazioni. Rollback applicativo tramite disabilitazione API e ripristino del datasource JSON; rollback DB tramite backup/versione import, non cancellazione dello snapshot.
5. Attivazione progressiva per ambiente. Conservare JSON e validatori fino ad approvazione esplicita della dismissione.

## Verifiche automatizzate

- **Contratto API:** test su shape pubblica compatibile, localizzazioni, codici HTTP, ETag e filtro dei contenuti non pubblicati; non è definita una specifica OpenAPI.
- **Migrazione:** dry-run e validazione dei JSON correnti, import ripetuto idempotente su PGlite e verifica dello schema.
- **Autorizzazioni:** test HTTP per autenticazione, assegnazione ruolo, transizioni e diritti asset.
- **Fallback offline (frontend):** test rete/API indisponibile -> JSON e propagazione di `401`/`403`; il client editoriale verifica token, URL e `If-Match`.

## Configurazione e comandi

- Frontend: valorizzare in `src/index.html` (o nella variante di deployment) `editorial-api-base-url` con `/api/v1` e i meta tag `editorial-oidc-authority`, `editorial-oidc-client-id`, `editorial-oidc-api-scope`. Per provider come Auth0 che richiedono un'audience API nella richiesta di autorizzazione, valorizzare anche `editorial-oidc-api-audience`. Registrare `https://<dominio>/admin/callback` e `https://<dominio>/admin` come redirect URI del client OIDC.
- Backend: copiare `.env.example` nell'ambiente del servizio e impostare `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`; `ASSET_STORAGE_DIR` deve puntare a storage privato persistente.
- Auth0: creare un'applicazione SPA e un'API con firma RS256; impostare authority all'issuer del tenant (con slash finale), client ID, audience all'identificativo dell'API e uno scope definito nell'API. Nel backend usare lo stesso issuer e audience e il JWKS URL `${issuer}.well-known/jwks.json`. L'API assegna i ruoli editoriali tramite il subject OIDC registrato in `editorial_users`, non tramite ruoli Auth0. Non inserire segreti nell'HTML: il client SPA usa Authorization Code + PKCE.
- Eseguire `npm run api:migrate`; creare il primo account con `npm run api:bootstrap-admin` solo dopo aver impostato temporaneamente `BOOTSTRAP_ADMIN_*`; avviare con `npm run api:start`.
- `npm run api:import:legacy` è non distruttivo e in dry-run per default. Prima di `--apply` su un DB reale verificare backup, ambiente e report.
- `npm run test:api`, `npm test`, `npm run lint` e `npm run build` verificano API, frontend, lint e bundle. I test API usano PostgreSQL embedded PGlite; non equivalgono a una prova operativa su un server PostgreSQL remoto.

## Stato attivazione personale

Completato nel repository:

- [x] Configurazione runtime Auth0 nella SPA: authority, client ID, audience e scope.
- [x] Fallback SSR verso i JSON per evitare richieste API interne durante il prerender.
- [x] CORS backend per localhost e sito Render.
- [x] Blueprint Render con servizio Node, database PostgreSQL e variabili OIDC.
- [x] Test frontend: 45 superati.
- [x] Test API e migrazioni: 18 superati.
- [x] Build Angular completata con 9 route prerenderate.

Completato in Auth0:

- [x] SPA `Radici San Giovanni Lipioni - Editorial Admin` creata.
- [x] Callback/logout/web origins configurati per localhost e Render.
- [x] API `Radici Editorial API` creata con audience `radici-editorial-api`.
- [x] Permesso `editorial:access` creato con descrizione.

Ancora da completare manualmente nel provider o nel dashboard hosting:

- [ ] Associare l'applicazione SPA all'API Auth0 e assegnare il permesso `editorial:access`.
- [ ] Creare/attivare il database PostgreSQL e il servizio API tramite il Blueprint Render.
- [ ] Eseguire `npm run api:migrate` sul database reale.
- [ ] Importare i JSON con `npm run api:import:legacy -- --apply` dopo verifica del backup.
- [ ] Creare il primo account admin con `BOOTSTRAP_ADMIN_SUBJECT`, email e nome tramite il subject OIDC reale.
- [ ] Verificare il dominio reale del servizio API Render e aggiornare il meta tag se il nome differisce dal Blueprint.
- [ ] Configurare storage persistente per immagini anziche' `/tmp/radici-assets`.
- [ ] Provare login, callback, refresh token, CRUD, workflow, upload e logout in produzione.
