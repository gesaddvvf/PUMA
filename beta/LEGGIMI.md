# P.U.M.A. BETA — Moduli senza Google Forms

Pagina: https://gesaddvvf.github.io/PUMA/beta/  ·  prova senza collegamento: https://gesaddvvf.github.io/PUMA/beta/?demo=1

## Come funziona
- La pagina legge la struttura del **Modulo Google vero** (domande, opzioni, sezioni, salti) tramite `apps-script/BetaModuli.gs`.
- All'invio la risposta viene inviata **al Modulo Google** (FormApp): la riga in `Piano_Di_Sicurezza` e il trigger `alInvioModulo` (PDF + mail) sono quelli di sempre.
- **Pianifica** salva il piano nella scheda `BETA_Pianificazioni` (creata da sola) senza inviare nulla. **Concludi** lo riapre direttamente su matrice di rischio e meteo.
- Campi nuovi (solo beta): **Punto di ritrovo Ambulanza** e **Punto di ritrovo Elicottero**, salvati in `BETA_Pianificazioni` (colonna Extra) e presenti nel PDF del sito.
- **Accesso**: al primo avvio si sceglie Comando di appartenenza e nominativo (da `Elenco_Filtrato`, senza CF/e-mail/cellulari). Precompila appartenenza, nominativo e Comando organizzatore; filtra le pianificazioni del proprio Comando; apre Report Individuale (`?nome=`) e Collettivo (`?ente=`).
- **PDF dal sito** con lo schema della Scheda_Unica_Addestramento: pianificazione con mappa (Funzionario di Guardia + Sala Operativa), organizzazione area e meteo a fasce di 3 ore, valutazione del rischio con punteggi `VDR_Matrici` e soglie, schema ICS e registro presenze dalle registrazioni (stessa regola di `COR_Personale`). Meteo Open-Meteo, Comune/indirizzo da Nominatim.
- **Collaudo**: `BETA_SOLO_TEST = true` → il Piano parte sempre come *Test*, la mail va solo all'indirizzo di test.

## Installazione (una volta, dall'account gestionaleaddestramentivvf)
1. https://script.google.com → **Nuovo progetto** (progetto autonomo, NON quello del foglio) → nome `PUMA Beta Moduli`.
2. Incolla `BetaModuli.gs`. In *Impostazioni progetto* spunta "Mostra appsscript.json" e incolla `appsscript.json`.
3. Esegui `betaProvaSchema` e autorizza: nel log devono comparire i tre moduli con il numero di domande.
4. **Esegui il deployment → Nuovo deployment → App web** · Esegui come: *Me* · Accesso: *Chiunque*.
5. Apri la pagina beta, incolla l'URL `/exec` (oppure apri `…/beta/?api=URL_EXEC`).

Fine collaudo: `BETA_SOLO_TEST = false` e **Gestisci deployment → Modifica → Nuova versione**.
