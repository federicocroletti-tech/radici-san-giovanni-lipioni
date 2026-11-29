# Chatbot RAG locale

## Pipeline e fonti

Il chatbot non invia prompt, contenuti o credenziali a un modello esterno. Carica i dati pubblici locali/API già usati dalla guida e applica un indice deterministico in memoria:

1. Legge luoghi e registro fonti.
2. Costruisce i documenti dalle sole `SourceSupport` con `approvalStatus: "approved"` e claim non vuoti.
3. Associa ogni claim al luogo, ai metadati della fonte e alla citazione.
4. Recupera i claim per nome/tag localizzati del luogo; per le domande cronologiche ammette solo claim approvati con evidenza temporale.
5. Restituisce claim attribuiti con citazioni verificabili. Non usa le descrizioni editoriali o i claim senza approvazione come fatti.

Per abilitare un claim, il flusso editoriale deve verificarne formulazione e supporto nella fonte, poi impostare `approvalStatus` a `approved`; in assenza di questo valore il claim resta fuori dall’indice. La verifica della pubblicazione non certifica automaticamente la verità storica: le risposte restano attribuite alla fonte, salvo che anche il luogo sia `isVerifiedContent`, `sourceStatus: "verified"` e `editorialStatus: "approved"` o `"published"`.

## Classi di risposta

`ChatbotResponse.evidenceStatus` separa contenuto verificato, claim attribuiti, testo dimostrativo, dato pratico non verificato, informazione assente e richiesta fuori dominio. Le classi vengono mostrate accanto alla risposta. `chatbot-knowledge.json` resta un fallback locale e ogni voce attuale è marcata `contentClass: "demo"`; non costituisce una fonte storica. Orari, trasporti, servizi e accessibilità non vengono stimati.

## Lingue e valutazione

Il recupero normalizza accenti e punteggiatura e usa nomi/tag italiani, inglesi e francesi; la lingua selezionata determina testo e avvisi. Le fonti conservano la formulazione catalogata e la lingua originale.

I test automatici in `chatbot.service.spec.ts` e `e2e/chatbot.spec.ts` controllano fonti/claim, contenuti demo, dati pratici assenti, datazioni non approvate, rifiuto fuori dominio e richieste in italiano, inglese e francese.
