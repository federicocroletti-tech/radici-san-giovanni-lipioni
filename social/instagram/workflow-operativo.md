# Workflow operativo Instagram ↔ Radici

## Esito dell'analisi

- I contenuti canonici sono i record JSON in `src/assets/data/places.json`,
  `stories.json` e `itineraries.json`; i modelli corrispondenti sono in
  `src/app/core/models/`. Non copiare le descrizioni in un secondo archivio: il
  pacchetto social deve conservare gli ID sorgente, i campi editoriali aggiuntivi
  (caption, campagna, CTA) e l'hash dei dati letti.
- `social/instagram/primo-carosello/source/generate-carousel.ps1` riusa il
  formato 1080×1350 e un'identità visiva coerente, ma contiene testi e URL statici
  e non legge le schede dell'app. Il nuovo prototipo usa la stessa idea di
  template isolato e non modifica il generatore né i master originali.
- `src/styles.scss` è la fonte della palette e del font web: terra `#8a5a32`,
  verde `#2f6f4e`, crema `#faf7f0`, superficie `#ffffff`, testo `#1f2933`,
  accento `#c47c2c`, Aptos/Segoe UI.
- `src/assets/data/image-assets.json` è il registro dei diritti. La fotografia
  Wikimedia assegnata al Centro storico ha attribuzione e licenza documentate;
  segnaposto, logo del progetto e altre fotografie non hanno tutti i diritti
  documentati. Il generatore usa solo immagini con `rights-documented` e non
  incorpora il logo finché la sua provenienza non è documentata.
- La pubblicazione del sito e i canonical URL in `src/index.html` e
  `src/app/core/services/seo.service.ts` indicano
  `https://radici-san-giovanni-lipioni.onrender.com`. `PUBLISHING_DATA.md`
  contiene anche un vecchio URL diverso: questo workflow usa il canonical
  dell'app e richiede un controllo del redirect prima di ogni campagna.
- Il prompt social lascia `[@HANDLE]` e `[URL PORTALE]` da confermare. Non è
  possibile identificare o verificare in modo univoco il profilo Instagram
  live finché il titolare non conferma l'handle. Non associare il prototipo a
  un profilo trovato per somiglianza del nome.
- Tutti i record dei luoghi selezionabili nel prototipo hanno contenuti da
  verificare; i racconti sono demo/mock e gli itinerari non sono verificati sul
  posto. Pertanto il prototipo è solo materiale di revisione, non contenuto
  pronto per la pubblicazione.

## 1. Catalogo dei formati condivisi

| Formato | Fonte app | Uso Instagram | Dimensione di lavoro | Gate specifico |
|---|---|---|---|---|
| Scheda luogo | `Place` + `places.json` + scheda Markdown | Carosello 3–5 slide, singola immagine o Reel narrato | Feed 1080×1350 (4:5); Reel/Story 1080×1920 | Testo verificato, coordinate e punto d'interesse corretti; diritti dell'immagine |
| Racconto | `Story` + `stories.json` | Carosello breve, Reel o Story con sticker link | 1080×1350 o 1080×1920 | Non usare `isMock`; consenso documentato con ambito che copra social, immagini e riuso |
| Itinerario | `Itinerary` + tappe `placeIds` | Carosello mappa/tappe o Reel | Feed 1080×1350; Reel 1080×1920 | `field-verified`, tappe valide, accessibilità, durata e condizioni verificate |
| Novità app | Release note/feature effettivamente disponibile | Story o Reel breve con demo | 1080×1920 | Funzione pubblicata e testata; schermate senza dati personali |
| Campagna stagionale | Combinazione di schede approvate | Serie coordinata di formati precedenti | Specifica per formato | Nessuna stagione autorizza a inventare eventi, aperture, orari o condizioni meteo |

Il generatore del prototipo produce caroselli feed (PNG 1080×1350). Reel e
Stories verticali sono formati del catalogo, non sono generati né pubblicati
dallo script.

## 2. Modello dati

I dati dell'app rimangono la fonte canonica; il record social è un overlay
editoriale versionato. Esempio del contratto da usare per una futura pipeline:

```json
{
  "id": "instagram-centro-storico-campagna-2026",
  "campaignId": "stagioni-del-borgo-2026",
  "platform": "instagram",
  "format": "carousel",
  "source": {
    "type": "place",
    "id": "centro-storico",
    "dataFile": "src/assets/data/places.json",
    "sha256": "<hash dei dati sorgente>"
  },
  "locale": "it",
  "caption": "<testo approvato, non duplicare la scheda>",
  "cta": { "label": "Apri la scheda", "url": "<URL con UTM>" },
  "slides": [
    {
      "order": 1,
      "title": "<derivato dalla scheda>",
      "body": "<derivato dalla scheda>",
      "image": {
        "sourcePath": "assets/images/...",
        "assetSha256": "<hash>",
        "rightsStatus": "rights-documented",
        "attribution": "<attribuzione completa>"
      },
      "alt": "<testo alternativo>"
    }
  ],
  "approval": {
    "status": "draft",
    "required": true,
    "reviewers": [],
    "approvedSourceSha256": null,
    "approvedAt": null
  },
  "publication": { "enabled": false, "permalink": null }
}
```

Non registrare password, token o copie non necessarie dei dati personali. I
metadati del contenuto sono esportabili come JSON; la caption e l'URL sono
modificabili dall'editor solo dopo aver verificato il testo derivato. Ogni
modifica ai dati, all'immagine o alla caption invalida l'approvazione e richiede
un nuovo hash/review.

## 3. Approvazione prima della pubblicazione

1. **Bozza automatica:** genera il pacchetto dagli ID app, fissando hash dei
   JSON, hash degli asset, caption e destinazione. Tutti gli export sono marcati
   `BOZZA · NON PUBBLICARE`; `publication.enabled` resta `false`.
2. **Gate automatici:** esegui `npm run validate:places`,
   `npm run validate:publication-ready` e `npm run test:instagram-prototype`.
   Blocca il contenuto se fonte, stato editoriale, coordinate, diritti,
   attribuzione, consenso o verifica itinerario non soddisfano i gate.
3. **Revisione editoriale umana:** confronta ogni frase con fonti registrate;
   elimina le affermazioni non documentate; verifica nomi, luoghi, CTA e
   trasparenza sul carattere dimostrativo. Per le storie, controlla il modulo di
   consenso e lo specifico uso Instagram.
4. **Revisione visuale/diritti:** controlla crop, formato, safe area, contrasto,
   alt text, attribuzioni e licenze. Nessuna immagine viene ritoccata in place:
   il render è un derivato nuovo e riproducibile.
5. **Approvazione:** un responsabile editoriale autorizzato conferma il
   pacchetto finale e il reviewer dei diritti conferma asset e liberatorie.
   Registrare persone, timestamp, hash approvato e versione della campagna in
   un registro editoriale ad accesso limitato.
6. **Pubblicazione manuale:** un operatore apre Instagram e carica solo gli
   export approvati. Nessuna API, schedulazione o automazione può saltare il
   passaggio. Annotare permalink, data e responsabile.
7. **Post-pubblicazione:** controlla rendering, link, attribuzione e commenti;
   registra correzioni o rimozione. Ogni aggiornamento della scheda riapre la
   review, senza sovrascrivere l'archivio della versione già pubblicata.

## 4. Generazione automatica dei caroselli

Eseguire `npm run social:instagram:prototype` genera il pacchetto in
`social/instagram/prototype/generated/` leggendo direttamente i tre JSON e il
registro immagini. `source.json` contiene solo gli ID del campione e la
campagna, non i testi delle schede. L'output contiene:

- PNG separati e caption/destinazione per 3 luoghi, 1 racconto e 1 itinerario;
- manifest con riferimenti sorgente, hash, crediti e motivi di blocco;
- watermark visibile su tutte le slide e `publication.enabled: false`.

L'output può essere rigenerato in qualsiasi momento; non modificare gli asset
originali o copiare i render generati nei dati dell'app. Per una fotografia non
`rights-documented` viene usato un pannello tipografico, non l'immagine. Per la
fotografia Wikimedia usata nel campione, mantenere autore, licenza, fonte e nota
del ritaglio nel pacchetto e nella caption; l'adattamento deve conservare i
termini della licenza dichiarata. Il logo non compare finché il suo record
diritti non è completo.

## 5. Logo, palette e CTA

- Leggere i colori e i font dalle custom properties di `src/styles.scss`; non
  ridefinire una palette parallela. Il prototipo usa i colori web esatti.
- Usare solo il master logo approvato e documentato nel registro dei diritti.
  Le icone PWA/derivati non sono sorgenti alternative. Per ora il prototipo
  usa il nome testuale, senza alterare/copiare il logo.
- CTA coerenti: **Apri la scheda**, **Esplora la mappa**, **Scopri il percorso**.
  Nel feed scrivere “link in bio”; nello Story usare uno sticker link aggiunto
  dall'operatore. Non promettere percorsi accessibili, orari o aperture non
  verificati.
- Feed: 1080×1350, safe area laterale 80 px e verticale 100 px. Story/Reel:
  1080×1920, safe area laterale 120 px, superiore 250 px e inferiore 340 px.

## 6. Link e attribuzione

Host canonico attuale: `https://radici-san-giovanni-lipioni.onrender.com`.
Configurare ogni link a partire da route app realmente esistenti:

| Destinazione | Path | Chiave di dettaglio |
|---|---|---|
| Luogo | `/esplora` | `place=<placeId>` (deep-link già supportato) |
| Racconti | `/racconti` | L'app non supporta ancora il deep-link a un singolo racconto |
| Itinerari | `/itinerari` | L'app non supporta ancora il deep-link a un singolo itinerario |

Query string richiesta:

```text
utm_source=instagram
utm_medium=social
utm_campaign=<slug-campagna>
utm_content=<id-contenuto>
```

Mantenere gli UTM quando si aggiunge `place=<id>`. Non mettere coordinate o
dati personali nei parametri. Il link per racconti/itinerari porta alla pagina
collettiva, mentre `utm_content` identifica il contenuto promosso; non
presentarlo come deep-link finché la route non lo supporta. Prima del via,
verificare HTTP, canonical/redirect, pagina, lingua e destinazione sulla build
pubblicata. L'URL in bio è una scelta dell'operatore e va approvato
separatamente.

## 7. Pianificazione stagionale e turistica

Usare una coda editoriale rolling a 6–8 settimane, non una promessa di frequenza
fissa. Proporre 1 contenuto feed e 1 richiamo Story per settimana solo se esiste
un elemento approvato; altrimenti saltare la pubblicazione.

| Finestra | Angolo editoriale possibile | Dipendenze/verifiche |
|---|---|---|
| Inizio primavera | Itinerari lenti, dettagli del paesaggio | Sopralluogo, percorribilità, meteo non promesso, accessibilità |
| Fine primavera/inizio estate | Centro e punti di orientamento | Schede e immagini specifiche autorizzate; niente orari non verificati |
| Estate | Mappa, visita breve, contenuti da consultare prima della partenza | Avvisi pratici aggiornati; non suggerire ombra/acqua/aperture senza riscontro |
| Autunno | Architetture, materiali, lettura del borgo | Fonti puntuali e fotografie con diritti documentati |
| Inverno | Racconti, fonti e memoria | Solo testimonianze non mock con consenso specifico |
| Tutto l'anno | Funzioni dell'app e aggiornamenti | Funzione effettivamente rilasciata e link testato |

Inserire feste, ricorrenze, aperture e attività turistiche in calendario solo
dopo verifica da una fonte ufficiale aggiornata; non dedurre date da stagioni o
abitudini.

## 8. Metriche

| Livello | Misura | Fonte/stato attuale |
|---|---|---|
| Instagram | Reach, impression, visite profilo, salvataggi, condivisioni e tap sul link | Insights nativi dell'account professionale; esportazione periodica manuale |
| Link | Visite per `utm_source/medium/campaign/content`, click verso dettaglio | Un report web analytics consentito; gli UTM da soli non misurano il click |
| Luoghi | Aperture scheda per ID, provenienza IG, esiti ricerca e selezione risultato | Evento app da aggiungere; `AnalyticsService` ora conserva solo l'ultimo path dopo consenso |
| Preferiti | Conteggio aggregato di aggiunta/rimozione e tasso visita→preferito | Oggi i preferiti vivono solo in `localStorage`; non sono disponibili come metrica server |
| Offline | Download riusciti/falliti, rimozioni e dimensione aggregata | Oggi i pacchetti sono locali per dispositivo; servono eventi aggregati con consenso |

Definire denominatori e periodo (es. click UTM per visita landing, aperture luogo
per sessione IG, download riusciti per visita itinerario). Raccogliere solo
eventi minimizzati e aggregati, senza testo libero, ID account, posizione
precisa o identificatori persistenti; rispettare consenso cookie e informativa.
Non dichiarare metriche che l'app attualmente non invia.

## 9. Meta API, account e segreti

- Il titolare conferma l'account, lo converte/usa come account professionale
  (Creator/Business), collega la Pagina Facebook richiesta dal flusso Meta e
  verifica che proprietà e recupero account siano sotto controllo del progetto.
- Prima dell'integrazione creare Meta App di sviluppo, verificare account/asset,
  endpoint e policy correnti nella documentazione Meta; richiedere soltanto gli
  scope necessari (ad es. `instagram_basic`, `instagram_content_publish` e,
  separatamente, `instagram_manage_insights` se serve analytics). Le
  autorizzazioni e l'idoneità dipendono dal prodotto Meta e dalla review
  dell'app: non assumere che uno scope sia già concesso.
- Non usare scraping, password dell'account, cookie di sessione o token nel
  browser/repository. Token long-lived e app secret devono rimanere in secret
  manager lato server, con accesso minimo, scadenza, rotazione, audit e procedura
  di revoca. Non registrarli nei log.
- Separare app test e produzione; provare permessi, rate limit, errori, refresh
  token e revoca senza account personale. Proteggere gli endpoint con auth,
  validazione, rate limiting e audit.
- Un eventuale publisher API sarà disabilitato fino a pipeline editoriale
  verificata, test end-to-end, approvazione del titolare e controllo umano
  prima della chiamata finale. Questo repository non implementa né invoca
  Meta API e non pubblica automaticamente.

## Prototipo e stato di approvazione

Campione: `centro-storico`, `piazza-largo-popolo`, `fontana-vecchia`,
`fontana-vecchia-memoria` e `cuore-del-borgo`. Story e itinerario restano
dimostrativi/non verificati come nei dati sorgente. Tutti gli export sono
marcati come bozze; prima di una pubblicazione reale vanno completati i blocker
nel manifest, confermato l'handle e registrata l'approvazione umana.
