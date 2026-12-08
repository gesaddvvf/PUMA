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
5. Apri la pagina beta, incolla l'URL `/exec` (oppure apri `…/PUMA/?api=URL_EXEC`).

Fine collaudo: `BETA_SOLO_TEST = false` e **Gestisci deployment → Modifica → Nuova versione**.

## Livelli di accesso e password
Livelli: 0 Utente ordinario · 1 Pianificatore · 2 Referente di Comando · 3 Referente di Direzione · 4 Super amministratore (Pelizza Andrea, Franz Francesco: costante `BETA_SUPER_ADMIN`).
- Pianificare, inviare il Piano, aggiungere partecipanti e cambiare funzioni ICS richiedono livello ≥ 1 **con password**; la gestione accessi livello ≥ 2.
- Referente di Comando: assegna fino a Pianificatore nel proprio Comando. Referente di Direzione: fino a Referente di Comando nella propria Direzione. Super amministratore: tutto.
- Password: codice di 6 cifre via e-mail, oppure **link di invito** (72 ore, monouso) inviato in automatico quando si approva un livello o dal pulsante "Invito password". Chi non ha e-mail: password temporanea dal referente.
- Scheda `BETA_Utenti` (creata da sola): solo sale e impronta, mai la password in chiaro. `BETA_PROTEGGI = false` disattiva i controlli (solo prove).
- Dopo l'aggiornamento: rilancia l'autorizzazione (serve il permesso di inviare e-mail).

## Aggiornamento automatico dello script (senza PC)

Ogni modifica a `beta/apps-script/` pubblicata sul repository aggiorna da sola lo script "PUMA Moduli"
e ne pubblica una nuova versione sullo stesso deployment (stesso URL /exec), tramite GitHub Actions
(`.github/workflows/apps-script-beta.yml`, con `clasp`). Si può anche lanciare a mano: GitHub → Actions →
"Aggiorna Apps Script beta" → Run workflow.

Da fare UNA volta, con l'account Google proprietario dello script:
1. https://script.google.com/home/usersettings → "API Google Apps Script": **attiva**.
2. Credenziali di clasp: in un Codespace del repository (github.com/codespaces → New codespace → gesaddvvf/PUMA)
   o su un PC con Node: `npx @google/clasp@3 login --no-localhost`, apri il link, accedi e consenti;
   la pagina "localhost" che non si apre va bene: copia l'indirizzo intero e incollalo nel terminale.
   Poi `cat ~/.clasprc.json` e copia tutto il testo.
3. GitHub → repository PUMA → Settings → Secrets and variables → Actions → New repository secret:
   nome `CLASPRC_JSON`, valore = il testo copiato. (Facoltativo: variabile `BETA_DEPLOYMENT_ID` con l'ID del deployment.)
4. Se lo script chiede nuovi permessi (es. Drive per i PDF dei documenti d'impianto), il proprietario li concede
   una volta: nell'editor ▶ Esegui `betaAutorizzaDrive` e accetta.

Le credenziali si revocano da https://myaccount.google.com/permissions (voce "clasp").
