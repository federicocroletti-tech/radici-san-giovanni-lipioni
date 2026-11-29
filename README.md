# Radici San Giovanni Lipioni

Guida digitale interattiva dedicata a San Giovanni Lipioni, costruita come demo Angular moderna per valorizzare borgo, radici familiari, memoria locale e turismo lento.

Il progetto usa file JSON locali e testi UI da file i18n. I marker principali sono stati riallineati a elementi pubblici OpenStreetMap; racconti, descrizioni editoriali e contenuti storici devono comunque essere verificati con fonti locali prima della pubblicazione reale.

## Stack

- Angular 22 standalone components
- TypeScript
- SCSS
- Leaflet per la mappa
- Capacitor per packaging mobile Android/iOS dalla stessa app Angular
- JSON statici in `src/assets/data`
- i18n custom con `src/assets/i18n/it.json`, `src/assets/i18n/en.json` e `src/assets/i18n/fr.json`
- localStorage per lingua e preferenze cookie
- Render Static Site ready

## Pagine

- `/` Home emozionale e informativa
- `/esplora` mappa Leaflet, marker, ricerca, filtri e dettaglio luogo
- `/itinerari` tre itinerari mock
- `/racconti` racconti dimostrativi e temi filtrabili
- `/cronologia` eventi storici, sismici, persone, emigrazione e tradizioni orali, ciascuno con fonti e stato di verifica
- `/fonti` registro delle fonti consultate
- `/suggerimenti` bozza privata di una proposta con passaggio manuale al canale ufficiale del Comune
- `/privacy-cookie` privacy/cookie demo e gestione consenso
- `/**` pagina 404

## Funzionalita

- Mappa centrata su San Giovanni Lipioni con marker da `places.json`, basati su punti nominati OpenStreetMap quando disponibili
- Lista luoghi accessibile anche senza usare la mappa
- Filtri per categoria e ricerca testuale
- URL condivisibili per ricerca, categoria, itinerario e luogo selezionato
- Vista mobile accessibile con schede mappa/lista
- Geolocalizzazione attivata solo su richiesta, senza memorizzare la posizione
- Preferiti e luoghi visitati salvati localmente sul dispositivo
- Schede luogo con note fonte OSM/ODbL e indicazione di cosa resta editoriale
- Itinerari collegati alla mappa via query param
- Racconti mock collegati ai luoghi
- Chatbot IT/EN/FR che usa schede luogo, itinerari e racconti, con suggerimenti generali e collegamenti cliccabili alla mappa
- Il chatbot distingue i contenuti disponibili dalle informazioni pratiche non verificate e dichiara quando non trova una risposta
- La conversazione puo essere riavviata e mantiene visibili i messaggi piu recenti
- Lettura audio di racconti e itinerari e audio-guida del luogo selezionato, tramite la voce disponibile sul dispositivo e con controllo esplicito dell'utente
- Lingua IT/EN/FR con selettore dropdown e preferenza salvata
- SEO base per pagina, canonical e JSON-LD minimale
- Cookie banner granulare con analytics/marketing disattivati di default
- `AnalyticsService` mock senza script terzi caricati
- Errori globali Angular/browser e Core Web Vitals CLS, INP, LCP e TTFB raccolti da `ApplicationMonitoringService`; gli eventi `radici:application-error` e `radici:web-vital` sono disponibili localmente come punto d'integrazione. Non vengono inviati dati a terze parti senza configurare un trasporto e il consenso richiesto.
- PWA con shell, dati, traduzioni e immagini gia consultate disponibili offline
- Pacchetti offline scaricabili per singolo luogo, racconto o itinerario, con aggiornamento, rimozione e indicazione di dimensione/data
- Suggerimenti visitatori: bozza temporanea in sessione, senza invio a Radici; invio manuale tramite canale comunale verificato
- Le tile OpenStreetMap restano online e non vengono memorizzate offline

## Struttura dati

```text
src/assets/data/
  categories.json
  places.json
  image-assets.json
  sources.json
  itineraries.json
  stories.json
  chatbot-knowledge.json
src/assets/i18n/
  it.json
  en.json
```

`src/assets/images` contiene illustrazioni segnaposto e fotografie; il manifesto `image-assets.json` ne registra stato, provenienza e diritti. Un'immagine puo essere distribuita solo quando i diritti sono documentati. Anche logo, favicon e icone PWA in `public` devono avere una catena dei diritti registrata.

Il marchio nell'intestazione, la favicon e le icone PWA derivano dal logo Instagram gia presente in `social/instagram/primo-carosello/source/assets/logo-radici-instagram.png`. Per rigenerare gli asset web ottimizzati senza modificare l'originale, esegui `powershell -ExecutionPolicy Bypass -File scripts/generate-brand-assets.ps1` su Windows. Le icone PWA includono un margine per il ritaglio maskable e sono disponibili anche offline.

## Fonti geografiche

I luoghi principali in `places.json` usano nomi e coordinate ricavati da OpenStreetMap tramite Overpass, con note fonte nei singoli record. I dati OSM sono disponibili sotto Open Database License (ODbL). Ogni luogo localizzato dichiara `coordinateStatus` e `coordinateSource`: le coordinate correnti sono indicate come `osm-unverified` e non risultano verificate sul posto. Solo un rilievo documentato puo impostare `field-verified`, insieme alla fonte e alla data di verifica. I luoghi senza coordinate restano disponibili nella lista, ma non ricevono marker o indicazioni stradali. Prima di pubblicare una guida ufficiale, verificare sul posto coordinate, accessibilita, apertura e contenuti descrittivi.

## Avvio locale

```bash
npm install
npm start
```

Apri `http://localhost:4200/`.

## Build

```bash
npm run build
```

Output: `dist/radici-san-giovanni-lipioni/browser`.

## Controlli di qualita

```bash
npm ci
npx playwright install chromium
npm run quality:ci
```

`quality:ci` esegue lint, validazione e test dei dati, unit test Vitest, audit delle dipendenze, build, Playwright e smoke test del server di produzione. GitHub Actions esegue lo stesso comando dopo l'installazione pulita `npm ci`. I sei percorsi Playwright essenziali (Esplora, progressi itinerario, download offline, PDF, fonti chatbot e audio-guida) sono una soglia obbligatoria: ciascuno deve avere un test marcato `@critical-flow:<id>`.

I test browser avviano un server statico sulla porta 4000; `test:production` verifica le route SSR e il rifiuto di host non autorizzati sulla porta 4188. Queste porte devono essere libere. Playwright conserva trace, screenshot e video in caso di errore e genera un report HTML/JSON; il workflow carica report e risultati come artefatti per 7 giorni quando un controllo fallisce.

La build applica budget Angular all'insieme iniziale (avviso 425 kB, errore 550 kB), a ogni chunk JavaScript (avviso 450 kB, errore 550 kB) e agli stili dei componenti. L'allowlist CommonJS in `angular.json` e limitata a Leaflet e alle dipendenze PDF note (`canvg`, `core-js`, `html2canvas`, `raf`, `rgbcolor`); nuove dipendenze CommonJS richiedono una valutazione esplicita, non un'allowlist generica. La regressione responsive verifica anche che i controlli di Esplora non si sovrappongano o escano dal pannello a 320, 390, 768, 1024, 1280 e 1440 pixel, in italiano, inglese e francese.

## Uso offline

In produzione il service worker Angular precachea shell applicativa, dati JSON e traduzioni; le immagini generali vengono scaricate su richiesta e poi riutilizzate dalla cache. Dalle schede di luoghi, racconti e itinerari e possibile scaricare un pacchetto localizzato con testo e immagini collegate: i pacchetti sono conservati in Cache Storage, aggiornabili e rimovibili. Il browser deve supportare Cache Storage e avere spazio disponibile. Le tile OpenStreetMap restano online e non vengono precacheate: la cartografia richiede rete anche quando i contenuti salvati restano consultabili.

Gli asset versionati vengono attivati in modo atomico dal service worker: una nuova versione viene scaricata quando il dispositivo torna online e applicata dopo il successivo caricamento/riapertura, evitando di mescolare file di versioni diverse. Le schede gia scaricate restano disponibili offline; per ricevere modifiche ai contenuti o all'app serve una connessione durante il controllo/aggiornamento. Il manifest `ngsw.json` e gli hash degli asset sono verificati in distribuzione; configurare la CDN con `no-transform` per evitare trasformazioni che invalidino la cache.

## Esportazione

Le schede di racconti, itinerari e luoghi consentono di scaricare un PDF localizzato con testo impaginato, informazioni di verifica e crediti disponibili. Il testo del PDF e selezionabile; l'esportazione non genera PDF/UA con tagging specifico per tecnologie assistive. L'esportazione PNG delle schede e ancora in lavorazione.

## Validazione dei dati dei luoghi

Prima di pubblicare modifiche alle schede, esegui:

```bash
npm run validate:places
npm run test:place-validation
```

I controlli verificano coordinate plausibili senza duplicati o placeholder `0,0`, origine e stato di verifica per ogni coppia di coordinate, itinerari e tappe referenziate, testi e note fonte in italiano, inglese e francese, immagini locali presenti in `image-assets.json` e schede Markdown quando dichiarate. Gli itinerari correnti sono `unverified`; lo stato `field-verified` richiede fonte e data del rilievo, distanza, durata, difficolta e note di accessibilita in italiano, inglese e francese, oltre a coordinate verificate sul posto per tutte le tappe. Il manifesto distingue segnaposto e fotografie e registra esplicitamente le provenienze o i diritti ancora da documentare.

`sources.json` e il registro delle fonti editoriali. Ogni voce deve riportare ID, titolo, citazione, creatore o ente editore, URL quando disponibile, data di consultazione e una o piu affermazioni collegate agli ID dei luoghi supportati. Una scheda puo essere marcata `verified` solo se almeno una voce del registro supporta esplicitamente quel luogo. Le schede `to-verify` e `research` restano ammesse; il registro iniziale e vuoto finche non vengono raccolti riferimenti verificabili. I controlli non certificano da soli accuratezza storica, geografica o giuridica.

## Gate di pubblicazione

Prima di distribuire il sito, esegui:

```bash
npm run validate:publication-ready
npm run test:publication-readiness
```

Il gate rifiuta luoghi privi di fonti e verifica sul posto, itinerari non rilevati, affermazioni storiche/culturali non verificate, racconti mock o testimonianze senza evidenza di consenso, immagini non inventariate o senza autore, fonte, licenza e attribuzione. Scansiona sia `src/assets/images` sia le immagini statiche in `public`. Render esegue il gate prima di creare il sito distribuibile; finche il controllo fallisce, il deploy e bloccato. `npm run build` resta disponibile per verifica tecnica locale e non costituisce approvazione alla pubblicazione.

Le categorie `verified`, `to-verify` e `research` descrivono stati distinti: non promuovere automaticamente un contenuto. Consultare la [tabella di verifica e il piano editoriale](./docs/audit-pubblicazione.md); i dati storici esistenti non vengono corretti senza verifica e approvazione umana.

## Suggerimenti dei visitatori

La pagina `/suggerimenti` consente di preparare una proposta in IT/EN/FR, conservarla nella sessione della scheda e copiarla per l'invio manuale al modulo ufficiale del Comune. Non è un modulo di invio a Radici: non vengono raccolti contatti né caricati i testi al backend. La bozza è temporanea e non cifrata; non inserire dati personali o riservati. Il modulo esterno richiede connessione e applica la propria informativa. Requisiti, valutazione, criteri di successo e note editoriali sono documentati in [docs/evolutive/visitor-suggestion-mvp.md](./docs/evolutive/visitor-suggestion-mvp.md).

## App mobile

Il progetto usa Capacitor per mantenere un'unica codebase: ogni modifica a componenti, servizi, stili o contenuti Angular viene inclusa sia nel sito sia nell'app mobile dopo build e sync.

Prima configurazione Android:

```bash
npm run mobile:add:android
```

Aggiornamento app mobile dopo modifiche al sito:

```bash
npm run mobile:build
```

Build APK debug Android:

```bash
npm run mobile:android:debug
```

La build Android richiede Android Studio o Android SDK installato. Se Gradle segnala che non trova l'SDK, impostare `ANDROID_HOME` oppure creare `android/local.properties` con `sdk.dir=...` puntato alla cartella SDK locale.

Avvio su Android da Capacitor:

```bash
npm run mobile:android
```

Per iOS e necessario usare macOS con Xcode:

```bash
npm run mobile:add:ios
npm run mobile:ios
```

## Deploy Render

Vedi `DEPLOYMENT.md`.

Configurazione consigliata (include il gate che blocca la pubblicazione finche i contenuti non sono documentati):

- Build command: `npm ci && npm run validate:places && npm run validate:publication-ready && npm run test:place-validation && npm test && npm run build`
- Publish directory: `dist/radici-san-giovanni-lipioni/browser`
- Rewrite SPA: `/* -> /index.html` tramite `public/_redirects`

## SEO e GDPR

La demo include title e meta description per pagina, canonical URL, `robots.txt`, `sitemap.xml`, cookie banner e pagina privacy/cookie. Il testo privacy e cookie e solo un modello dimostrativo e deve essere validato da un consulente legale prima della pubblicazione definitiva.

## Sviluppi futuri

- Aggiunta foto reali autorizzate
- Coordinate precise dei luoghi
- Raccolta racconti reali con consenso
- Backend per gestione contenuti
- Chatbot AI con RAG
- CMS
- Itinerari avanzati
- Audio-guide
- Collaborazione con associazioni locali

## Disclaimer

Questo progetto e una demo tecnica e culturale. Non inventa dati storici specifici e non deve essere usato come guida ufficiale senza verifica delle fonti, revisione legale e autorizzazioni sui contenuti reali.
