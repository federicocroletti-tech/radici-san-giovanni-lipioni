# Gestione editoriale

## Struttura di implementazione

1. **Compatibilita (implementata):** i servizi Angular esistenti usano un adapter di lettura API configurabile, con fallback ai JSON in caso di rete offline o API non disponibile. I JSON non sono stati riscritti.
2. **Contratto e persistenza (implementati):** REST v1 e schema relazionale PostgreSQL; importatore in dry-run predefinito e import additivo esplicito.
3. **Amministrazione (implementata):** autenticazione OIDC, API CRUD protetta, workflow editoriale, gestione immagini, audit e console Angular all'indirizzo `/admin`. La scheda editoriale è modificabile in JSON, senza intervenire sui file sorgente.
4. **Attivazione:** configurare il deployment serverless, OIDC e database; mantenere il fallback durante il rollout e rimuoverlo solo con una decisione esplicita.

Il backend è Node/Express: `backend/server.mjs` mantiene l'avvio locale, mentre `api/index.mjs` riusa la stessa app come funzione Vercel. Le rewrite Vercel inoltrano tutti i percorsi annidati `/api/*` alla funzione preservando il percorso originale. PostgreSQL e storage immagini sono provider esterni; credenziali e configurazione OIDC restano variabili d'ambiente. La console non abilita l'accesso finché questi valori non sono impostati.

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

Il server crea un intent con scadenza di 10 minuti; accetta solo JPEG/PNG/WebP, verifica il formato dai byte, limita l'upload a 8 MB e ricodifica l'immagine. In locale usa `FileAssetStorage`; su Vercel usa `VercelBlobAssetStorage` con store privato, chiavi generate lato server e lettura mediata dall'API dopo il controllo di pubblicazione. Il CMS supporta attribuzione, autore, fonte e licenza; per pubblicare un asset i diritti devono essere documentati. Restano da definire backup, quota per utente e controllo operativo. Il percorso API è sullo stesso dominio del frontend.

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
- **Esecuzione locale in questo aggiornamento:** `npm run test:api` superato (20/20) e `npm run test:publication-readiness` superato (5/5). `node scripts/validate-publication-readiness.mjs` ha invece segnalato che i dati correnti non sono pronti per la pubblicazione, come atteso; nessun contenuto è stato modificato.

## Configurazione e comandi

- Frontend: valorizzare in `src/index.html` (o nella variante di deployment) `editorial-api-base-url` con `/api/v1` e i meta tag `editorial-oidc-authority`, `editorial-oidc-client-id`, `editorial-oidc-api-scope`. Per provider come Auth0 che richiedono un'audience API nella richiesta di autorizzazione, valorizzare anche `editorial-oidc-api-audience`. Registrare `https://<dominio>/admin/callback` e `https://<dominio>/admin` come redirect URI del client OIDC.
- Vercel: `vercel.json` esegue `npm run build`, pubblica `dist/radici-san-giovanni-lipioni/browser` e instrada `/api/*` alla funzione Node `api/index.mjs`, inoltrando il percorso richiesto tramite `__vercel_path`. Il runtime target è Node 22. Collegare lo store Blob privato al progetto per fornire `BLOB_READ_WRITE_TOKEN` allo SDK `@vercel/blob`; il token resta nel dashboard e non va copiato nel repository.
- Backend Vercel: impostare come variabili segrete `DATABASE_URL` (stringa pooled Neon con TLS), `PGSSLMODE=require`, `PGPOOL_MAX=3`, `OIDC_ISSUER`, `OIDC_AUDIENCE` e `OIDC_JWKS_URL`. `ASSET_STORAGE_DIR` serve solo per `npm run api:start` in locale; Vercel usa lo store Blob privato. `EDITORIAL_CORS_ORIGINS` serve solo se il client è ospitato su un'origine diversa.
- Frontend: `src/index.html` usa `/api/v1` sullo stesso dominio. I meta tag `editorial-oidc-authority`, `editorial-oidc-client-id`, `editorial-oidc-api-scope` e `editorial-oidc-api-audience` contengono solo configurazione pubblica del client SPA. Registrare il dominio Vercel definitivo in Auth0 per callback, logout e web origins.
- Auth0: creare un'applicazione SPA e un'API con firma RS256; impostare authority all'issuer del tenant (con slash finale), client ID, audience all'identificativo dell'API e uno scope definito nell'API. Nel backend usare lo stesso issuer e audience e il JWKS URL `${issuer}.well-known/jwks.json`. L'API assegna i ruoli editoriali tramite il subject OIDC registrato in `editorial_users`, non tramite ruoli Auth0. Non inserire segreti nell'HTML: il client SPA usa Authorization Code + PKCE.
- In locale, eseguire `npm run api:migrate`; creare il primo account con `npm run api:bootstrap-admin` solo dopo aver impostato temporaneamente `BOOTSTRAP_ADMIN_*`; avviare con `npm run api:start`. Sul database Neon remoto applicare la migrazione solo dopo aver verificato progetto e backup.
- `npm run api:import:legacy` è non distruttivo e in dry-run per default. Prima di `--apply` su un DB reale verificare backup, ambiente e report.
- `npm run test:api`, `npm test`, `npm run lint` e `npm run build` verificano API, frontend, lint e bundle. I test API usano PostgreSQL embedded PGlite; non equivalgono a una prova operativa su un server PostgreSQL remoto.

## Stato attivazione personale

Completato nel repository:

- [x] Configurazione runtime Auth0 nella SPA: authority, client ID, audience e scope.
- [x] Fallback SSR verso i JSON per evitare richieste API interne durante il prerender.
- [x] API serverless Vercel che riusa le route Express, mantenendo `backend/server.mjs` per lo sviluppo locale.
- [x] Storage Vercel Blob privato con validazione/ricodifica esistente e lettura API mediata.
- [x] Configurazione Vercel per build Angular, function API, health check e fallback delle route frontend.
- [x] URL API same-origin `/api/v1`; rimosso l'endpoint Render dalla configurazione runtime.
- [x] Test frontend: 45 superati.
- [x] Test API e migrazioni: 20 superati.
- [x] Lint frontend superato.
- [x] Build Angular completata con 9 route prerenderate.

Provider personali creati:

- [x] Neon Free: progetto `radici-editorial` (`lucky-hall-98953634`), regione AWS Europe Central 1 (Francoforte). Il branch di backup `backup-before-editorial-migration-20261129` è stato creato prima delle modifiche.
- [x] Vercel Hobby: store Blob `radici-editorial-assets`, regione Francoforte, accesso **privato**. Allowance attuale visualizzata per Hobby: 1 GB, 10.000 operazioni semplici, 2.000 avanzate e 10 GB trasferimento Blob; monitorare i limiti prima del rollout.
- [x] SDK Blob fissato a `2.4.0`: mantiene l'accesso privato richiesto e `npm audit --omit=dev` non segnala vulnerabilità nel grafo runtime.
- [x] Vercel Hobby risulta già attivo nell'account personale. Nessuna risorsa Render nuova è stata creata.

Completato in Auth0 (configurazione esistente):

- [x] SPA `Radici San Giovanni Lipioni - Editorial Admin` e API `Radici Editorial API` con audience `radici-editorial-api`.
- [x] Permesso `editorial:access` creato e concesso alla SPA.
- [x] Callback `/admin/callback`, logout `/admin` e web origin del dominio Vercel aggiunti.

Stato del deployment personale (verificato il 2026-11-29):

- [x] Progetto Vercel collegato al repository; redeploy correttivo Production `FqvZTWqq4Q2cYf6KF5nvQHm43f3a` del commit `59051b5` in stato Ready.
- [x] Store Blob privato `radici-editorial-assets` collegato al progetto.
- [x] Variabili PostgreSQL e OIDC impostate in Vercel; non conservarne i valori in repository o documentazione.
- [x] Dominio Vercel configurato in Auth0 e permesso `editorial:access` assegnato alla SPA.
- [x] Corretto il routing Vercel sostituendo la route dinamica con `api/index.mjs` e rewrite esplicite dei percorsi annidati.
- [x] Verificati in produzione `/api/health/live` e `/health/live` (200) e `/api/v1/editorial/me` senza token (401 atteso); anche l'alias di produzione risponde correttamente.
- [x] Schema additivo `001_editorial_schema.sql` applicato a Neon `production`; `schema_migrations` conferma la migrazione.
- [x] Import legacy additivo verificato: 27 contenuti, 27 documenti, 69 traduzioni, 49 relazioni e 27 eventi audit; tutte le schede importate restano in `draft`.
- [x] Corretto `DATABASE_URL` in Vercel per Production e Preview usando la stringa pooled TLS generata da Neon per il branch `production`, database `neondb` e ruolo `neondb_owner`. Il valore è stato inserito solo nel campo segreto della dashboard.
- [x] Ridistribuita Production dal commit `59051b5`; anche il successivo deployment documentale `dca80c1` è risultato Ready e Current.
- [x] Verificati via HTTP dopo il redeploy `/api/health/live` (200), tutte le collezioni pubbliche (200, array vuoti) e `/api/v1/editorial/me` senza token (401). I contenuti esistenti sono draft; nessun contenuto è stato pubblicato.
- [x] Nei runtime log consultati dopo il deployment `dca80c1` non compare `ENOTFOUND base`; compare un warning informativo di `pg-connection-string` sulla futura semantica di `sslmode=require`, senza errori di connessione.
- [x] Corretto il caching delle collezioni pubbliche impostando `Cache-Control: no-store` (commit `b715495`). Il deployment Production `BN5V4Cm5XQ1k7NzK4LmtWgxogWys` da `main` è Ready e Current; sull'alias di produzione health è 200, le cinque collezioni sono 200 con array vuoti e `Cache-Control: no-store`, `/api/v1/editorial/me` anonimo è 401. Nei runtime log successivi alle richieste non compare `ENOTFOUND base`; resta il warning informativo SSL di `pg-connection-string`.
- [x] Verifica post-push in Vercel il 29 novembre 2026: il deployment Production `HnZNmh8DoqWTMw5sWcDFMVfQg5e1` per il commit `5536fa8` risulta `Ready` e `Current`; l'alias `radici-san-giovanni-lipioni.vercel.app` è associato a Production. Probe successivi sull'alias: `/api/health/live` 200; `/api/v1/public/places`, `/itineraries`, `/stories`, `/sources` ed `/events` 200, ciascuno con `[]` e `Cache-Control: no-store`; `/api/v1/editorial/me` anonimo 401. L'health e la route editoriale anonima rispondono con `Cache-Control: public, max-age=0, must-revalidate`. Nessuna configurazione Production è stata modificata.
- [x] Login e callback OIDC completati; creato il primo admin usando il subject della sessione OIDC autenticata. Il subject e i dati personali non sono riportati qui.
- [x] Collaudati CRUD e workflow su una scheda tecnica temporanea: creazione, aggiornamento versione, passaggio `draft -> review`, ripristino e archiviazione. La promozione `review -> approved` è stata rifiutata con 422 perché la scheda non soddisfa i requisiti reali di prontezza editoriale; la scheda di prova è rimasta archiviata.
- [x] Collaudato upload su Blob privato con fixture PNG generata in memoria e registrazione dei diritti; la lettura anonima dell'asset non pubblicato restituisce 404. La scheda e l'asset di test restano archiviati/privati.
- [x] Logout verificato. Il fallback ai JSON è stato verificato in produzione rendendo l'API irraggiungibile nel client: la pagina Esplora ha caricato i 15 luoghi locali.
- [x] Fallback offline in Chrome, in contesto isolato: l'emulazione di rete offline a livello browser ha fatto fallire le richieste API (eventi di errore/504) e `/esplora` ha mostrato i 15 luoghi dai JSON locali; la rete è stata poi ripristinata. Non è stato modificato il deployment Production. Anche la richiesta a `/assets/i18n/it.json` è fallita offline e alcuni testi sono rimasti non localizzati: il fallback dei dati funziona, ma non è stata dimostrata la disponibilità offline delle risorse statiche. Questo test sostituisce la precedente prova non valida basata solo su `navigator.onLine=false`.
- [x] Decisione OIDC: mantenere il rinnovo automatico disabilitato e accettare un nuovo login interattivo alla scadenza. `EditorialAuthService` usa `automaticSilentRenew: false` e lo scope `openid profile email editorial:access`, senza `offline_access` (`src/app/core/services/editorial-auth.service.ts`). Non sono stati cambiati scope o policy Auth0 né collaudati refresh token. Quando il token è scaduto, il servizio non conserva l'utente e `accessToken()` restituisce `null`; le chiamate protette richiedono quindi una nuova autenticazione.
- [x] Verifica editoriale read-only: nella console è stato letto il record `architettura-rurale-da-censire` (versione 1, stato `draft`, `sourceStatus: research`, `isVerifiedContent: false`). Il record usa l'immagine segnaposto `assets/images/borgo-stone.svg`; descrizioni e campi d'interesse sono indicati come placeholder/da verificare e non riportano una fonte specifica o coordinate. Il record non è idoneo all'approvazione ed è rimasto invariato; nessun contenuto è stato approvato o pubblicato. La lettura live ha riguardato questo record, non l'intero archivio: non è stata dimostrata l'idoneità di altre bozze. Il gate e l'audit locali segnalano inoltre 19 asset senza diritti documentati, 15 luoghi non approvati (8 coordinate `osm-unverified`, 7 schede `research` senza coordinate), 2 claim storici/culturali da verificare, 3 itinerari senza verifica sul campo e 3 racconti mock senza evidenza di consenso. Per un'eventuale scheda candidata servono fonti attribuibili per ogni affermazione, coordinate verificate, diritti/licenze/attribuzioni delle immagini e consensi specifici per testimonianze reali.
- [ ] Blocco restore Neon: il piano Free verificato in Billing costa $0/mese e include 1 GB di storage, autoscaling fino a 2 CU, 100 compute hours per progetto e 10 branch. La lista mostra 2 branch: `production` (32,87 MB, 0,16 CU-hrs) e `backup-before-editorial-migration-20261129` (storage `-`, 0,07 CU-hrs, idle `0,25 ↔ 2 CU`, ultimo utilizzo il 29 novembre alle 13:44 GMT+1). La finestra Create branch indicava 1,07 GB di spazio residuo. Ho aperto il flusso ma il selettore Parent branch, preimpostato su `production`, non ha risposto ai comandi Computer Use; non ho creato il branch né premuto Create, per non rischiare di derivare accidentalmente da Production. Nessun restore o cleanup è avvenuto e Production è rimasta intatta. Il backup e il PITR osservato dal 29 novembre alle 14:29 GMT+1 non dimostrano da soli un restore riuscito. Ripetere il flusso solo quando è possibile selezionare esplicitamente il branch backup; prima di eliminare un branch temporaneo sarà necessaria conferma immediata.
- [x] Blob ricontrollato in Vercel il 29 novembre 2026: store `radici-editorial-assets`, privato, regione FRA1; consumo 91 B, operazioni semplici 0/10k, avanzate 7/2k e trasferimento 0 B/10 GB. Nella pagina Settings consultata non era esposta una policy di retention, quindi la retention resta da verificare. La pagina Alerts proponeva l'upgrade a Pro per configurare avvisi: nessun piano a pagamento è stato attivato e nessun alert modificato. Le quote visualizzate sono la fotografia del momento, non una garanzia per contenuti futuri.
- [ ] Piano runtime standalone: la chiamata ripetuta a `typescript_validate_runtime` in modalità `standalone` (retry 0) è terminata di nuovo con timeout MCP. `.tsupgrader/runtime-validation/standalone-result.json`, registrato alle 20:32:04 UTC, resta `complete: false`, `runningStep: browser-regressions`, `cleanupCompleted: true`, senza risultati aggregati. L'output parziale mostra 15 test su 17: 6 `ok`, 9 `x` e 2 non riportati. I test falliti elencati sono audio guide, fonti del chatbot, esportazione PDF, layout Esplora ai breakpoint, filtri/deep link/preferiti mobile, lista accessibile per luoghi senza coordinate, persistenza preferiti con storage bloccato, contenuti offline e progresso itinerario dopo reload; il risultato non conserva dettagli diagnostici per questi fallimenti. Il timeout non è un pass: i 9 casi indicati sono esiti negativi e il piano complessivo resta incompleto. Audit e probe HTTP eseguiti dal piano non hanno un esito aggregato verificabile; i probe post-push eseguiti separatamente sono documentati sopra.

### Verifica aggiornata del 29 novembre 2026

| Controllo | Esito | Dettaglio |
|---|---|---|
| `npm run test:api` | PASS | Rieseguito il 29 novembre: 20/20 test backend, incluse route editoriali anonime, ruoli e workflow. |
| `npm run test:place-validation` | PASS | Rieseguito il 29 novembre: 36/36 test per coordinate, luoghi, timeline, itinerari e publication-readiness. |
| `npm run validate:places` | PASS | Rieseguito il 29 novembre: 15 luoghi, 2 record cronologici e 3 itinerari validati strutturalmente. |
| `npm run validate:publication-ready` | BLOCCO | Rieseguito il 29 novembre, exit code 1: 19 asset senza diritti documentati, 15 luoghi non approvati, 3 itinerari senza verifica sul campo, 2 claim non verificati e 3 racconti mock non pubblicabili come testimonianze reali. Il blocco è atteso e non è stato aggirato. |
| `npm test` | PASS | Rieseguito il 29 novembre: Vitest, 15 file e 45/45 test. |
| `npm run lint` | PASS | Tutti i file superano Angular lint. |
| `npm run build` | PASS | Build browser/server completata. |
| `npm run test:production` | PASS | 1/1 test del server statico/produzione. |
| Runtime validation standalone | TIMEOUT / INCOMPLETO | Vedi stato e risultati parziali sopra; non sono disponibili esiti aggregati del piano né un esito completo di `npm audit`/probe HTTP. |

Il middleware di rate limiting configura un hop proxy (`trust proxy: 1`) per interpretare correttamente gli header inoltrati da Vercel e non registrare errori di validazione Express in produzione.

Limiti e costi da tenere presenti: Neon Free è senza costo fino alle allowance del piano e va in scale-to-zero; Vercel Hobby e Blob hanno le allowance indicate sopra. Hobby è destinato a progetti personali/non commerciali; un eventuale uso commerciale o il superamento delle quote richiede di verificare le condizioni e i prezzi aggiornati. Le quote si applicano anche agli altri progetti dell'account; controllare dashboard e prezzi prima di superare i limiti. Nessuna credenziale è stata salvata nella documentazione.
