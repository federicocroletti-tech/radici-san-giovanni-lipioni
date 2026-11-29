# MVP: suggerimenti dei visitatori

## Tracciabilità

| ID         | Requisito                                                                   | Realizzazione                                                                  | Criterio di accettazione                                                                     |
| ---------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| MVP-SUG-01 | Consentire al visitatore di preparare un solo suggerimento senza un account | Pagina `/suggerimenti` con testo libero                                        | Il visitatore può scrivere e modificare una bozza senza autenticarsi                         |
| MVP-SUG-02 | Validare i dati senza raccogliere informazioni superflue                    | Testo obbligatorio, 20–500 caratteri; invito a non inserire dati personali     | Campo accessibile con errore localizzato e nessun dato di contatto richiesto                 |
| MVP-SUG-03 | Non dichiarare un invio che non è avvenuto                                  | Salvataggio locale seguito da passaggio manuale al modulo ufficiale            | UI e documentazione dichiarano che Radici non riceve né inoltra il testo                     |
| MVP-SUG-04 | Salvaguardare privacy e funzionamento offline                               | `sessionStorage` limitato alla scheda corrente, copia manuale e stato rete     | Una bozza resta leggibile offline nella stessa scheda; nessuna richiesta di invio al backend |
| MVP-SUG-05 | Supportare IT, EN e FR                                                      | Stringhe della pagina in `src/assets/i18n/{it,en,fr}.json`                     | Titolo, validazione, stati e istruzioni disponibili nelle tre lingue                         |
| MVP-SUG-06 | Rendere trasparenti gli errori e consentire il recupero                     | Stati caricamento, salvataggio, successo, errore; retry, copia ed eliminazione | Errore di storage o clipboard esplicito; il testo rimane nel campo dopo il fallimento        |
| MVP-SUG-07 | Testare il flusso                                                           | Unit test del validatore/storage e test Playwright del flusso                  | Test di validazione, persistenza offline, recovery, localizzazione                           |

## Analisi architetturale e scelta

Il frontend è un'app Angular standalone con route lazy, interfaccia localizzata da JSON, dati informativi statici e service worker Angular. Il progetto privilegia consultazione e cache offline: le tile della mappa restano online. È presente un backend editoriale, ma le route di scrittura sono protette da autenticazione e ruoli redazionali; non esiste un endpoint pubblico per i contributi dei visitatori. Il modello dei luoghi e degli itinerari distingue esplicitamente dati verificati da contenuti da verificare.

| Candidato                       | Valore utente       | Evidenza/dipendenze                                                                                                                                  | Stima e motivo della priorità                                                                            |
| ------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Eventi locali                   | Alto, se aggiornati | Non è stato trovato un feed di eventi locale verificato o un flusso editoriale pubblico                                                              | Escluso ora: rischio di mostrare informazioni obsolete; richiede responsabile editoriale e aggiornamenti |
| Segnalazione/suggerimento       | Alto e trasversale  | Il modulo ufficiale del Comune, verificato il 29 novembre 2026, comprende la categoria “Idee e proposte”; il sito Radici non ha un endpoint pubblico | **Scelto**: MVP piccolo, flusso utile e fallback ufficiale; nessuna API, account o pagamento             |
| Prenotazioni/contatti           | Medio-alto          | È verificato il link comunale per prenotare appuntamenti, non una disponibilità per visite turistiche o strutture                                    | Rimandato: non inventare disponibilità; eventuali prenotazioni richiedono un operatore                   |
| Collaborazione con associazioni | Alto per comunità   | Non è presente un elenco contatti associativi verificato né un processo di consenso/pubblicazione                                                    | Rimandato: servono partner, autorizzazioni e flusso editoriale                                           |
| Itinerari personalizzati        | Medio-alto          | Itinerari presenti ma marcati `unverified`; coordinate e accessibilità da verificare sul posto                                                       | Rimandato: una personalizzazione potrebbe suggerire percorsi non controllati                             |
| QR code ai luoghi               | Medio               | Schede e identificativi esistono; coordinate e contenuti locali non sono tutti verificati                                                            | Rimandato: i QR non risolvono l'accuratezza delle schede e richiedono produzione/installazione           |
| Pagine stagionali               | Medio               | Nessun calendario o contenuto stagionale verificato già modellato                                                                                    | Rimandato: manutenzione editoriale senza beneficio dimostrabile oggi                                     |
| Widget/link social              | Medio               | Un link già esistente può essere statico; widget incorporati contattano terze parti                                                                  | Non prioritario: minore utilità del flusso scelto e maggior impatto privacy se incorporato               |

La fonte pubblica verificata per il passaggio manuale è [il modulo ufficiale comunale “Invia una segnalazione”](https://www.comune.sangiovannilipioni.ch.it/it/new-issue), che elenca “Idee e proposte”. Il sito comunale indica inoltre il numero `+39 0873 952231`. Il progetto non ripubblica né precompila dati personali nel sito esterno.

## MVP a singolo flusso

1. Aprire “Suggerimenti” dalla navigazione, dal footer o dalla home.
2. Scrivere una proposta di 20–500 caratteri; non sono richiesti nome, email, telefono o posizione.
3. Salvare la bozza nella sessione della scheda e, facoltativamente, copiarla.
4. Aprire volontariamente il modulo ufficiale in una nuova scheda e incollare il testo.
5. Se non c'è rete, mantenere la bozza nella scheda e riprendere il passaggio quando la connessione torna disponibile.

Il feedback “salvato” significa esclusivamente salvataggio locale, non invio. Radici non fa proxy, non apre il sito esterno automaticamente e non simula una risposta positiva del Comune.

## Dipendenze e valutazione d'impatto

- **Backend/autorizzazioni/pagamenti:** non necessari. Non si aggiunge una route pubblica; l'API esistente resta riservata alla redazione. Nessun pagamento.
- **Servizi esterni:** un link user-initiated al modulo comunale e un link telefonico. Nessun SDK/widget remoto o nuova chiamata di rete da Radici. Il modulo comunale richiede i dati personali indicati dalla propria interfaccia e presenta la propria informativa.
- **Privacy/dati:** solo il messaggio, massimo 500 caratteri, in `sessionStorage` della scheda; niente identificativi, allegati, analytics o telemetria aggiuntiva. La cancellazione è disponibile. Si avvisa di non inserire dati personali/sensibili. La bozza può comunque essere letta da script della stessa origine e non è cifrata: non inserire contenuti riservati.
- **Accessibilità:** label esplicita, aiuto collegato al campo, `aria-invalid`, annunci di stato/errore, focus visibile, controlli tastiera e rispetto degli stili tipografici esistenti.
- **Offline/PWA:** stato rete esplicito e bozza nello stesso tab. Il service worker già precarica shell e dati locali; la route SPA non aggiunge una nuova dipendenza di rete. Il modulo esterno non è disponibile offline e resta un'azione esplicita.
- **Manutenzione:** nessun database, servizio, costo di hosting o dipendenza npm nuovo. Verificare periodicamente il link, la categoria del modulo e il numero telefonico; se il canale cambia, aggiornare link, localizzazioni e test.

## Criteri di successo misurabili

- 100% delle lingue IT/EN/FR mostra titolo, stato, validazione, privacy e handoff localizzati.
- 0 caratteri vuoti o inferiori a 20 e 0 testi oltre 500 caratteri vengono salvati.
- 100% degli errori di storage/clipboard è annunciato senza cancellare il testo digitato.
- Una bozza valida resta visibile nella scheda se la connessione cade e si ripristina dopo un reload della stessa scheda; viene eliminata su richiesta o alla fine della sessione della scheda. La cache offline della shell è già verificata dal test esistente di Esplora.
- 0 invii di suggerimenti al backend Radici e 0 integrazioni di tracciamento di terze parti aggiunte dal flusso.
- Il test Playwright verifica passaggio al modulo ufficiale, validazione, offline, errore di storage e tre lingue.

Questi sono target di accettazione del MVP, non metriche d'uso raccolte: il progetto non aggiunge analytics per misurare i suggerimenti.

## Piano attività e stato

| Fase               | Attività                                                                                                 | Stato                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1. Analisi         | Rivedere struttura Angular, i18n, modelli, backend, PWA e candidati                                      | Completata                                                                    |
| 2. Verifica        | Verificare fonte comunale e presenza della categoria “Idee e proposte”; non assumere un backend pubblico | Completata                                                                    |
| 3. Progettazione   | Definire MVP, confini privacy/offline, dipendenze e criteri sopra                                        | Completata                                                                    |
| 4. Implementazione | Aggiungere route, UI IT/EN/FR, bozza per scheda, validazione e passaggio esplicito                       | Implementata                                                                  |
| 5. Verifica        | Eseguire unit test, lint, build e test Playwright mirati                                                 | Completata                                                                    |
| 6. Documentazione  | Aggiornare guida utente/editoriale e informativa applicativa                                             | Completata; testo privacy da revisionare legalmente prima della pubblicazione |

### Esiti di verifica

- `npm test`: 16 file, 50 test superati.
- Unit test mirati del servizio bozza: 4 test superati.
- `npm run lint`: superato.
- `npm run build`: superata; bundle iniziale 417,32 kB, entro il budget di avviso 425 kB.
- `npx playwright test e2e/suggestions.spec.ts`: 3 test superati (bozza/offline, errori/validazione e IT/EN/FR).
- Test Playwright esistente della shell e dei contenuti offline di Esplora: superato.
- Parsing JSON di `it.json`, `en.json`, `fr.json`: superato.

Non è stata eseguita la suite completa `quality:ci`; la verifica si è limitata ai controlli direttamente pertinenti e alla regressione offline della shell già coperta dal progetto.

## Guida utente ed editoriale

La bozza è uno strumento temporaneo per preparare il testo, non una casella di posta. L'utente deve copiare il testo nel modulo ufficiale e completare lì i campi e le dichiarazioni richieste. Se il salvataggio locale fallisce, mantenere il testo nel campo e copiarlo manualmente prima di chiudere la scheda.

Gli editor non devono presentare il testo come ricevuto, approvato o pubblicato da Radici. Le proposte effettivamente inoltrate al Comune seguono la sua informativa e i suoi tempi. Non aggiungere in seguito storage persistente lato server, notifiche o raccolta di contatti senza una nuova valutazione privacy, autorizzazioni, informativa e fallback offline.
