/** [beta 2026-12-17 a · release 2026.12.1]
 * P.U.M.A. BETA — Moduli web al posto dei Moduli Google
 * ---------------------------------------------------------------
 * Progetto Apps Script AUTONOMO (nuovo progetto, NON quello del foglio,
 * così non entra in conflitto con altri doGet/doPost/onOpen).
 *
 * Cosa fa:
 *  - a=schema   legge il Modulo Google collegato alla scheda del DB
 *               (domande, opzioni, sezioni e salti) e lo passa alla pagina beta;
 *  - a=bozze / salvaBozza / eliminaBozza
 *               gestisce le pianificazioni nella scheda BETA_Pianificazioni;
 *  - a=invia    scrive la risposta DIRETTAMENTE nella scheda del DB (stesse colonne del Modulo Google);
 *               le domande vengono dallo schema salvato in BETA_Schema (fotografato una volta dai Moduli).
 *               Il Piano delle Operazioni: PDF della beta archiviato e inviato ai destinatari (BETA_Destinatari).
 *
 * Distribuzione (dall'account proprietario dei moduli, gestionaleaddestramentivvf):
 *   Esegui come: Me · Chi ha accesso: Chiunque
 * Poi incolla l'URL /exec nella pagina beta (la chiede al primo avvio).
 */

// Nome del mittente mostrato in tutte le mail inviate da P.U.M.A.
const BETA_MITTENTE = 'NOREPLY - PUMA VVF - Piattaforma Unificata Monitoraggio Addestramenti VVF';
const BETA_RELEASE = '2026.12.1';   // release comune con app e manuale
const BETA_DB_ID        = '1WHGKaawomU_jMuO6FnwzYidou-fmpc0ndeE0aiEMYP4';
const BETA_FOGLIO_BOZZE = 'BETA_Pianificazioni';

// COLLAUDO: true = il Piano delle Operazioni parte SEMPRE come "Test"
// (mail solo all'indirizzo di test). A collaudo finito: false.
const BETA_SOLO_TEST    = false;

// Moduli gestiti: la chiave è quella usata dalla pagina, "foglio" è la scheda
// risposte del DB a cui è collegato il Modulo Google.
const BETA_MODULI = {
  piano:         { foglio: 'Piano_Di_Sicurezza',                  titolo: 'Piano delle Operazioni', bozze: true  },
  // il modulo scrive in Registrazione_Attivita; Registrazione_Attivita_Semplificata la riempie lo script esistente
  registrazione: { foglio: 'Registrazione_Attivita', titolo: 'Registrazione attività', bozze: false },
  profilazione:  { foglio: 'Profilazione',                        titolo: 'Profilazione individuale', bozze: false }
};

// Campi IN PIÙ della beta, non presenti nel Modulo Google: si inseriscono
// subito dopo la domanda indicata in "dopo" (regex sul titolo) e si salvano
// nella scheda BETA_Pianificazioni (colonna Extra). Compaiono nel PDF del sito.
const BETA_EXTRA = {
  piano: [
    { id: 'x_ambulanza',  dopo: /coordinate/i, tipo: 'TEXT', coord: true, titolo: 'Punto di ritrovo Ambulanza',
      aiuto: 'Coordinate del punto di ritrovo con il 118 (tocca 🗺️ per sceglierlo sulla mappa).' },
    { id: 'x_elicottero', dopo: /coordinate/i, tipo: 'TEXT', coord: true, titolo: 'Punto di ritrovo Elicottero',
      aiuto: 'Coordinate dell\'area di atterraggio / ritrovo elisoccorso (tocca 🗺️ per sceglierla sulla mappa).' }
  ]
};

const BETA_CACHE_SEC    = 21600;  // lo schema resta in cache 6 ore, il massimo consentito (?nocache=1 per rileggerlo)
const BETA_COL_BOZZE    = ['ID', 'Creata', 'Aggiornata', 'Stato', 'Modulo', 'Comando', 'Squadra',
                           'Tipologia', 'Inizio', 'Descrizione', 'Pagina', 'Risposte', 'Inviata', 'Note', 'Extra', 'PDF', 'ID piano', 'Creato da'];


// ================= INGRESSI WEB =================
function doGet(e) {
  const p = (e && e.parameter) || {};
  BETA_K_REQ = String(p.k || '');
  betaAttivaPromemoria_();
  try { betaRiparaCosaCollettivo_(); } catch (err) { Logger.log('Riparazione 2a: ' + err); }
  try { betaRiparaDataMappaOggi_(); } catch (err) { Logger.log('Riparazione data mappa: ' + err); }
  return betaRisposta_(() => {
    switch (p.a) {
      case 'schema': return betaSchema_(p.m, p.nocache === '1');
      case 'bozze':  return { bozze: betaElencoBozze_(p.stato || 'PIANIFICATO') };
      case 'bozza':  return { bozza: betaLeggiBozza_(p.id) };
      case 'persone': {   // con v = versione già sul telefono, se non è cambiato nulla non si rimanda l'elenco (accesso più veloce)
        const o = betaPersone_(), v = o.v || (o.v = betaVersioneElenco_(o));
        return p.v && p.v === v ? { uguale: true, v } : o;
      }
      case 'invito': return betaLeggiInvito_(p.t);
      case 'canali': return betaCanali_(p.comando);
      case 'impianti': return { impianti: betaImpianti_(p.comando) };
      case 'profilo': return { profilo: betaLeggiProfilo_(p.nome, p.comando), accesso: betaStatoUtente_(p.nome, p.comando) };
      case 'pianiGiorno': return { piani: betaPianiGiorno_(p.giorno, p.nome) };
      case 'statoPromemoria': return betaStatoPromemoria_();
      case 'pianiPeriodo': return { piani: betaPianiPeriodo_(p.da, p.al, p.comando) };
      case 'pdfPiano': return betaPdfPiano_(p);
      case 'datiPdf': return betaDatiPdf_(p.comando, p.squadra, String(p.giorni || '').split(',').filter(String), p.tipologia);
      case 'ping':   { if (p.scalda === '1') try { betaPersoneControlla_(); betaPersone_(); } catch (e) {}   // all'apertura della pagina: prepara l'elenco del personale in cache
        return { ok: true, soloTest: BETA_SOLO_TEST, ora: new Date().toISOString() }; }
      default:       throw new Error('Azione non valida: ' + p.a);
    }
  });
}

function doPost(e) {
  betaAttivaPromemoria_();
  try { betaRiparaCosaCollettivo_(); } catch (err) { Logger.log('Riparazione 2a: ' + err); }
  try { betaRiparaDataMappaOggi_(); } catch (err) { Logger.log('Riparazione data mappa: ' + err); }
  return betaRisposta_(() => {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    BETA_K_REQ = String(d.k || '');
    switch (d.a) {
      case 'salvaBozza':   d.chi_ = betaRichiedi_(d.token, 0); return betaSalvaBozza_(d);
      case 'eliminaBozza': return betaEliminaBozza_(d.id, betaRichiedi_(d.token, 0));
      case 'invia':        if (d.m !== 'profilazione') betaRichiedi_(d.token, 0); return betaInvia_(d);
      case 'cambiaFunzione': betaRichiedi_(d.token, 0); return betaCambiaFunzione_(d);
      case 'confermaPresenza': return betaConfermaPresenza_(d, betaRichiedi_(d.token, 0));
      case 'togliPartecipante': return betaTogliPartecipante_(d);
      case 'sedeFittizia': { const a = betaRichiedi_(d.token, BETA_SUPER); betaRegistro_(a, d.comando ? 'SEDE FITTIZIA ' + d.comando : 'SEDE REALE', '', '', d.comando ? 'reale: ' + a.comando : ''); return { ok: true }; }
      case 'avvisiIC': return betaAvvisiIC_(d);
      case 'decidiTardivo': return betaDecidiTardivo_(d);
      case 'salvaProfilo': return betaSalvaProfilo_(d);
      case 'confermaDati': return betaConfermaDati_(betaRichiedi_(d.token, 0), d.periodo);
      case 'associaStato': return betaAssociaStato_(d);
      case 'associaRichiedi': return betaAssociaRichiedi_(d);
      case 'associaConferma': return betaAssociaConferma_(d);
      case 'accedi': return betaAccedi_(d);
      case 'codice': return betaInviaCodice_(d);
      case 'impostaPassword': return betaImpostaPassword_(d);
      case 'richiediLivello': return betaRichiediLivello_(d);
      case 'utenti': return betaUtenti_(d);
      case 'decidi': return betaDecidi_(d);
      case 'passwordTemporanea': return betaPasswordTemporanea_(d);
      case 'verificaIdentita': return betaVerificaIdentita_(d);
      case 'mieiDati': return betaMieiDati_(d);
      case 'verificaLeggi': return betaVerificaLeggi_(betaRichiedi_(d.token, 0));
      case 'verificaSalva': return betaVerificaSalva_(betaRichiedi_(d.token, 0), d);
      case 'salvaImpianto': return betaSalvaImpianto_(d);
      case 'caricaDocPiano': return betaCaricaDocPiano_(d);
      case 'firmaPiano': return betaFirmaPiano_(d);
      case 'firmePiano': return betaFirmePiano_(d);
      case 'accediVVF': return betaAccediVVF_(d);
      case 'archiviaImpianto': return betaArchiviaImpianto_(d);
      case 'presaVisione': return betaPresaVisione_(d);
      case 'ruoli': return betaRuoli_(d);
      case 'organigramma': return betaOrganigramma_(d);
      case 'archivioProva': return betaArchivioProva_(d);
      case 'archivioEsegui': return betaArchivioEsegui_(d);
      case 'archivioAuto': return betaArchivioAutoImposta_(d);
      case 'schemaDaModuli': return betaSchemaDaModuli_(d);
      case 'destinatari': return betaDestinatari_(d);
      case 'mieiEventi': return betaMieiEventi_(d);
      case 'evento': return betaEvento_(d);
      case 'modificaEvento': return betaModificaEvento_(d);
      case 'cancellaEvento': return betaCancellaEvento_(d);
      case 'eventiComando': return betaEventiComando_(d);
      case 'avvisiComando': return betaAvvisiComando_(d);
      case 'daConfermare': return betaDaConfermare_(d);
      case 'confermaEventi': return betaConfermaEventi_(d);
      case 'confermaPresenti': return betaConfermaPresenti_(d);
      case 'attestatiPiani': return betaAttestatiPiani_(d);
      case 'attestatiPersone': return betaAttestatiPersone_(d);
      case 'attestatiScaricati': return betaAttestatiScaricati_(d);
      case 'mieiAttestati': return betaMieiAttestati_(d);
      case 'richiediAttestato': return betaRichiediAttestato_(d);
      case 'salvaDestinatari': return betaSalvaDestinatari_(d);
      case 'nominaRuolo': return betaNominaRuolo_(d);
      case 'nominaIstruttore': return betaNominaIstruttore_(d);
      case 'ruoloMie': return betaRicRMie_(betaRichiedi_(d.token, 0));
      case 'ruoloChiedi': return betaRuoloChiedi_(d);
      case 'ruoloAnnulla': return betaRuoloAnnulla_(d);
      case 'ruoloRichieste': return { richieste: betaRicRElenco_(betaRichiedi_(d.token, 2)) };
      case 'ruoloDecidi': return betaRuoloDecidi_(d);
      case 'leggiExtra': { const a = betaRichiedi_(d.token, 0); return betaLeggiExtra_(a.nome, a.comando, true); }
      case 'salvaExtra': { const a = betaRichiedi_(d.token, 0); return betaSalvaExtra_(a.nome, a.comando, d.extra); }
      case 'mieiRuoli': { const a = betaRichiedi_(d.token, 0); let rt = null; try { rt = betaRefTurno_(a.nome, a.comando); } catch (e) {} let istr = []; try { istr = betaIstruttoreUtente_(a); } catch (e) { Logger.log('Istruttore: ' + e); } return { istruttore: istr, ruoli: betaRuoliUtente_(a), settori: betaSettori_(), tipologie: betaTipologiePerSettore_(), refTurno: rt }; }
      case 'inviaLibretto': return betaInviaLibretto_(d);
      case 'inviaReportCollettivo': return betaInviaCollettivo_(d);
      case 'assistenza': return betaAssistenza_(d);
      case 'chiudiAssistenza': return betaChiudiAssistenza_(d);
      case 'invita': { const a = betaRichiedi_(d.token, 2); betaVerificaSuperiore_(a, d.nome, d.comando); return betaInvita_(d.nome, d.comando, a.nome); }
      case 'quiescenze': return betaQuiescenze_(d);
      case 'personaleComando': return betaPersonaleComando_(d);
      case 'personaleModifica': return betaPersonaleModifica_(d);
      case 'personaleTurno': return betaPersonaleTurno_(d);
      case 'trasfChiedi': return betaTrasfChiedi_(d);
      case 'trasfDecidi': return betaTrasfDecidi_(d);
      case 'trasfAnnulla': return betaTrasfAnnulla_(d);
      case 'trasfMio': return betaTrasfMio_(betaRichiedi_(d.token, 0));
      case 'mioComando': return betaMioComando_(d);
      case 'nonIdoneo': return betaNonIdoneo_(d);
      case 'refTurno': return betaRefTurnoImposta_(d);
      case 'refTurnoSettore': return betaRefTurnoSettore_(d);
      case 'mioTurno': return betaMioTurno_(d);
      case 'quiescenzaImposta': return betaQuiescenzaImposta_(d);
      case 'quiescenzaDecidi': return betaQuiescenzaDecidi_(d);
      case 'sessione': { let x = betaSessione_(d.token);
        try { const sede = betaSedeAttuale_(x); if (sede) { betaSpostaAccount_(x.nome, x.comando, sede, x.k); x = betaSessione_(betaFirma_(x.nome, sede, x.k)); } } catch (e) { Logger.log('Sede attuale: ' + e); }   // sessione rinnovata a ogni apertura: chi usa l'app resta dentro
        return { sessione: x ? Object.assign(x, { nomeLivello: BETA_LIVELLI[x.livello], token: betaFirma_(x.nome, x.comando, x.k) }) : null }; }
      default:             throw new Error('Azione non valida: ' + d.a);
    }
  });
}

function betaRisposta_(fn) {
  let out;
  try { out = Object.assign({ ok: true }, fn()); }
  catch (err) { out = { ok: false, errore: String(err && err.message || err) }; Logger.log('ERRORE: ' + (err && err.stack || err)); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}


// ================= MODULO GOOGLE → SCHEMA =================
function betaModulo_(m) {
  const cfg = BETA_MODULI[m];
  if (!cfg) throw new Error('Modulo sconosciuto: ' + m);
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(cfg.foglio);
  if (!sh) throw new Error('Scheda non trovata: ' + cfg.foglio);
  const url = sh.getFormUrl();
  if (!url) throw new Error('La scheda ' + cfg.foglio + ' non è collegata a un Modulo Google');
  return { cfg, form: FormApp.openByUrl(url) };
}

// Direzioni centrali del Dipartimento (organigramma vigilfuoco.it, dicembre 2026) con la sigla usata nel codice addestramento
const BETA_DIR_CENTRALI = [
  ['Direzione Centrale per l\'Emergenza, il Soccorso Tecnico e l\'Antincendio Boschivo', 'DCEMER'],
  ['Direzione Centrale per la Formazione', 'DCFORM'],
  ['Direzione Centrale per la Prevenzione e la Sicurezza Tecnica, Antincendio ed Energetica', 'DCPREV'],
];
// tolte su richiesta (se un primo allineamento le aveva già aggiunte ai Moduli, si rimuovono)
const BETA_DIR_CENTRALI_TOLTE = ['Direzione Centrale per la Difesa Civile e le Attività di Protezione Civile',
  'Direzione Centrale per l\'Innovazione Tecnologica, la Digitalizzazione e per i Beni e le Risorse Logistiche e Strumentali',
  'Direzione Centrale per le Risorse Umane', 'Direzione Centrale per le Risorse Finanziarie', 'Direzione Centrale per l\'Amministrazione Generale'];
function betaAggiungiDirezioniCentrali_(form) {
  const T = FormApp.ItemType, norma = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  form.getItems().forEach(it => {
    if (!/organizzator/i.test(it.getTitle())) return;
    const t = it.getType(); if (t !== T.LIST && t !== T.MULTIPLE_CHOICE) return;
    const x = t === T.LIST ? it.asListItem() : it.asMultipleChoiceItem(), ch = x.getChoices();
    if (ch.some(c => c.getGotoPage && c.getGotoPage())) return;           // con salti di pagina: si aggiorna a mano
    const via = BETA_DIR_CENTRALI_TOLTE.map(norma), resta = ch.filter(c => !via.includes(norma(c.getValue())));
    const vn = resta.map(c => norma(c.getValue())), nuove = BETA_DIR_CENTRALI.map(d => d[0]).filter(n => !vn.includes(norma(n)));
    if (!nuove.length && resta.length === ch.length) return;
    x.setChoices(resta.map(c => x.createChoice(c.getValue())).concat(nuove.map(n => x.createChoice(n))));
    Logger.log('Direzioni centrali aggiunte a "' + it.getTitle() + '": ' + nuove.length);
  });
}

// Allineamento UNA TANTUM: i corsi del foglio Formazione che mancano (ARB, FOR, TAST, Co.Em.) entrano nelle domande dei Moduli
// che elencano i corsi (caselle di controllo o elenchi senza salti di pagina). Aggiunge soltanto, non toglie mai nulla.
// Gira una sola volta per Modulo (proprietà BETA_CORSI_SINC3_<id>); i corsi futuri si aggiungono a mano nel Modulo.
function betaSincronizzaCorsi_(form) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID), sh = ss.getSheetByName('Formazione');
  if (!sh) return;
  const corsi = sh.getRange(2, 2, Math.max(1, sh.getLastRow() - 1), 2).getValues()
    .filter(r => r[0] && !/^(varie|formazione generale|piano di sicurezza mancante)$/i.test(String(r[1]).trim()))
    .map(r => String(r[0]).trim());
  if (!corsi.length) return;
  const norma = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase(), noti = corsi.map(norma);
  const T = FormApp.ItemType;
  form.getItems().forEach(it => {
    const t = it.getType();
    if (t !== T.CHECKBOX && t !== T.LIST && t !== T.MULTIPLE_CHOICE) return;
    const x = t === T.CHECKBOX ? it.asCheckboxItem() : t === T.LIST ? it.asListItem() : it.asMultipleChoiceItem();
    const ch = x.getChoices(), val = ch.map(c => c.getValue()), vn = val.map(norma);
    const presenti = noti.filter(n => vn.includes(n)).length;
    if (presenti < Math.ceil(noti.length * 0.6)) return;          // non è la domanda dei corsi
    // con i salti di pagina il corso nuovo va dove va la maggior parte dei corsi già presenti
    let salto = null;
    if (t !== T.CHECKBOX) {
      const conta = {};
      ch.forEach((c, i) => { if (!noti.includes(vn[i])) return; const g = c.getGotoPage(), nt = c.getPageNavigationType();
        const k = g ? 'P' + g.getId() : 'N' + String(nt || 'CONTINUE'); (conta[k] = conta[k] || { n: 0, g, nt }).n++; });
      salto = Object.values(conta).sort((a, b) => b.n - a.n)[0] || null;
    }
    const nuovi = corsi.filter((c, i) => !vn.includes(noti[i]));
    if (!nuovi.length) return;
    const lista = ch.map(c => ({ v: c.getValue(), c }));
    nuovi.forEach(c => {          // inserito dopo il corso che lo precede nel foglio Formazione
      const i = corsi.indexOf(c); let pos = lista.length;
      for (let j = i - 1; j >= 0; j--) { const k = lista.map(e => norma(e.v)).indexOf(noti[j]); if (k >= 0) { pos = k + 1; break; } }
      lista.splice(pos, 0, { v: c });
    });
    const nuova = e => {
      if (t === T.CHECKBOX) return x.createChoice(e.v);
      const sorg = e.c || null, g = sorg ? sorg.getGotoPage() : (salto && salto.g), nt = sorg ? sorg.getPageNavigationType() : (salto && salto.nt);
      return g ? x.createChoice(e.v, g) : nt ? x.createChoice(e.v, nt) : x.createChoice(e.v);
    };
    x.setChoices(lista.map(nuova));
    Logger.log('Corsi aggiunti a "' + it.getTitle() + '": ' + nuovi.join(', '));
  });
}

// ---- SCHEMA DEI MODULI: fotografato una volta dai Moduli Google e salvato nel DB (scheda BETA_Schema).
// Da lì in poi la beta NON legge più i Moduli: le domande si cambiano nella scheda (JSON) o rifotografando (Super).
const BETA_FOGLIO_SCHEMA = 'BETA_Schema';
function betaSchemaSalvato_(m) {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(BETA_FOGLIO_SCHEMA); if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(r => r[0] === m).sort((a, b) => a[1] - b[1]);
  if (!v.length) return null;
  try { return JSON.parse(v.map(r => r[2]).join('')); } catch (e) { throw new Error('Schema salvato di ' + m + ' non leggibile: ' + e.message); }
}
function betaSchemaSalva_(m, base) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_SCHEMA);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_SCHEMA); sh.getRange(1, 1, 1, 4).setValues([['Modulo', 'Parte', 'JSON', 'Salvato']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  for (let r = v.length - 1; r >= 0; r--) if (v[r][0] === m) sh.deleteRow(r + 2);
  const js = JSON.stringify(base), pezzi = []; for (let k = 0; k < js.length; k += 45000) pezzi.push(js.slice(k, k + 45000));
  const ora = new Date();
  sh.getRange(sh.getLastRow() + 1, 1, pezzi.length, 4).setValues(pezzi.map((x, k) => [m, k, x, ora]));
}
// Corsi aggiunti a «Corsi in possesso» (Profilazione e Verifica iniziale): [dopo quale corso, nome]. Sono abilitazioni della persona,
// non tipologie di addestramento: per farci registrare ore vanno aggiunti anche al foglio Formazione.
const BETA_CORSI_NUOVI = [[/^OSO\b/i, 'DOS (Direttore delle Operazioni di Spegnimento)'],
  [/^NBCR 3\b/i, 'NBCR Campionamento'], [/^NBCR Campionamento/i, 'NBCR Radiometria'], [/^NBCR Radiometria/i, 'NBCR GPL Light'], [/^NBCR GPL Light/i, 'NBCR LPG Transport Emergency'], [/^NBCR LPG Transport Emergency/i, 'NBCR Travaso Liquidi Infiammabili'], [/^NBCR Travaso Liquidi Infiammabili/i, 'NBCR GNL (Gas Naturale Liquefatto)'], [/^NBCR GNL/i, 'NBCR Nucleo Avanzato NR (Nucleare Radiologico)'], [/^NBCR Nucleo Avanzato NR/i, 'NBCR Rilevazione Biologica']];
function betaCorsiNuovi_(b) {
  b.pagine.forEach(p => p.items.forEach(it => { if (!it.scelte || !/^corsi in possesso/i.test(String(it.titolo || '').trim())) return;
    BETA_CORSI_NUOVI.forEach(x => { if (it.scelte.some(c => c.v === x[1])) return; const i = it.scelte.findIndex(c => x[0].test(String(c.v)));
      if (i >= 0) it.scelte.splice(i + 1, 0, Object.assign({}, it.scelte[i], { v: x[1] })); }); }));
}
// base dello schema: quella salvata; se manca (prima volta) si fotografa dal Modulo Google
function betaSchemaBase_(m, daModulo) {
  if (!BETA_MODULI[m]) throw new Error('Modulo sconosciuto: ' + m);
  let b = daModulo ? null : betaSchemaSalvato_(m);
  if (!b) { b = betaSchemaDaModulo_(m); betaSchemaSalva_(m, b); }
  b.pagine.forEach(p => p.items.forEach(it => { if (it.scelte) it.scelte = it.scelte.filter(c => !BETA_RE_SAF1A.test(String(c.v || '').trim())); }));   // SAF 1A tolto dalle scelte
  if (m === 'profilazione') betaCorsiNuovi_(b);
  return b;
}
function betaSchema_(m, nocache) {
  const chiave = 'schema9_' + m;
  if (!nocache) {
    const c = betaCacheLeggi_(chiave);
    if (c) return { schema: JSON.parse(c), cache: true };
  }
  const cfg = BETA_MODULI[m]; if (!cfg) throw new Error('Modulo sconosciuto: ' + m);
  const base = betaSchemaBase_(m);
  const pagine = JSON.parse(JSON.stringify(base.pagine));
  // campi in più della beta
  (BETA_EXTRA[m] || []).slice().reverse().forEach(x => {
    for (const pg of pagine) {
      const i = pg.items.findIndex(it => x.dopo.test(it.titolo));
      if (i >= 0) { pg.items.splice(i + 1, 0, { id: x.id, tipo: x.tipo, titolo: x.titolo, aiuto: x.aiuto, obbl: !!x.obbl, coord: !!x.coord, extra: true }); return; }
    }
    pagine[pagine.length - 1].items.push({ id: x.id, tipo: x.tipo, titolo: x.titolo, aiuto: x.aiuto, obbl: !!x.obbl, coord: !!x.coord, extra: true });
  });
  const schema = { modulo: m, titoloModulo: cfg.titolo, titolo: base.titolo, pagine, bozze: !!cfg.bozze,
    soloTest: m === 'piano' && BETA_SOLO_TEST, letto: base.letto, senzaModuli: true };
  betaCacheScrivi_(chiave, JSON.stringify(schema));
  return { schema, cache: false };
}
// Super amministratore: rifotografa le domande dal Modulo Google (solo se si è cambiato il Modulo)
function betaSchemaDaModuli_(d) {
  betaRichiedi_(d.token, BETA_SUPER);
  const out = {}; Object.keys(BETA_MODULI).forEach(m => { const b = betaSchemaBase_(m, true); out[m] = b.pagine.reduce((a, p) => a + p.items.length, 0); });
  return { domande: out };
}
// fotografia dal Modulo Google (domande, opzioni, sezioni e salti)
function betaSchemaDaModulo_(m) {
  const { form } = betaModulo_(m);
  const T = FormApp.ItemType;
  const nav = (tipo, pagina) => {
    const n = tipo ? String(tipo) : 'CONTINUE';
    return { nav: n, goto: pagina ? pagina.getId() : null };
  };

  const pagine = [{ id: 'p0', titolo: form.getTitle(), descr: form.getDescription(), items: [], dopo: null }];
  form.getItems().forEach(it => {
    const t = it.getType();
    if (t === T.PAGE_BREAK) {
      const pb = it.asPageBreakItem();
      // la navigazione di questa interruzione vale "dopo la pagina precedente"
      pagine[pagine.length - 1].dopo = nav(pb.getPageNavigationType(), pb.getGoToPage());
      pagine.push({ id: String(it.getId()), titolo: it.getTitle(), descr: it.getHelpText(), items: [], dopo: null });
      return;
    }
    const d = { id: String(it.getId()), tipo: String(t), titolo: it.getTitle(), aiuto: it.getHelpText() };
    try {
      switch (t) {
        case T.MULTIPLE_CHOICE: {
          const x = it.asMultipleChoiceItem();
          d.obbl = x.isRequired(); d.altro = x.hasOtherOption();
          d.scelte = x.getChoices().map(c => Object.assign({ v: c.getValue() }, nav(c.getPageNavigationType(), c.getGotoPage())));
          break;
        }
        case T.LIST: {
          const x = it.asListItem();
          d.obbl = x.isRequired();
          d.scelte = x.getChoices().map(c => Object.assign({ v: c.getValue() }, nav(c.getPageNavigationType(), c.getGotoPage())));
          break;
        }
        case T.CHECKBOX: {
          const x = it.asCheckboxItem();
          d.obbl = x.isRequired(); d.altro = x.hasOtherOption();
          d.scelte = x.getChoices().map(c => ({ v: c.getValue() }));
          break;
        }
        case T.TEXT:           d.obbl = it.asTextItem().isRequired(); break;
        case T.PARAGRAPH_TEXT: d.obbl = it.asParagraphTextItem().isRequired(); break;
        case T.DATE:           d.obbl = it.asDateItem().isRequired(); d.anno = it.asDateItem().includesYear(); break;
        case T.DATETIME:       d.obbl = it.asDateTimeItem().isRequired(); break;
        case T.TIME:           d.obbl = it.asTimeItem().isRequired(); break;
        case T.DURATION:       d.obbl = it.asDurationItem().isRequired(); break;
        case T.SCALE: {
          const x = it.asScaleItem();
          d.obbl = x.isRequired(); d.min = x.getLowerBound(); d.max = x.getUpperBound();
          d.minLbl = x.getLeftLabel(); d.maxLbl = x.getRightLabel();
          break;
        }
        case T.GRID: {
          const x = it.asGridItem();
          d.obbl = x.isRequired(); d.righe = x.getRows(); d.colonne = x.getColumns();
          break;
        }
        case T.CHECKBOX_GRID: {
          const x = it.asCheckboxGridItem();
          d.obbl = x.isRequired(); d.righe = x.getRows(); d.colonne = x.getColumns();
          break;
        }
        case T.SECTION_HEADER: case T.IMAGE: case T.VIDEO: break;
        default: d.nonGestito = true;   // es. caricamento file
      }
    } catch (err) { d.nonGestito = true; d.errore = String(err); }
    pagine[pagine.length - 1].items.push(d);
  });

  return { titolo: form.getTitle(), pagine, letto: new Date().toISOString(), modulo: form.getId() };
}

// La cache di Apps Script accetta 100 KB per voce: lo schema si divide in pezzi
function betaCacheScrivi_(k, s) {
  const c = CacheService.getScriptCache(), n = Math.ceil(s.length / 90000), o = {};
  for (let i = 0; i < n; i++) o[k + '_' + i] = s.substr(i * 90000, 90000);
  o[k + '_n'] = String(n);
  try { c.putAll(o, BETA_CACHE_SEC); } catch (e) { Logger.log('Cache non scritta: ' + e); }
}
function betaCacheLeggi_(k) {
  const c = CacheService.getScriptCache(), n = Number(c.get(k + '_n') || 0);
  if (!n) return null;
  const chiavi = []; for (let i = 0; i < n; i++) chiavi.push(k + '_' + i);
  const v = c.getAll(chiavi); let s = '';
  for (const ch of chiavi) { if (v[ch] == null) return null; s += v[ch]; }
  return s;
}


// ================= BOZZE (pianificazioni) =================
function betaFoglioBozze_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_BOZZE);
  if (!sh) {
    sh = ss.insertSheet(BETA_FOGLIO_BOZZE);
    sh.getRange(1, 1, 1, BETA_COL_BOZZE.length).setValues([BETA_COL_BOZZE]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function betaRigheBozze_() {
  const sh = betaFoglioBozze_();
  const n = sh.getLastRow();
  if (n < 2) return { sh, righe: [] };
  const nc = Math.min(BETA_COL_BOZZE.length, sh.getMaxColumns());
  const v = sh.getRange(2, 1, n - 1, nc).getValues();
  return { sh, righe: v.map((r, i) => ({ riga: i + 2, r: r.concat(Array(BETA_COL_BOZZE.length - nc).fill('')) })) };
}

function betaOggettoBozza_(r, conRisposte) {
  const o = {};
  BETA_COL_BOZZE.forEach((c, i) => o[c] = r[i] instanceof Date ? r[i].toISOString() : r[i]);
  const b = {
    id: o.ID, creata: o.Creata, aggiornata: o.Aggiornata, stato: o.Stato, modulo: o.Modulo,
    comando: o.Comando, squadra: o.Squadra, tipologia: o.Tipologia, inizio: o.Inizio,
    descrizione: o.Descrizione, pagina: o.Pagina, inviata: o.Inviata, note: o.Note, uid: o['ID piano'] || ''
  };
  try { b.extra = JSON.parse(o.Extra || '{}'); } catch (e) { b.extra = {}; }
  if (conRisposte) { try { b.risposte = JSON.parse(o.Risposte || '{}'); } catch (e) { b.risposte = {}; } }
  return b;
}

function betaElencoBozze_(stato) {
  return betaRigheBozze_().righe
    .filter(x => !stato || stato === 'TUTTE' || x.r[3] === stato)
    .map(x => betaOggettoBozza_(x.r, false));
}

function betaLeggiBozza_(id) {
  const x = betaRigheBozze_().righe.find(x => x.r[0] === id);
  if (!x) throw new Error('Pianificazione non trovata: ' + id);
  return betaOggettoBozza_(x.r, true);
}

let BETA_UID_ULTIMO = '';
function betaNuovoUidPiano_() { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r = 'PN'; for (let i = 0; i < 10; i++) r += c[Math.floor(Math.random() * c.length)]; return r; }
function betaSalvaBozza_(d) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let out;
  try { const id = betaSalvaBozzaSenzaLock_(d, d.stato || 'PIANIFICATO'); out = { id, uid: BETA_UID_ULTIMO, squadra: (d.meta || {}).squadra || '' }; }
  finally { lock.releaseLock(); }
  if ((d.fine || d.sostitutoIC) && (d.m || 'piano') === 'piano') { try { out.promemoria = betaPromemoriaSalva_(d, out.id); } catch (e) { Logger.log('Promemoria Compila: ' + e); out.avvisoPromemoria = e.message; } }
  return out;
}

// ================= PROMEMORIA «COMPILA IL PIANO» =================
// A fine Pianifica: mail a chi ha pianificato e al Responsabile Addestramento (IC) per compilare e inviare il Piano.
// Pianificato il giorno stesso dell'addestramento → mail subito. Pianificato prima → mail un'ora prima dell'inizio
// (attività programmata ogni 15 minuti: betaPromemoriaCompila, da installare una volta con betaInstallaPromemoriaCompila).
// Piani di Test: solo all'indirizzo di test (se manca, solo a chi ha pianificato), con [TEST] nell'oggetto.
const BETA_COL_PROMEMORIA = ['Codice', 'Giorno', 'Inizio', 'Destinatari', 'Test', 'Inviato', 'Aggiornato', 'Dati'];
function betaFoglioPromemoria_() { return betaFoglio_('BETA_Promemoria_Compila', BETA_COL_PROMEMORIA); }
function betaPromemoriaSalva_(d, id) {
  const tz = Session.getScriptTimeZone(), m = d.meta || {}, r = d.risposte || {}, chi = d.chi_ || {};
  const ic = Object.keys(r).filter(k => /^x_ic/.test(k)).map(k => r[k]).find(v => v && v.nome) || null;
  const items = betaItemsSchema_('piano');
  const itC = items.find(i => /^\s*compilazione\s*$/i.test(i.titolo || '')), test = BETA_SOLO_TEST || /test/i.test(String(itC ? r[itC.id] || '' : ''));
  const itT = items.find(i => /destinatario.*test/i.test(i.titolo || ''));
  const mailTest = String(itT ? r[itT.id] || '' : '').split(/[\s,;]+/).filter(x => BETA_EMAIL_RE.test(x));
  const mailChi = chi.nome ? betaEmailDaNome_(chi.nome, chi.comando) : '', mailIc = ic ? betaEmailDaNome_(ic.nome, ic.comando) : '';
  const dest = test ? (mailTest.length ? mailTest : [mailChi]) : [mailChi, mailIc];
  const unici = dest.filter((x, i, a) => x && BETA_EMAIL_RE.test(x) && a.indexOf(x) === i);
  let o = null; try { o = typeof r.x_orario === 'string' ? JSON.parse(r.x_orario) : r.x_orario; } catch (e) {}
  const g0 = o && o.giorni && o.giorni.length ? o.giorni.filter(g => !g.festivo)[0] : null;
  const giorno = g0 && g0.data ? String(g0.data).slice(0, 10) : String(m.inizio || '').slice(0, 10);
  const inizio = g0 && g0.inizio ? giorno + 'T' + String(g0.inizio).slice(0, 5) : String(m.inizio || '').slice(0, 16);
  const dati = { comando: m.comando, squadra: m.squadra, tipologia: m.tipologia, inizio, ic: ic ? ic.nome : '', chi: chi.nome || '' };
  const sh = betaFoglioPromemoria_(), n = sh.getLastRow(), v = n > 1 ? sh.getRange(2, 1, n - 1, BETA_COL_PROMEMORIA.length).getValues() : [];
  const k = v.findIndex(x => String(x[0]) === id), oggi = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  if (k >= 0) { try { const prima = JSON.parse(v[k][7] || '{}'); if (prima.chi) dati.chi = prima.chi; } catch (e) {} }   // chi ha pianificato resta quello
  if (d.sostitutoIC && k >= 0 && !test) {   // IC sostituito in Compila: chi ha pianificato resta tra i destinatari
    const pc = dati.chi ? betaEmailDaNome_(dati.chi, '') : ''; if (pc && unici.indexOf(pc) < 0 && BETA_EMAIL_RE.test(pc)) unici.push(pc);
    if (mailChi && unici.indexOf(mailChi) < 0 && BETA_EMAIL_RE.test(mailChi)) unici.push(mailChi);
  }
  const giaInviato = k >= 0 && v[k][5] && !(d.sostitutoIC && ic && (() => { try { return JSON.parse(v[k][7] || '{}').ic !== ic.nome; } catch (e) { return true; } })());
  const riga = [id, giorno, inizio, unici.join(', '), test ? 'Sì' : '', giaInviato ? v[k][5] : '', new Date(), JSON.stringify(dati)];
  if (k >= 0) sh.getRange(k + 2, 1, 1, riga.length).setValues([riga]); else sh.appendRow(riga);
  const rg = k >= 0 ? k + 2 : sh.getLastRow();
  if (!unici.length) return { stato: 'senza destinatari' };
  if (giorno === oggi && !riga[5]) { betaPromemoriaInvia_(id, dati, d.sostitutoIC && ic && !test ? unici.filter(x => x === mailIc).concat(unici.filter(x => x !== mailIc)) : unici, test, d.sostitutoIC); sh.getRange(rg, 6).setValue(new Date()); return { stato: 'inviato', a: unici.map(betaMaschera_) }; }
  return { stato: riga[5] ? 'già inviato' : 'programmato', quando: inizio };
}
function betaPromemoriaInvia_(id, dati, dest, test, sostituto) {
  const g = String(dati.inizio || '').slice(0, 10).split('-').reverse().join('/'), ora = String(dati.inizio || '').slice(11, 16);
  const oggetto = (test ? '[TEST] ' : '') + 'P.U.M.A. – compila il Piano delle Operazioni – ' + [dati.tipologia, String(dati.comando || '').replace(/^Comando\s+/i, ''), g].filter(Boolean).join(' – ');
  const link = BETA_URL_PAGINA + '?c=' + encodeURIComponent(id);
  const html = (sostituto ? '<p><b>' + String(dati.ic || '').replace(/[<>&]/g, '') + '</b> sostituisce il Responsabile Addestramento (IC) indicato in pianificazione.</p>' : '') + '<p>Promemoria per l\'addestramento:</p><ul>' + [['Tipologia', dati.tipologia], ['Comando organizzatore', dati.comando], ['Squadra', dati.squadra], ['Giorno e ora', g + (ora ? ' ore ' + ora : '')],
      ['Responsabile Addestramento (IC)', dati.ic], ['Pianificato da', dati.chi], ['Codice', id]].filter(x => x[1]).map(x => '<li>' + x[0] + ': <b>' + String(x[1]).replace(/[<>&]/g, '') + '</b></li>').join('') + '</ul>' +
    '<p><b>Quando tutti i partecipanti si sono registrati</b>, apri P.U.M.A. › Attività › <b>Compila</b> e completa il Piano: matrice di rischio, meteo, conferma dei presenti e funzioni ICS, poi <b>Invia</b>.</p>' +
    '<p style="color:#b71c1c"><b>Se il Piano non viene compilato e inviato, l\'addestramento non verrà registrato.</b></p>' +
    '<p><a href="' + link + '" style="display:inline-block;background:#1e88e5;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">✅ Compila il Piano</a></p>' +
    (test ? '<p style="color:#666">Piano di <b>Test</b>: la mail arriva solo all\'indirizzo di test.</p>' : '') + '<p style="color:#666;font-size:12px">Inviato da P.U.M.A.</p>';
  MailApp.sendEmail({ to: dest.join(','), subject: oggetto, name: BETA_MITTENTE, htmlBody: html });
  betaRegistro_({ nome: 'P.U.M.A.', comando: '' }, 'PROMEMORIA COMPILA', '', 'piano', { codice: id, a: dest });
}
// attività programmata (ogni 15 minuti): un'ora prima dell'inizio, per i piani ancora PIANIFICATI
function betaPromemoriaCompila() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    const tz = Session.getScriptTimeZone(), oggi = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), ora = Date.now();
    const sh = betaFoglioPromemoria_(), n = sh.getLastRow(); if (n < 2) return;
    const v = sh.getRange(2, 1, n - 1, BETA_COL_PROMEMORIA.length).getValues();
    let bozze = null;
    v.forEach((x, i) => {
      const g = x[1] instanceof Date ? Utilities.formatDate(x[1], tz, 'yyyy-MM-dd') : String(x[1]).slice(0, 10);
      if (x[5] || g !== oggi || !x[3]) return;
      const ini = x[2] instanceof Date ? x[2].getTime() : new Date(String(x[2]).slice(0, 16) + ':00').getTime();
      if (isNaN(ini) || ora < ini - 3600000) return;
      if (!bozze) bozze = betaRigheBozze_().righe;
      const b = bozze.find(y => y.r[0] === x[0]); if (!b || betaOggettoBozza_(b.r).stato !== 'PIANIFICATO') { sh.getRange(i + 2, 6).setValue('non serve'); return; }
      let dati = {}; try { dati = JSON.parse(x[7] || '{}'); } catch (e) {}
      try { betaPromemoriaInvia_(String(x[0]), dati, String(x[3]).split(/\s*,\s*/).filter(Boolean), x[4] === 'Sì'); sh.getRange(i + 2, 6).setValue(new Date()); }
      catch (e) { Logger.log('Promemoria ' + x[0] + ': ' + e); }
    });
  } finally { lock.releaseLock(); }
}
// si attiva da sola alla prima richiesta (una volta sola: poi resta il segno nelle proprietà dello script)
function betaAttivaPromemoria_() {
  try {
    const pr = PropertiesService.getScriptProperties(); if (pr.getProperty('BETA_PROMEMORIA_ATTIVO') === '1') return;
    const lock = LockService.getScriptLock(); if (!lock.tryLock(3000)) return;
    try {
      if (pr.getProperty('BETA_PROMEMORIA_ATTIVO') === '1') return;
      if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'betaPromemoriaCompila')) ScriptApp.newTrigger('betaPromemoriaCompila').timeBased().everyMinutes(15).create();
      pr.setProperty('BETA_PROMEMORIA_ATTIVO', '1'); pr.setProperty('BETA_PROMEMORIA_DAL', new Date().toISOString());
    } finally { lock.releaseLock(); }
  } catch (e) { try { PropertiesService.getScriptProperties().setProperty('BETA_PROMEMORIA_ERRORE', String(e.message || e).slice(0, 300)); } catch (x) {} }
}
// stato del promemoria (per il controllo da fuori): attivo, da quando, eventuale errore
function betaStatoPromemoria_() {
  const pr = PropertiesService.getScriptProperties();
  let n = 0; try { n = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'betaPromemoriaCompila').length; } catch (e) {}
  return { attivo: pr.getProperty('BETA_PROMEMORIA_ATTIVO') === '1', dal: pr.getProperty('BETA_PROMEMORIA_DAL') || '', attivita: n, errore: pr.getProperty('BETA_PROMEMORIA_ERRORE') || '' };
}
function betaInstallaPromemoriaCompila() {   // da lanciare UNA volta dall'editor di Apps Script (concede anche il permesso)
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'betaPromemoriaCompila').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('betaPromemoriaCompila').timeBased().everyMinutes(15).create();
  return 'Promemoria «Compila il Piano» attivo: controllo ogni 15 minuti';
}

// Codice addestramento come PRINT_CODE (Stampante_SUA!B21):
//   [TEST_] + aaaammgg + "_" + 3 lettere Regione + sigla Provincia ("DR" per le Direzioni)
//   + "_" + 3 lettere squadra + "_" + sigla della tipologia (Formazione, colonna "Sigla")
// es. 20261202_LIGSP_ALF_SFA. La data è quella di inizio dell'addestramento.
// Se il codice è già usato da un'altra pianificazione si aggiunge _2, _3…
let BETA_MEMO_ = {};   // tabelle lette una volta sola per esecuzione
function betaCodiceAddestramento_(m, righe, idAttuale) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  const leggi = nome => BETA_MEMO_[nome] || (BETA_MEMO_[nome] = ss.getRangeByName(nome).getDisplayValues());
  const intest = nome => { const h = leggi(nome)[0].map(x => String(x).trim()); return t => h.indexOf(t); };
  let reg = '', prov = '', sig = '';
  try {
    const tab = leggi('COMANDI_TABELLA'), col = intest('COMANDI_INTESTAZIONI');
    const sg = leggi('COMANDI_SIGLA').map(r => String(r[0]).trim());
    const i = sg.indexOf(String(m.comando || '').trim());
    if (i >= 0) { reg = tab[i][col('Regione')] || ''; prov = /^dir/i.test(m.comando) ? 'DR' : (tab[i][col('Provincia')] || ''); }
  } catch (e) { Logger.log('Codice: Comando non trovato ' + e); }
  const dc = BETA_DIR_CENTRALI.find(d => d[0].toLowerCase() === String(m.comando || '').trim().toLowerCase());
  if (dc) { reg = ''; prov = dc[1]; }
  try {
    const ft = leggi('FOR_TABELLA'), col = intest('FOR_INTESTAZIONI');
    const tp = leggi('FOR_TIPOLOGIA').map(r => String(r[0]).trim());
    const i = tp.indexOf(String(m.tipologia || '').trim());
    if (i >= 0) sig = ft[i][col('Sigla')] || '';
  } catch (e) { Logger.log('Codice: tipologia non trovata ' + e); }
  const d = String(m.inizio || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const data = d ? d[1] + d[2] + d[3] : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  const base = (m.test ? 'TEST_' : '') + data + '_' + String(reg).slice(0, 3).toUpperCase() + prov + '_' + String(m.squadra || '').slice(0, 3) + '_' + String(sig).toUpperCase();
  const usati = {}; righe.forEach(x => { if (x.r[0] !== idAttuale && x.r[3] !== 'ELIMINATO') usati[x.r[0]] = 1; });
  if (!usati[base]) return base;
  for (let n = 2; n < 100; n++) if (!usati[base + '_' + n]) return base + '_' + n;
  return base + '_' + Utilities.getUuid().slice(0, 4);
}

// Piani di un giorno (per la Registrazione): pianificazioni/invii della beta + piani inviati col Modulo Google
// Calendario: piani del Comando e della sua Direzione regionale tra due date (beta pianificati/conclusi e Modulo)
function betaPianiPeriodo_(da, a, comando) {
  const tz = Session.getScriptTimeZone(), com = String(comando || '').trim(), dir = /^direzione/i.test(com) ? com : betaDirezione_(com);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(da)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(a))) throw new Error('Periodo non valido');
  const enti = {}; [com, dir].filter(Boolean).forEach(x => enti[x.toLowerCase()] = 1);
  const dentro = g => g >= da && g <= a, out = [], chiavi = {};
  const k = (c, s, i) => [String(c).trim(), String(s).trim(), String(i).slice(0, 16)].join('|');
  betaRigheBozze_().righe.forEach(x => {
    const b = betaOggettoBozza_(x.r, true);
    if (!['PIANIFICATO', 'CONCLUSO'].includes(b.stato) || !enti[String(b.comando || '').trim().toLowerCase()]) return;
    let giorni = [String(b.inizio).slice(0, 10)];
    try { const o = JSON.parse((b.risposte || {}).x_orario || 'null'); if (o && o.giorni && o.giorni.length) giorni = o.giorni.filter(g => !g.festivo).map(g => String(g.data)); } catch (e) {}
    if (!giorni.some(dentro)) return;
    out.push({ codice: b.id, fonte: 'beta', stato: b.stato, comando: b.comando, squadra: b.squadra, tipologia: b.tipologia, inizio: b.inizio, giorni, descrizione: b.descrizione, risposte: b.risposte });
    chiavi[k(b.comando, b.squadra, b.inizio)] = 1;
  });
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Piano_Di_Sicurezza'), v = sh.getDataRange().getValues(), h = v[0].map(String), c = n => h.indexOf(n);
  const iC = c('Comando Organizzatore'), iS = c('Squadra'), iT = c('Tipologia addestramento'), iI = c('Giorno ed Ora Inizio'), iF = c('Giorno ed Ora Fine'), iD = c('Descrizione Manovre/Attività'), iA = c('Area di Addestramento'), iComp = c('Compilazione'), iCo = c('Coordinate');
  for (let r = v.length - 1; r >= 1; r--) {
    const x = v[r]; if (!(x[iI] instanceof Date) || String(x[iComp]) === 'Test' || !enti[String(x[iC] || '').trim().toLowerCase()]) continue;
    const g = Utilities.formatDate(x[iI], tz, 'yyyy-MM-dd'); if (!dentro(g)) continue;
    const ini = Utilities.formatDate(x[iI], tz, "yyyy-MM-dd'T'HH:mm"); if (chiavi[k(x[iC], x[iS], ini)]) continue; chiavi[k(x[iC], x[iS], ini)] = 1;
    out.push({ codice: betaCodiceAddestramento_({ comando: x[iC], squadra: x[iS], tipologia: x[iT], inizio: x[0] instanceof Date ? Utilities.formatDate(x[0], tz, 'yyyy-MM-dd') : ini }, [], null),
               fonte: 'modulo', stato: 'INVIATO', comando: x[iC], squadra: x[iS], tipologia: x[iT], inizio: ini, giorni: [g],
               fine: x[iF] instanceof Date ? Utilities.formatDate(x[iF], tz, "yyyy-MM-dd'T'HH:mm") : '', descrizione: x[iD], area: x[iA], coordinate: iCo >= 0 ? String(x[iCo] || '') : '' });
  }
  return out.sort((p, q) => String(p.inizio).localeCompare(String(q.inizio)));
}
function betaPianiGiorno_(giorno, nome) {
  const tz = Session.getScriptTimeZone();
  giorno = giorno || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const out = [], chiavi = {};
  const k = (c, s, i) => [String(c).trim(), String(s).trim(), String(i).slice(0, 16)].join('|');
  betaRigheBozze_().righe.forEach(x => {
    const b = betaOggettoBozza_(x.r, true);
    // corsi su più giorni (orario in x_orario): il piano compare in ognuno dei giorni del corso
    let giorni = [String(b.inizio).slice(0, 10)];
    try { const o = JSON.parse((b.risposte || {}).x_orario || 'null'); if (o && o.giorni && o.giorni.length) giorni = o.giorni.filter(g => !g.festivo).map(g => String(g.data)); } catch (e) {}
    if (!['PIANIFICATO', 'CONCLUSO'].includes(b.stato) || giorni.indexOf(giorno) < 0) return;
    // le risposte servono alla pagina per ricavare orario di fine e area (le legge con lo schema del modulo)
    out.push({ codice: b.id, uid: b.uid, fonte: 'beta', stato: b.stato, test: betaPianoTest_(x.r), comando: b.comando, squadra: b.squadra, tipologia: b.tipologia, inizio: b.inizio, descrizione: b.descrizione, autore: b.note, risposte: b.risposte });
    chiavi[k(b.comando, b.squadra, b.inizio)] = 1;
  });
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Piano_Di_Sicurezza');
  const v = sh.getDataRange().getValues(), h = v[0].map(String);
  const c = n => h.indexOf(n);
  const iC = c('Comando Organizzatore'), iS = c('Squadra'), iT = c('Tipologia addestramento'), iI = c('Giorno ed Ora Inizio'), iF = c('Giorno ed Ora Fine'),
        iD = c('Descrizione Manovre/Attività'), iA = c('Area di Addestramento'), iComp = c('Compilazione'), iCo = c('Coordinate');
  for (let r = v.length - 1; r >= 1; r--) {
    const x = v[r];
    if (!(x[iI] instanceof Date) || Utilities.formatDate(x[iI], tz, 'yyyy-MM-dd') !== giorno) continue;
    const ini = Utilities.formatDate(x[iI], tz, "yyyy-MM-dd'T'HH:mm");
    if (chiavi[k(x[iC], x[iS], ini)]) continue;
    chiavi[k(x[iC], x[iS], ini)] = 1;
    const cod = betaCodiceAddestramento_({ comando: x[iC], squadra: x[iS], tipologia: x[iT], test: String(x[iComp]) === 'Test',
                                          inizio: x[0] instanceof Date ? Utilities.formatDate(x[0], tz, 'yyyy-MM-dd') : ini }, [], null);
    out.push({ codice: cod, riga: r + 1, fonte: 'modulo', stato: 'INVIATO', test: String(x[iComp]) === 'Test',
               comando: x[iC], squadra: x[iS], tipologia: x[iT], inizio: ini,
               fine: x[iF] instanceof Date ? Utilities.formatDate(x[iF], tz, "yyyy-MM-dd'T'HH:mm") : '', descrizione: x[iD], area: x[iA], coordinate: iCo >= 0 ? String(x[iCo] || '') : '' });
  }
  // addestramenti a cui la persona ha già confermato la presenza quel giorno (Comando organizzatore + squadra)
  if (nome) {
    const reg = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Registrazione_Attivita_Semplificata'), n = reg.getLastRow();
    const da = Math.max(2, n - 3000), rv = n >= 2 ? reg.getRange(da, 1, n - da + 1, 8).getValues() : [];   // A..H: data, appartenenza, nominativo, cosa, organizzatore, team, ICS, data collettivo
    const fatti = {}, tipi = betaTipiIscrizioni_(), nn = String(nome).trim().toLowerCase();
    rv.forEach(x => {
      const g = x[7] instanceof Date ? x[7] : x[0];
      if (!(g instanceof Date) || Utilities.formatDate(g, tz, 'yyyy-MM-dd') !== giorno) return;
      if (String(x[2]).split(' - ')[0].trim().toLowerCase() !== nn || !/collettiv/i.test(x[3])) return;
      const t = tipi[[nn, String(x[4]).trim().toLowerCase(), String(x[5]).trim().toUpperCase(), giorno].join('|')];
      fatti[String(x[4]).trim() + '|' + String(x[5]).trim()] = t ? String(t).replace(/\s+/g, ' ').trim().toLowerCase() : '*';
    });
    out.forEach(p => { const f = fatti[String(p.comando).trim() + '|' + String(p.squadra).trim()];
      p.iscritto = !!f && (f === '*' || f === String(p.tipologia || '').replace(/\s+/g, ' ').trim().toLowerCase()); });
    // iscritto da un altro (chi ha pianificato o il Responsabile) e non ancora confermato dalla persona: deve confermare la presenza
    try {
      if (out.some(p => p.iscritto)) {
        const conf = betaPreseVisione_(), ev = betaEventi_().righe;
        out.filter(p => p.iscritto).forEach(p => {
          const x = ev.find(e => String(e.r[1]) === 'collettivo' && String(e.r[2]) !== 'CANCELLATO' && betaNomeDi_(e.r[11]) !== nn
            && String(e.r[5]).trim() === String(p.comando).trim() && String(e.r[6]).trim() === String(p.squadra).trim()
            && (e.r[7] instanceof Date ? Utilities.formatDate(e.r[7], tz, 'yyyy-MM-dd') : String(e.r[7]).slice(0, 10)) === giorno
            && String(e.r[3]).split('\n').some(n => betaNomeDi_(n) === nn));
          if (x && !conf[String(x.r[0])]) p.daConfermare = { id: String(x.r[0]), da: String(x.r[11] || '').split(' - ')[0] };
        });
      }
    } catch (e) { Logger.log('Da confermare: ' + e); }
  }
  return out.sort((a, b) => String(a.inizio).localeCompare(String(b.inizio)));
}

function betaSoloExtra_(r) {
  const o = {}; Object.keys(r || {}).filter(k => /^x_/.test(k)).forEach(k => o[k] = r[k]); return o;
}

// Squadra assegnata dal sistema (niente doppioni): la prima lettera NATO libera per il Comando nel giorno dell'addestramento.
// Se la squadra attuale è già libera resta quella; i piani si confrontano con tutti quelli del giorno (beta e Modulo).
const BETA_NATO = ['ALFA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIETT', 'KILO', 'LIMA', 'MIKE', 'NOVEMBER', 'OSCAR', 'PAPA', 'QUEBEC', 'ROMEO', 'SIERRA', 'TANGO', 'UNIFORM', 'VICTOR', 'WHISKEY', 'XRAY', 'YANKEE', 'ZULU'];
// giorni di un piano: quelli del corso (x_orario, festivi esclusi) oppure il giorno di inizio
function betaGiorniDi_(inizio, risposte) {
  try { let o = (risposte || {}).x_orario; if (typeof o === 'string') o = JSON.parse(o || 'null');
    if (o && o.giorni && o.giorni.length) return o.giorni.filter(g => !g.festivo).map(g => String(g.data).slice(0, 10)); } catch (e) {}
  return [String(inizio || '').slice(0, 10)];
}
function betaSquadraLibera_(comando, inizio, escludi, attuale, ammesse, tipologia, giorni) {
  const giorno = String(inizio || '').slice(0, 10); if (!comando || !/^\d{4}-\d{2}-\d{2}$/.test(giorno)) return attuale || '';
  const norm = v => String(v || '').replace(/[^a-z0-9]/gi, '').toUpperCase(), com = String(comando).trim().toLowerCase(), tip = norm(tipologia);
  // stessa lettera vietata per lo stesso Comando e la stessa tipologia in OGNUNO dei giorni del piano (corsi su più giorni: riservata per tutto il corso)
  const usate = {}; (giorni && giorni.length ? giorni : [giorno]).filter(g => /^\d{4}-\d{2}-\d{2}$/.test(g)).forEach(gg => betaPianiGiorno_(gg).forEach(p => {
    if (p.codice !== escludi && String(p.comando || '').trim().toLowerCase() === com && (!tip || norm(p.tipologia) === tip)) usate[norm(p.squadra)] = 1; }));
  const base = (ammesse && ammesse.length ? ammesse : BETA_NATO).filter(a => BETA_NATO.includes(norm(a)));
  const giri = [base];
  if (attuale && giri.some(g => g.some(a => norm(a) === norm(attuale))) && !usate[norm(attuale)]) return attuale;
  for (const g of giri) { const lib = g.filter(a => !usate[norm(a)]); if (lib.length) return lib[Math.floor(Math.random() * lib.length)]; }   // a caso tra le libere
  throw new Error('Tutte le 26 squadre (ALFA → ZULU) sono già usate da ' + comando + (tipologia ? ' per ' + tipologia : '') + ' in uno dei giorni del piano');
}
function betaSalvaBozzaSenzaLock_(d, stato) {
  {
    const { sh, righe } = betaRigheBozze_();
    const ora = new Date(), m = d.meta || {};
    let x = d.id ? righe.find(x => x.r[0] === d.id) : null;
    if ((d.m || 'piano') === 'piano' && stato !== 'CONCLUSO' && m.comando && m.inizio) {
      const sq = betaSquadraLibera_(m.comando, m.inizio, x ? x.r[0] : null, m.squadra, d.squadreAmmesse, m.tipologia, betaGiorniDi_(m.inizio, d.risposte));
      if (sq && sq !== m.squadra) { m.squadra = sq; if (d.idSquadra) (d.risposte = d.risposte || {})[d.idSquadra] = sq; }
    }
    // piano reale già salvato: lo modificano solo chi l'ha creato, il Responsabile Addestramento (IC) o il Responsabile Tecnico Manovre
    // del piano, e da ROP in su del Comando organizzatore (i piani di Test restano liberi per il collaudo)
    if (x && d.chi_ && !betaPianoTest_(x.r) && !betaPuoModificarePiano_(d.chi_, x.r))
      throw new Error('🔒 Questo piano lo possono modificare solo chi l\'ha creato, il Responsabile Addestramento (IC) o il Responsabile Tecnico Manovre, e da ROP in su del Comando organizzatore');
    // piano già inviato: si può modificare e reinviare solo se è di Test (resta CONCLUSO, stesso codice)
    if (x && x.r[3] === 'CONCLUSO') { if (!betaPianoTest_(x.r)) throw new Error('Questa pianificazione è già stata conclusa e inviata'); stato = 'CONCLUSO'; }
    // il codice segue i dati: se cambiano data, squadra o tipologia prima dell'invio, si aggiorna
    const id = (x && x.r[3] === 'CONCLUSO') ? x.r[0] : betaCodiceAddestramento_(m, righe, x ? x.r[0] : null);
    const riga = [id, x ? x.r[1] : ora, ora, stato, d.m || 'piano',
                  m.comando || '', m.squadra || '', m.tipologia || '', m.inizio || '', m.descrizione || '',
                  d.pagina || '', JSON.stringify(d.risposte || {}), x ? x.r[12] : '', m.note || '',
                  JSON.stringify(betaSoloExtra_(d.risposte))];
    if (x) sh.getRange(x.riga, 1, 1, riga.length).setValues([riga]);
    else sh.appendRow(riga);
    // ID PIANO: identificativo interno che non cambia mai (il codice invece segue data, squadra e tipologia)
    if (sh.getRange(1, 17).getValue() !== 'ID piano') sh.getRange(1, 16, 1, 2).setValues([['PDF', 'ID piano']]).setFontWeight('bold');
    BETA_UID_ULTIMO = x && x.r[16] ? String(x.r[16]) : betaNuovoUidPiano_();
    if (!(x && x.r[16])) sh.getRange(x ? x.riga : sh.getLastRow(), 17).setValue(BETA_UID_ULTIMO);
    if (!x && d.chi_) {   // chi ha creato il piano (colonna 18)
      if (sh.getMaxColumns() < 18) sh.insertColumnsAfter(sh.getMaxColumns(), 18 - sh.getMaxColumns());
      if (sh.getRange(1, 18).getValue() !== 'Creato da') sh.getRange(1, 18).setValue('Creato da').setFontWeight('bold');
      sh.getRange(sh.getLastRow(), 18).setValue(d.chi_.nome + ' · ' + d.chi_.comando);
    }
    return id;
  }
}

function betaPuoModificarePiano_(a, r) {
  const com = String(r[5] || '').trim();
  if (a.livello >= BETA_SUPER) return true;
  if (a.livello >= 1 && (String(a.comando).trim() === com || betaPuoRuoli_(a, com))) return true;   // da ROP in su
  if (betaNomeDi_(String(r[17] || '').split(' · ')[0]) === betaNomeDi_(a.nome)) return true;          // chi l'ha creato
  try { const ex = JSON.parse(r[14] || '{}'), ic = ex[Object.keys(ex).find(k => /^x_ic/.test(k))]; if (ic && ic.nome && betaNomeDi_(ic.nome) === betaNomeDi_(a.nome)) return true; } catch (e) {}   // IC nominato (o sostituto)
  try {   // Responsabile Addestramento (IC) o Responsabile Tecnico Manovre di quel piano
    const g = r[8] instanceof Date ? Utilities.formatDate(r[8], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[8] || '').slice(0, 10);
    const giorni = betaGiorniPiano_({ codice: r[0], uid: r[16], inizio: g });
    return (betaDatiPdf_(com, r[6], [...new Set(giorni)], r[7]).personale || [])
      .some(p => /responsabile addestramento|responsabile tecnico manovre|responsabile manovre/i.test(p.funzione || '') && betaNomeDi_(p.nome) === betaNomeDi_(a.nome));
  } catch (e) { return false; }
}
// piano di TEST: lo cancella chiunque (anche se già inviato); piano REALE: solo un livello superiore (≥1) del Comando organizzatore
function betaRegTest_(d) {
  const p = d.piano; if (!p) return false;
  if (p.test || /^TEST_/i.test(String(p.codice || ''))) return true;
  try { const x = betaRigheBozze_().righe.find(x => x.r[0] === p.codice || (p.uid && betaOggettoBozza_(x.r).uid === p.uid)); return !!x && betaPianoTest_(x.r); } catch (e) { return false; }
}
function betaGiorniPiano_(p) {   // giorni in cui si svolge un piano (programma giorno per giorno, altrimenti il giorno d'inizio)
  const g = [String(p.inizio || '').slice(0, 10)];
  try {
    const x = betaRigheBozze_().righe.find(x => x.r[0] === p.codice || (p.uid && betaOggettoBozza_(x.r).uid === p.uid) || (p.codice && String(p.codice).indexOf(x.r[0]) === 0));
    if (x) { const ris = JSON.parse(x.r[11] || '{}'), o = typeof ris.x_orario === 'string' ? JSON.parse(ris.x_orario) : ris.x_orario;
      if (o && o.giorni && o.giorni.length) o.giorni.forEach(d => { if (d && d.data && !d.festivo) g.push(String(d.data).slice(0, 10)); });
      if (x.r[8]) g.push(x.r[8] instanceof Date ? Utilities.formatDate(x.r[8], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(x.r[8]).slice(0, 10)); }
  } catch (e) {}
  return g.filter(Boolean);
}
function betaPianoTest_(r) {
  if (BETA_SOLO_TEST) return true;
  let ris = {}; try { ris = JSON.parse(r[11] || '{}'); } catch (e) {}
  const it = betaItemsSchema_('piano').find(i => /^\s*compilazione\s*$/i.test(i.titolo || ''));
  return !!it && /test/i.test(String(ris[it.id] || ''));
}
function betaEliminaBozza_(id, a) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { sh, righe } = betaRigheBozze_();
    const x = righe.find(x => x.r[0] === id);
    if (!x) throw new Error('Pianificazione non trovata');
    const test = betaPianoTest_(x.r);
    if (!test) {
      const com = String(x.r[5] || '').trim();
      if (!(a && a.livello >= 1 && (String(a.comando).trim() === com || betaPuoRuoli_(a, com) || a.livello >= BETA_SUPER)))
        throw new Error('🔒 Un piano reale lo può cancellare solo un livello superiore (ROP, Funzionario, Referente) del Comando organizzatore');
      if (x.r[3] === 'CONCLUSO') throw new Error('Un piano reale già inviato non si cancella');
    }
    betaRegistro_(a, 'CANCELLATO', id, 'piano', (test ? 'piano di test' : 'piano reale') + ' · ' + [x.r[5], x.r[6], x.r[7]].join(' · '));
    sh.getRange(x.riga, 4).setValue('ELIMINATO');
    sh.getRange(x.riga, 3).setValue(new Date());
    return { id };
  } finally { lock.releaseLock(); }
}


// ================= INVIO: righe scritte DIRETTAMENTE nelle schede del DB (niente più Moduli Google) =================
// Stesse colonne che scriveva il Modulo (intestazione = titolo della domanda; griglie "Titolo [riga]").
function betaItemsSchema_(m) { return [].concat(...betaSchemaBase_(m).pagine.map(p => p.items)); }
function betaValoreCella_(it, v) {
  const testo = x => { x = String(x); return /^[=+\-@]/.test(x) ? "'" + x : x; };   // niente formule dagli utenti
  switch (it.tipo) {
    case 'CHECKBOX': return [].concat(v).filter(x => x != null && x !== '').map(String).join(', ');
    case 'DATE': case 'DATETIME': return betaData_(v);
    case 'TIME': { const [h, mi] = String(v).split(':').map(Number); return new Date(1899, 11, 30, h || 0, mi || 0); }
    case 'DURATION': { const [h, mi, se] = String(v).split(':').map(Number); return new Date(1899, 11, 30, h || 0, mi || 0, se || 0); }
    case 'SCALE': return Number(v);
    default: return Array.isArray(v) ? v.filter(x => x != null && x !== '').map(testo).join(', ') : testo(v);   // più scelte (es. funzioni ICS)
  }
}
// scrive una risposta in una scheda; restituisce { riga, ts, valori: { titolo: valore } }
function betaScriviRisposta_(m, risposte, extra, rigaEsistente) {
  const cfg = BETA_MODULI[m], items = betaItemsSchema_(m), perId = {}; items.forEach(it => perId[it.id] = it);
  const norma = x => String(x).replace(/\s+/g, ' ').trim().toLowerCase();
  const esatta = (scelte, v) => { const t = scelte.find(c => c === v) || scelte.find(c => norma(c) === norma(v)); return t != null ? t : v; };
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(cfg.foglio);
  if (!sh) throw new Error('Scheda non trovata: ' + cfg.foglio);
  const ts = new Date(), valori = {}, errori = [];
  // registrazioni: NON si scrivono in Registrazione_Attivita. Quel foglio lo svuota lo script del DB
  // (copiaRigaDuePersonaleVersioneFinale) copiando ogni riga in Registrazione_Attivita_Semplificata: sarebbe un doppione
  // (senza nome e senza ID evento). P.U.M.A. scrive da sé la riga semplificata, con nominativo e ID evento.
  const scrivi = m !== 'registrazione';
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    let h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(x => String(x).trim());
    const usate = new Set([0]), riga = new Array(h.length).fill('');
    riga[0] = ts;
    const colonna = titolo => {   // prima colonna libera con quel titolo; se manca si aggiunge in fondo (come faceva il Modulo)
      let k = h.findIndex((x, n) => !usate.has(n) && x === titolo);
      if (k < 0) k = h.findIndex((x, n) => !usate.has(n) && norma(x) === norma(titolo));
      if (k < 0) { k = h.length; h.push(titolo); riga.push(''); if (scrivi) sh.getRange(1, k + 1).setValue(titolo); }
      usate.add(k); return k;
    };
    items.forEach(it => {
      if (it.extra || /^(PAGE_BREAK|SECTION_HEADER|IMAGE|VIDEO)$/.test(it.tipo) || it.nonGestito) return;
      let v = risposte[it.id];
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) {
        // colonna già presente: la si "consuma" comunque, così le domande con lo stesso titolo restano nell'ordine del Modulo
        if (it.tipo === 'GRID' || it.tipo === 'CHECKBOX_GRID') (it.righe || []).forEach(r => { const k = h.findIndex((x, n) => !usate.has(n) && x === it.titolo + ' [' + r + ']'); if (k >= 0) usate.add(k); });
        else { const k = h.findIndex((x, n) => !usate.has(n) && x === it.titolo); if (k >= 0) usate.add(k); }
        return;
      }
      try {
        if (it.scelte) { const sc = it.scelte.map(c => c.v); v = Array.isArray(v) ? v.map(y => esatta(sc, String(y))) : esatta(sc, String(v)); }
        if (it.tipo === 'GRID' || it.tipo === 'CHECKBOX_GRID') {
          (it.righe || []).forEach((r, n) => { const x = [].concat(v)[n]; const k = colonna(it.titolo + ' [' + r + ']');
            riga[k] = x == null ? '' : Array.isArray(x) ? x.join(', ') : String(x); });
          valori[it.titolo] = v; return;
        }
        const k = colonna(it.titolo), c = betaValoreCella_(it, v);
        riga[k] = c; valori[it.titolo] = valori[it.titolo] ? [].concat(valori[it.titolo], v) : v;
      } catch (err) { errori.push('"' + it.titolo + '": ' + (err && err.message || err)); }
    });
    Object.keys(risposte).forEach(id => { if (!/^x_/.test(id) && !perId[id] && !(risposte[id] == null || risposte[id] === '')) errori.push('domanda ' + id + ' non più presente'); });
    if (errori.length) throw new Error('Risposte non valide → ' + errori.join(' · '));
    Object.keys(extra || {}).forEach(t => { const k = colonna(t); riga[k] = extra[t]; if (/^elenco personale/i.test(t)) valori[t] = extra[t]; });
    if (!scrivi) return { riga: 0, ts, valori };
    if (rigaEsistente) {   // modifica: stessa riga, si tiene l'ora del primo invio
      const prima = sh.getRange(rigaEsistente, 1).getValue(); if (prima instanceof Date) riga[0] = prima;
      sh.getRange(rigaEsistente, 1, 1, riga.length).setValues([riga]);
      return { riga: rigaEsistente, ts: riga[0], valori };
    }
    const n = sh.getLastRow() + 1;
    sh.getRange(n, 1, 1, riga.length).setValues([riga]);
    return { riga: n, ts, valori };
  } finally { lock.releaseLock(); }
}
// voce del vecchio Modulo per la presenza a un addestramento collettivo: le formule (PERSONALE_OGGI, mappa, report) cercano questa
const BETA_COSA_COLLETTIVO = '2a - CONFERMA presenza addestramento collettivo odierno';
// righe scritte senza "Che cosa vuoi fare?" (registrazioni da Partecipa dall'11/12): si completano una volta sola,
// in Registrazione_Attivita e in Registrazione_Attivita_Semplificata, se hanno organizzatore e Team (= collettivo)
function betaRiparaCosaCollettivo_() {
  const pr = PropertiesService.getScriptProperties();
  if (pr.getProperty('RIPARA_COSA_2A_v1')) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    if (pr.getProperty('RIPARA_COSA_2A_v1')) return;
    const ss = SpreadsheetApp.openById(BETA_DB_ID); let tot = 0;
    [BETA_MODULI.registrazione.foglio, 'Registrazione_Attivita_Semplificata'].forEach(nome => {
      const sh = ss.getSheetByName(nome); if (!sh || sh.getLastRow() < 2) return;
      const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).replace(/\s+/g, ' ').trim().toLowerCase());
      const cC = h.indexOf('che cosa vuoi fare?'), cO = h.indexOf('comando/direzione organizzatore'), cT = h.indexOf('team');
      if (cC < 0 || cO < 0 || cT < 0) return;
      const da = Math.max(2, sh.getLastRow() - 1500), n = sh.getLastRow() - da + 1;   // basta la coda recente
      const v = sh.getRange(da, 1, n, Math.max(cC, cO, cT) + 1).getValues();
      const col = v.map(r => [!String(r[cC]).trim() && String(r[cO]).trim() && String(r[cT]).trim() ? BETA_COSA_COLLETTIVO : r[cC]]);
      const cambi = v.filter(r => !String(r[cC]).trim() && String(r[cO]).trim() && String(r[cT]).trim()).length;
      if (cambi) { sh.getRange(da, cC + 1, n, 1).setValues(col); tot += cambi; }
    });
    Logger.log('Riparate ' + tot + ' righe senza "Che cosa vuoi fare?"');
    pr.setProperty('RIPARA_COSA_2A_v1', new Date().toISOString() + ' · ' + tot);
  } finally { lock.releaseLock(); }
}
// MAPPA_OGGI_TUTTI: la colonna "Data" (che entra nel CODADD con Comando e Squadra) era la data di INVIO del piano.
// Con i piani inviati in anticipo (Pianifica → Invia il giorno prima) il CODADD non coincideva con quello delle
// registrazioni (data dell'addestramento) e i presenti risultavano 0 (Real_Time_Map, mappa, FireOps).
// Si usa la data di INIZIO dell'addestramento. Una volta sola; la formula vecchia resta nelle proprieta' dello script.
function betaRiparaDataMappaOggi_() {
  const pr = PropertiesService.getScriptProperties();
  if (pr.getProperty('RIPARA_MAPPA_DATA_v1')) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    if (pr.getProperty('RIPARA_MAPPA_DATA_v1')) return;
    const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('MAPPA_OGGI_TUTTI'); if (!sh) return;
    const c = sh.getRange('A1'), f = c.getFormula();
    const vecchio = 'vstack("Data";arrayformula(DATEVALUE(filter(Piano_Di_Sicurezza!A2:A;';
    const nuovo = 'vstack("Data";arrayformula(INT(DATEVALUE(filter(Piano_Di_Sicurezza!AR2:AR;';
    let esito = 'formula non riconosciuta: lasciata com\'era';
    if (f.indexOf(vecchio) >= 0) {
      const i = f.indexOf(vecchio), j = f.indexOf('=TODAY()+U1)))', i);
      if (j > i) {
        pr.setProperty('MAPPA_OGGI_TUTTI_A1_PRIMA', f.slice(0, 8500));
        c.setFormula(f.slice(0, i) + nuovo + f.slice(i + vecchio.length, j) + '=TODAY()+U1))))' + f.slice(j + '=TODAY()+U1)))'.length));
        esito = 'data del piano = giorno di inizio (AR)';
      }
    } else if (f.indexOf(nuovo) >= 0) esito = 'gia\' corretta';
    Logger.log('MAPPA_OGGI_TUTTI: ' + esito);
    pr.setProperty('RIPARA_MAPPA_DATA_v1', new Date().toISOString() + ' · ' + esito);
  } finally { lock.releaseLock(); }
}
// Registrazione_Attivita_Semplificata: una riga per persona (prima la scriveva lo script del Modulo Registrazione)
function betaScriviSemplificata_(ts, valori, idEvento) {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Registrazione_Attivita_Semplificata'); if (!sh) return 0;
  let h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim());
  if (idEvento && h.indexOf('ID evento') < 0) {   // colonna dell'ID evento, dopo l'ultima intestazione
    let u = h.length - 1; while (u > 0 && !h[u]) u--; sh.getRange(1, u + 2).setValue('ID evento'); h[u + 1] = 'ID evento';
  }
  if (idEvento) betaCancellaRighePerId_(sh, idEvento);
  const norma = x => String(x).replace(/\s+/g, ' ').trim().toLowerCase(), tit = Object.keys(valori);
  const persone = [].concat(...tit.filter(t => /^elenco personale/i.test(t)).map(t => [].concat(valori[t]))).map(x => String(x).trim()).filter(Boolean);
  const giorno = new Date(ts.getFullYear(), ts.getMonth(), ts.getDate());
  const righe = (persone.length ? persone : ['']).map(p => h.map((col, k) => {
    if (k === 0) return ts;
    if (col === 'Personale partecipante') return /^[=+\-@]/.test(p) ? "'" + p : p;
    if (col === 'Data') return giorno;
    if (col === 'ID evento') return idEvento || '';
    if (norma(col) === 'che cosa vuoi fare?') {   // collettivo senza la domanda (Partecipa, modifica evento): voce 2a
      const t0 = tit.filter(x => norma(x) === norma(col)), v0 = t0.map(x => String([].concat(valori[x])[0] || '').trim()).join('');
      if (!v0 && tit.some(x => norma(x) === 'team' && String([].concat(valori[x])[0] || '').trim())) return BETA_COSA_COLLETTIVO;
    }
    if (col.length > 100 && col.indexOf(', ') > 0) return '';            // colonna di servizio (elenco intestazioni)
    const t = tit.filter(x => norma(x) === norma(col)); if (!t.length) return '';
    const vs = [].concat(...t.map(x => [].concat(valori[x])));
    if (vs.length === 1 && /^\d{4}-\d{2}-\d{2}/.test(String(vs[0])) ) { try { return betaData_(vs[0]); } catch (e) {} }
    const x = vs.map(String).join(', '); return /^[=+\-@]/.test(x) ? "'" + x : x;
  }));
  sh.getRange(sh.getLastRow() + 1, 1, righe.length, h.length).setValues(righe);
  return righe.length;
}

// ---- PDF del Piano (fatto dalla pagina) → archivio Drive (Regione › Comando › anno) e mail ai destinatari
const BETA_CARTELLA_PROVE = 'PUMA BETA - Piani di prova';
function betaCartellaComando_(comando) {
  const nC = x => String(x || '').toLowerCase().replace(/^comando\s+(provinciale\s+)?(vv\.?\s*f\.?\s+)?(di\s+)?/, '').replace(/[^a-z]/g, '');
  const root = DriveApp.getFolderById(BETA_ARCH_ROOT), cerca = nC(comando), regs = root.getFolders(), tutte = [];
  while (regs.hasNext()) { const r = regs.next(); tutte.push(r); const cs = r.getFolders(); while (cs.hasNext()) { const c = cs.next(); if (nC(c.getName()) === cerca) return c; } }
  // Comando senza cartella: si crea nella cartella della sua regione (dal nome della Direzione)
  const dir = betaDirezione_(comando), nR = x => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  const reg = tutte.find(r => dir && nR(dir).indexOf(nR(r.getName())) >= 0) || root.createFolder(String(dir || 'Altri enti').replace(/^direzione\s+(inter)?regionale\s+(vv\.?f\.?\s+)?(per\s+(il|la|le|l')\s*)?/i, '') || 'Altri enti');
  return reg.createFolder(String(comando).replace(/^comando\s+/i, ''));
}

// ---- Attestato di partecipazione agli ALTRI ENTI (non VVF): a fine attività, alla mail personale
function betaAttestatiAltriEnti_(d, personale, id, test) {
  const m = d.meta || {}, r = d.risposte || {}, giorno = String(m.inizio || '').slice(0, 10), tz = Session.getScriptTimeZone();
  const altri = (personale || []).filter(p => p.comando && !/^(comando|direzione)/i.test(String(p.comando).trim()));
  if (!altri.length) return [];
  const ic = (personale || []).find(p => /responsabile addestramento/i.test(p.funzione || '')) || {};
  const ev = betaEventi_().righe.filter(x => x.r[1] === 'collettivo' && (x.r[16] === id || (String(x.r[5]).trim() === String(m.comando).trim() && String(x.r[6]).trim() === String(m.squadra || '').trim())));
  const idDi = nome => { const e = ev.find(x => String(x.r[3]).split('\n').some(n => betaNomeDi_(n) === betaNomeDi_(nome))); return e ? e.r[0] : id; };
  const es = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const firma = /^data:image\/png;base64,/.test(String(r.x_firma_add || '')) ? `<img src="${r.x_firma_add}" style="height:60px">` : '';
  const out = [];
  altri.forEach(p => {
    const email = betaEmailDaNome_(p.nome, p.comando), idEv = idDi(p.nome);
    const html = `<html><body style="font-family:Arial,sans-serif;color:#111;padding:30px">
      <div style="text-align:center;border-bottom:3px solid #b71c1c;padding-bottom:10px"><div style="font-size:13px;color:#b71c1c;letter-spacing:1px">CORPO NAZIONALE DEI VIGILI DEL FUOCO</div>
      <div style="font-size:22px;font-weight:bold;margin-top:6px">ATTESTATO DI PARTECIPAZIONE</div></div>
      <p style="margin-top:26px;font-size:14px">Si attesta che</p>
      <p style="font-size:20px;font-weight:bold;margin:6px 0">${es(p.nome)}</p><p style="font-size:14px;margin:0">${es(p.comando)}</p>
      <p style="font-size:14px;margin-top:20px">ha partecipato all'attività addestrativa:</p>
      <table style="font-size:13px;border-collapse:collapse;margin-top:6px">${[['Tipologia', m.tipologia], ['Comando organizzatore', m.comando], ['Data', giorno.split('-').reverse().join('/')],
        ['Orario', String(m.inizio || '').slice(11, 16) + (m.fine ? ' – ' + String(m.fine).slice(11, 16) : '')], ['Squadra', m.squadra], ['Funzione ICS', p.funzione], ['ID evento', idEv]]
        .filter(x => x[1]).map(x => `<tr><td style="padding:4px 14px 4px 0;color:#555">${x[0]}</td><td style="padding:4px 0"><b>${es(x[1])}</b></td></tr>`).join('')}</table>
      <div style="margin-top:44px;width:300px;margin-left:auto;text-align:center">${firma}<div style="border-top:1px solid #333;padding-top:4px;font-size:12px">Il Responsabile Addestramento (IC)<br><b>${es(ic.nome || '')}</b></div></div>
      <p style="margin-top:40px;font-size:10px;color:#777">Documento generato da P.U.M.A. il ${Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm')} · codice di verifica ${es(idEv)}</p></body></html>`;
    const pdf = Utilities.newBlob(html, MimeType.HTML, 'attestato.html').getAs(MimeType.PDF).setName('Attestato ' + p.nome + ' ' + giorno + '.pdf');
    const a = test && test.length ? test : (BETA_EMAIL_RE.test(email) ? [email] : []);
    if (!a.length) { out.push({ nome: p.nome, email: '', inviato: false }); return; }
    MailApp.sendEmail({ to: a.join(','), subject: (test && test.length ? '[TEST] ' : '') + 'Attestato di partecipazione – ' + [m.tipologia, m.comando, giorno.split('-').reverse().join('/')].filter(Boolean).join(' – '),
      name: BETA_MITTENTE, attachments: [pdf],
      htmlBody: (test && test.length ? '<p><b>TEST</b>: destinatario vero ' + es(email || '(senza e-mail)') + '</p>' : '') + '<p>In allegato l\'attestato di partecipazione all\'addestramento del ' + giorno.split('-').reverse().join('/') + ' (' + es(m.tipologia || '') + ', ' + es(m.comando || '') + ').</p>' });
    out.push({ nome: p.nome, email, inviato: true });
    betaRegistro_({ nome: 'P.U.M.A.', comando: m.comando }, 'ATTESTATO', idEv, 'piano', p.nome + ' → ' + a.join(','));
  });
  return out;
}
function betaInviaPdfPiano_(d, ts, id) {
  if (!d.pdf || !d.pdf.dati) return { pdf: false };
  const m = d.meta || {}, giorno = String(m.inizio || '').slice(0, 10) || Utilities.formatDate(ts, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const dati = Utilities.base64Decode(String(d.pdf.dati).replace(/^data:[^,]*,/, ''));
  const titolo = [giorno, String(m.comando || '').replace(/^comando\s+/i, ''), m.squadra, m.tipologia].filter(Boolean).join(' · ');
  const nome = (titolo + ' – ' + (id || 'piano') + '.pdf').replace(/[\\/:*?"<>|]+/g, '-');
  const blob = Utilities.newBlob(dati, 'application/pdf', nome);
  const giorni = [giorno];
  let personale = [];
  try { personale = betaDatiPdf_(m.comando, m.squadra, giorni, m.tipologia).personale || []; } catch (e) { Logger.log('Personale per i destinatari: ' + e); }
  const dest = betaDestinatariPiano_(m.comando, m.tipologia, personale);
  const oggetto = 'Piano delle Operazioni – ' + [m.tipologia, m.comando, giorno.split('-').reverse().join('/'), m.squadra ? 'Squadra ' + m.squadra : ''].filter(Boolean).join(' – ');
  const corpo = '<p>In allegato il <b>Piano delle Operazioni</b> dell\'addestramento:</p><ul>' +
    [['Tipologia', m.tipologia], ['Comando organizzatore', m.comando], ['Squadra', m.squadra], ['Inizio', String(m.inizio || '').replace('T', ' ')], ['Codice', id]]
      .filter(x => x[1]).map(x => '<li>' + x[0] + ': <b>' + x[1] + '</b></li>').join('') + '</ul>' +
    (() => { const dp = (d.risposte || {}).x_doc_pdf; return dp && dp.url ? '<p>📎 Documento dell\'addestramento (attività e siti): <a href="' + String(dp.url).replace(/"/g, '') + '">' + String(dp.nome || 'PDF').replace(/[<>&]/g, '') + '</a></p>' : ''; })() +
    '<p style="color:#666;font-size:12px">Inviato da P.U.M.A. (beta)</p>';
  const nomeMitt = BETA_MITTENTE;
  const itC = betaItemsSchema_('piano').find(i => /^\s*compilazione\s*$/i.test(i.titolo || ''));
  if (BETA_SOLO_TEST || /test/i.test(String(itC ? (d.risposte || {})[itC.id] || '' : ''))) {
    const it = betaItemsSchema_('piano').find(i => /destinatario.*test/i.test(i.titolo || ''));
    const test = String(it ? (d.risposte || {})[it.id] || '' : '').split(/[\s,;]+/).filter(x => BETA_EMAIL_RE.test(x));
    const itP = DriveApp.getFoldersByName(BETA_CARTELLA_PROVE), cart = itP.hasNext() ? itP.next() : DriveApp.createFolder(BETA_CARTELLA_PROVE);
    const f = cart.createFile(blob.setName('TEST ' + nome));
    if (test.length) MailApp.sendEmail({ to: test.join(','), subject: '[TEST] ' + oggetto, name: nomeMitt, attachments: [f.getAs(MimeType.PDF)],
      htmlBody: '<p><b>PIANO DI TEST</b>: la mail arriva solo all\'indirizzo di test. Destinatari veri:</p><p>A: ' + (dest.a.join(', ') || '—') + '<br>CC: ' + (dest.cc.join(', ') || '—') +
        (dest.altri.length ? '<br>Altri enti (solo informativa): ' + dest.altri.join(', ') : '') + '</p><ul>' + dest.elenco.map(x => '<li>' + x.chi + ' &lt;' + x.email + '&gt;</li>').join('') + '</ul><hr>' + corpo });
    return { pdf: true, test: true, file: f.getUrl(), destinatari: dest.elenco, inviataA: test };
  }
  const anno = betaArchivioCartellaAnno_(betaCartellaComando_(m.comando), giorno.slice(0, 4));
  const f = anno.createFile(blob);
  if (!dest.a.length) return { pdf: true, file: f.getUrl(), destinatari: [], avviso: 'Nessun destinatario impostato: il PDF è solo nell\'archivio. Imposta i destinatari del Comando (Area Comando → Destinatari).' };
  const op = { to: dest.a.join(','), subject: oggetto, name: nomeMitt, htmlBody: corpo, attachments: [f.getAs(MimeType.PDF)] };
  if (dest.cc.length) op.cc = dest.cc.join(',');
  MailApp.sendEmail(op);
  if (dest.altri.length) MailApp.sendEmail({ to: dest.altri.join(','), subject: 'Informativa addestramento – ' + [m.comando, giorno.split('-').reverse().join('/')].join(' – '), name: nomeMitt,
    body: betaTestoAltriEnti_(dest.testoAltri, m, giorno) });
  return { pdf: true, file: f.getUrl(), destinatari: dest.elenco };
}

// informativa agli altri enti: messaggio predefinito (o quello del Comando) con i segnaposto compilati
function betaTestoAltriEnti_(testo, m, giorno) {
  const ora = t => { const x = String(t || '').match(/T?(\d{2}):(\d{2})/); return x ? x[1] + ':' + x[2] : ''; };
  const t = String(testo || '').trim() || 'Oggetto: informativa addestramento.\n\nSi informa che in data {data}, dalle ore {inizio} alle ore {fine}, il {comando} svolgerà un addestramento di {tipologia} (squadra {squadra}).\n{descrizione}\n\nDistinti saluti.\n{comando} – Vigili del Fuoco';
  const v = { data: String(giorno || '').split('-').reverse().join('/'), comando: m.comando || '', tipologia: m.tipologia || '', squadra: m.squadra || '',
              inizio: ora(m.inizio), fine: ora(m.fine), descrizione: m.descrizione || '' };
  return t.replace(/\{(data|comando|tipologia|squadra|inizio|fine|descrizione)\}/g, (x, k) => v[k]).replace(/\n{3,}/g, '\n\n').replace(/, dalle ore\s+alle ore\s*,/, ',');
}
// PDF del piano di un addestramento (per la mappa Real Time): prima quello della beta, poi cercato nell'archivio Drive
function betaPdfPiano_(p) {
  const com = String(p.comando || '').trim(), sq = String(p.squadra || '').trim().toUpperCase(), g = String(p.giorno || '').slice(0, 10);
  if (!com || !/^\d{4}-\d{2}-\d{2}$/.test(g)) throw new Error('Servono Comando e giorno (aaaa-mm-gg)');
  const tz = Session.getScriptTimeZone(), gg = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').slice(0, 10);
  const nT = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const { righe } = betaRigheBozze_();
  const b = righe.filter(x => x.r[4] === 'piano' && x.r[3] === 'CONCLUSO' && String(x.r[5]).trim() === com && (!sq || String(x.r[6]).trim().toUpperCase() === sq)
    && gg(x.r[8]) === g && x.r[15] && (!p.tipologia || nT(x.r[7]) === nT(p.tipologia))).pop();
  if (b) return { url: String(b.r[15]), fonte: 'beta' };
  // archivio: titoli nuovi "2026-12-05 · Forlì-Cesena · ALFA · …" e codici vecchi "20261205_EMIFC_ALF_…"
  const corto = com.replace(/^comando\s+/i, ''), q = [];
  q.push("title contains '" + g + " · " + corto.replace(/'/g, "\\'") + "'");
  if (sq) q.push("title contains '" + g.replace(/-/g, '') + "_' and title contains '_" + sq.slice(0, 3) + "_'");
  for (const x of q) {
    const it = DriveApp.searchFiles("mimeType = 'application/pdf' and trashed = false and " + x), trovati = [];
    while (it.hasNext()) { const f = it.next(), pos = betaArchivioPosizione_(f); if (!pos) continue;
      if (sq && f.getName().toUpperCase().indexOf(sq) < 0 && f.getName().toUpperCase().indexOf('_' + sq.slice(0, 3) + '_') < 0) continue;
      if (betaArchivioClassifica_(f.getName(), pos.comando.getName(), {}).azione !== 'PIANO') continue;
      trovati.push(f); }
    trovati.sort((a, b) => b.getDateCreated() - a.getDateCreated());
    if (trovati.length) return { url: trovati[0].getUrl(), fonte: 'archivio', nome: trovati[0].getName() };
  }
  return { url: '' };
}

// ================= EVENTI: ID, modifica fino alla conferma, conferma, registro di tutto =================
// BETA_Eventi: un evento per ogni registrazione inviata (ID "EV-aaaammgg-XXXXXX", anche nella colonna "ID evento"
// di Registrazione_Attivita e Registrazione_Attivita_Semplificata). Stato: DA CONFERMARE → CONFERMATO (non più modificabile) / CANCELLATO.
// Conferma: collettivi = Responsabile Addestramento (IC) all'invio di Compila o dopo con "Conferma presenti";
//           individuali e interventi = ROP o Funzionario di Settore del Comando di appartenenza (interventi: qualsiasi settore).
// BETA_Registro_Eventi: chi ha inserito, modificato, cancellato o confermato cosa e quando.
const BETA_COL_EVENTI = ['ID', 'Tipo', 'Stato', 'Nominativi', 'Comando appartenenza', 'Comando organizzatore', 'Squadra', 'Giorno', 'Tipologia', 'Settore',
  'Inserito', 'Inserito da', 'Modificato', 'Confermato', 'Confermato da', 'Risposte', 'Codice addestramento', 'ID piano'];
function betaNuovoIdEvento_(ts) {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r = ''; for (let i = 0; i < 6; i++) r += c[Math.floor(Math.random() * c.length)];
  return 'EV-' + Utilities.formatDate(ts || new Date(), Session.getScriptTimeZone(), 'yyyyMMdd') + '-' + r;
}
function betaRegistro_(chi, azione, id, modulo, dettaglio) {
  try {
    betaFoglio_('BETA_Registro_Eventi', ['Quando', 'Chi', 'Comando', 'Azione', 'ID evento', 'Modulo', 'Dettaglio'])
      .appendRow([new Date(), chi && chi.nome || '', chi && chi.comando || '', azione, id || '', modulo || '', typeof dettaglio === 'string' ? dettaglio : JSON.stringify(dettaglio || '').slice(0, 45000)]);
  } catch (e) { Logger.log('Registro eventi: ' + e); }
}
function betaFoglioEventi_() { return betaFoglio_('BETA_Eventi', BETA_COL_EVENTI); }
function betaEventi_() {
  const sh = betaFoglioEventi_(), n = sh.getLastRow() - 1;
  const v = n > 0 ? sh.getRange(2, 1, n, BETA_COL_EVENTI.length).getValues() : [];
  return { sh, righe: v.map((r, i) => ({ riga: i + 2, r })) };
}
function betaColId_(sh) { const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim()); return h.indexOf('ID evento') + 1; }
function betaRighePerId_(sh, id) {
  const k = betaColId_(sh); if (!k || sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, k, sh.getLastRow() - 1, 1).getValues(), out = [];
  v.forEach((r, i) => { if (String(r[0]).trim() === id) out.push(i + 2); });
  return out;
}
function betaCancellaRighePerId_(sh, id) { betaRighePerId_(sh, id).reverse().forEach(r => sh.deleteRow(r)); }
// dati principali di una registrazione (per l'elenco eventi)
function betaInfoRegistrazione_(valori, ts, d) {
  const v = t => { const k = Object.keys(valori).find(x => String(x).trim().toLowerCase() === t.toLowerCase()); return k ? valori[k] : ''; };
  const nomi = [].concat(...Object.keys(valori).filter(t => /^elenco personale/i.test(t)).map(t => [].concat(valori[t]))).map(x => String(x).trim()).filter(Boolean);
  const cosa = String(v('Che cosa vuoi fare?') || ''), att = String(v('Attività') || '');
  const tipo = /^\s*2a/i.test(cosa) || d.piano ? 'collettivo' : /intervent/i.test(att) ? 'intervento' : 'individuale';
  const tipologia = tipo === 'collettivo' ? (d.piano && d.piano.tipologia || '') : String(v('Tipologia Addestramento Individuale') || v('Categoria/e Intervento') || '');
  const inizio = v('Giorno ed Ora Inizio');
  const giorno = tipo === 'collettivo' ? (d.piano && String(d.piano.inizio || '').slice(0, 10) || Utilities.formatDate(ts, Session.getScriptTimeZone(), 'yyyy-MM-dd')) : String(inizio || '').slice(0, 10);
  return { tipo, nomi, appartenenza: String(v('Comando/Direzione APPARTENENZA') || ''), organizzatore: String(v('Comando/Direzione ORGANIZZATORE') || (d.piano && d.piano.comando) || ''),
    squadra: String(v('Team') || (d.piano && d.piano.squadra) || ''), giorno, tipologia, settore: tipo === 'intervento' ? '' : betaSettoreDi_(tipologia) };
}
function betaNomeDi_(x) { return String(x || '').split(' - ')[0].trim().toLowerCase(); }
function betaEventoMio_(a, ev) {
  const me = betaNomeDi_(a.nome);
  return betaNomeDi_(ev.r[11]) === me || String(ev.r[3]).split('\n').some(n => betaNomeDi_(n) === me);
}
// può confermare un evento individuale / intervento? ROP o Funzionario di Settore del Comando di appartenenza
function betaPuoConfermare_(a, ev) {
  if (a.livello >= BETA_SUPER) return true;
  const app = String(ev.r[4] || '').trim(), sett = BETA_RE_NEGH.test(String(ev.r[8] || '')) ? BETA_NEGH : String(ev.r[9] || '').trim();
  if (a.livello >= 2 && betaPuoRuoli_(a, app)) return true;
  const ru = betaRuoliUtente_(a) || [];
  return ru.some(r => !r.regionale && /responsabile operativo provinciale|funzionario di settore/i.test(r.ruolo) && String(r.ambito || a.comando).trim() === app && betaSettOk_(r.settore, sett));
}
function betaMieiEventi_(d) {
  const a = betaRichiedi_(d.token, 0), tz = Session.getScriptTimeZone();
  const ev = betaEventi_().righe.filter(x => x.r[2] !== 'CANCELLATO' && betaEventoMio_(a, x)).slice(-300).reverse();
  return { eventi: ev.map(x => ({ id: x.r[0], tipo: x.r[1], stato: x.r[2], nominativi: String(x.r[3]).split('\n').filter(Boolean), organizzatore: x.r[5], squadra: x.r[6],
    giorno: x.r[7] instanceof Date ? Utilities.formatDate(x.r[7], tz, 'yyyy-MM-dd') : String(x.r[7]).slice(0, 10), tipologia: x.r[8], inserito: x.r[10] instanceof Date ? x.r[10].toISOString() : '',
    modificato: x.r[12] instanceof Date ? x.r[12].toISOString() : '', confermatoDa: x.r[14], modificabile: /^(DA CONFERMARE|DA CONVALIDARE|CONFERMATO)$/.test(x.r[2]), cancellabile: /^DA CON/.test(x.r[2]) })) };
}
function betaEvento_(d) {
  const a = betaRichiedi_(d.token, 0), ev = betaEventi_().righe.find(x => x.r[0] === d.id);
  if (!ev) throw new Error('Evento non trovato');
  if (!betaEventoMio_(a, ev) && !betaPuoConfermare_(a, ev)) throw new Error('🔒 Non è un tuo evento');
  let r = {}; try { r = JSON.parse(ev.r[15] || '{}'); } catch (e) {}
  return { id: ev.r[0], stato: ev.r[2], tipo: ev.r[1], risposte: r, modificabile: /^(DA CONFERMARE|DA CONVALIDARE|CONFERMATO)$/.test(ev.r[2]) };
}
function betaModificaEvento_(d) {
  const a = betaRichiedi_(d.token, 0), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const { sh, righe } = betaEventi_(), ev = righe.find(x => x.r[0] === d.id);
    if (!ev) throw new Error('Evento non trovato');
    if (!betaEventoMio_(a, ev)) throw new Error('🔒 Puoi modificare solo le tue registrazioni');
    // si può modificare anche dopo la conferma: torna DA CONFERMARE e va riconvalidata
    if (!/^(DA CONFERMARE|DA CONVALIDARE|CONFERMATO)$/.test(ev.r[2])) throw new Error('Evento ' + ev.r[2].toLowerCase() + ': non si può più modificare');
    const eraConfermato = ev.r[2] === 'CONFERMATO';
    const fRA = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(BETA_MODULI.registrazione.foglio), rr = betaRighePerId_(fRA, d.id);
    lock.releaseLock();
    // il nominativo non si chiede più nel modulo: se non arriva resta quello della registrazione
    const extraM = { 'ID evento': d.id }, itemsM = betaItemsSchema_('registrazione'), eEl = i => /^\s*elenco personale/i.test(i.titolo || '');
    if (!itemsM.some(i => eEl(i) && String([].concat((d.risposte || {})[i.id] == null ? '' : d.risposte[i.id])[0] || '').trim())) {
      const chi = String(ev.r[3] || '').split('\n')[0].trim(), sede = String(a.comando).toLowerCase().replace(/^(comando|direzione)\s+/, '');
      const itE = itemsM.find(i => eEl(i) && String(i.titolo).toLowerCase().indexOf(sede) >= 0);
      if (chi) extraM[itE ? itE.titolo : 'Elenco personale ' + a.comando] = chi;
    }
    const scritto = betaScriviRisposta_('registrazione', d.risposte || {}, extraM, rr[0] || null);
    lock.waitLock(30000);
    const tsPrimo = ev.r[10] instanceof Date ? ev.r[10] : (scritto.ts instanceof Date ? scritto.ts : new Date());   // ora del primo invio
    betaScriviSemplificata_(tsPrimo, scritto.valori, d.id);
    const info = betaInfoRegistrazione_(scritto.valori, tsPrimo, { piano: null });
    let prima = {}; try { prima = JSON.parse(ev.r[15] || '{}'); } catch (e) {}
    sh.getRange(ev.riga, 4, 1, 1).setValue(info.nomi.join('\n'));
    if (ev.r[1] !== 'collettivo') sh.getRange(ev.riga, 8, 1, 3).setValues([[info.giorno, info.tipologia, info.settore]]);
    sh.getRange(ev.riga, 13).setValue(new Date()); sh.getRange(ev.riga, 16).setValue(JSON.stringify(d.risposte || {}));
    const diff = {}; Object.keys(Object.assign({}, prima, d.risposte)).forEach(k => { if (JSON.stringify(prima[k]) !== JSON.stringify((d.risposte || {})[k])) diff[k] = { prima: prima[k], dopo: (d.risposte || {})[k] }; });
    const nuovoStato = betaAnnoPrecedente_(info.giorno) ? 'DA CONVALIDARE' : 'DA CONFERMARE';
    if (eraConfermato || nuovoStato !== ev.r[2]) { sh.getRange(ev.riga, 3).setValue(nuovoStato); sh.getRange(ev.riga, 14, 1, 2).setValues([['', '']]); }
    betaRegistro_(a, eraConfermato ? 'MODIFICATO (DA RICONVALIDARE)' : 'MODIFICATO', d.id, 'registrazione', diff);
    return { ok: true, id: d.id, riconvalida: eraConfermato };
  } finally { try { lock.releaseLock(); } catch (e) {} }
}
function betaCancellaEvento_(d) {
  const a = betaRichiedi_(d.token, 0), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const { sh, righe } = betaEventi_(), ev = righe.find(x => x.r[0] === d.id);
    if (!ev) throw new Error('Evento non trovato');
    // Super amministratori e Referenti (di Comando, di Direzione, nazionale) cancellano qualsiasi registrazione del loro ambito, anche confermata, con il motivo
    const admin = betaPuoCancellareTutto_(a, ev);
    if (!admin && !betaEventoMio_(a, ev)) throw new Error('🔒 Puoi cancellare solo le tue registrazioni');
    if (ev.r[2] === 'CANCELLATO') throw new Error('Registrazione già cancellata');
    if (!admin && !/^DA CON/.test(ev.r[2])) throw new Error('Evento ' + ev.r[2].toLowerCase() + ': non si può più cancellare');
    if (admin && !betaEventoMio_(a, ev) && !String(d.motivo || '').trim()) throw new Error('Scrivi il motivo della cancellazione');
    const ss = SpreadsheetApp.openById(BETA_DB_ID);
    [BETA_MODULI.registrazione.foglio, 'Registrazione_Attivita_Semplificata', 'BETA_Iscrizioni'].forEach(f => { const x = ss.getSheetByName(f); if (x) betaCancellaRighePerId_(x, d.id); });
    sh.getRange(ev.riga, 3).setValue('CANCELLATO'); sh.getRange(ev.riga, 13).setValue(new Date());
    betaRegistro_(a, 'CANCELLATO', d.id, 'registrazione', (d.motivo ? 'motivo: ' + String(d.motivo).slice(0, 300) + ' · ' : '') + (ev.r[2] === 'CONFERMATO' ? 'era confermata · ' : '') + ev.r[15]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}
// eventi individuali / interventi da confermare per ROP e Funzionario di Settore
// pallino rosso su Area Comando: registrazioni da confermare / convalidare e attestati da scaricare (in cache 5 minuti)
function betaAvvisiComando_(d) {
  const a = betaRichiedi_(d.token, 1), c = CacheService.getScriptCache(), k = 'avc_' + Utilities.base64EncodeWebSafe([a.nome, a.comando, d.ambito || '', a.livello >= BETA_SUPER && d.sedeFittizia || ''].join('|'), Utilities.Charset.UTF_8).slice(0, 200);
  const x = !d.forza && c.get(k); if (x) return JSON.parse(x);
  let dc = 0, at = 0;
  try { dc = (betaDaConfermare_(d).eventi || []).length; } catch (e) {}
  try { at = (betaAttestatiPiani_(d).piani || []).reduce((t, p) => t + (p.daScaricare || 0), 0); } catch (e) {}
  let tr = 0; try { if (a.livello >= 2) tr = betaTrasfElenco_(a, String(a.comando).trim()).ricevute.length; } catch (e) {}   // trasferimenti chiesti da altri Comandi
  let ru = 0; try { if (a.livello >= 2) ru = betaRicRElenco_(a).filter(x => x.mia).length; } catch (e) {}   // ruoli chiesti
  const o = { daConfermare: dc, attestati: at, trasferimenti: tr, ruoli: ru }; c.put(k, JSON.stringify(o), 300); return o;
}
function betaPuoCancellareTutto_(a, ev) {   // Super amministratore, Referente di Comando / Direzione / nazionale (non ROR)
  if (a.livello >= BETA_SUPER) return true;
  if (a.livello < 2 || (a.livello === 3 && !(a.base >= 2))) return false;
  return betaPuoRuoli_(a, String(ev.r[4] || '').trim()) || betaPuoRuoli_(a, String(ev.r[5] || '').trim());
}
function betaEventiComando_(d) {   // registrazioni del Comando (appartenenza o organizzatore) per chi può cancellarle
  const a = betaRichiedi_(d.token, 2), tz = Session.getScriptTimeZone(), q = String(d.q || '').toLowerCase().trim(), inAmb = betaInAmbito_(a, d, d.ambito);
  if (a.livello === 3 && !(a.base >= 2)) throw new Error('🔒 Solo Referenti e Super amministratori');
  const ev = betaEventi_().righe.filter(x => x.r[2] !== 'CANCELLATO' && (inAmb(x.r[4]) || inAmb(x.r[5])) && betaPuoCancellareTutto_(a, x)
    && (!q || [x.r[0], x.r[3], x.r[5], x.r[8], x.r[6]].join(' ').toLowerCase().indexOf(q) >= 0)).slice(-400).reverse();
  return { eventi: ev.map(x => ({ id: x.r[0], tipo: x.r[1], stato: x.r[2], nominativi: String(x.r[3]).split('\n').filter(Boolean), appartenenza: x.r[4], organizzatore: x.r[5], squadra: x.r[6],
    giorno: x.r[7] instanceof Date ? Utilities.formatDate(x.r[7], tz, 'yyyy-MM-dd') : String(x.r[7]).slice(0, 10), tipologia: x.r[8], inseritoDa: x.r[11], codice: x.r[16] })) };
}
// Ambito mostrato negli elenchi (Da confermare, Registrazioni, Attestati): d.ambito = 'comando' | 'direzione' | altro = tutto.
// Restringe soltanto: i permessi li decidono sempre le funzioni betaPuo…; con la sede fittizia (Super) vale il Comando scelto.
function betaInAmbito_(a, d, ambito) {
  const com = String(a.livello >= BETA_SUPER && d.sedeFittizia || a.comando).trim(), memo = {};
  if (ambito === 'comando') return ente => String(ente || '').trim() === com;
  if (ambito !== 'direzione') return () => true;
  // tabella dei Comandi letta una volta sola (betaDirezione_ la rilegge a ogni chiamata)
  try {
    const ss = SpreadsheetApp.openById(BETA_DB_ID), tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), k = tab[0].map(x => String(x).trim()).indexOf('Direzione VVF');
    ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().forEach((r, i) => { if (k >= 0 && tab[i]) memo[String(r[0]).trim()] = String(tab[i][k]).trim(); });
  } catch (e) {}
  const dirDi = e => /^direzione/i.test(e) ? e : /^direzione/i.test(memo[e] || '') ? memo[e] : '', dir = dirDi(com);
  return ente => { const e = String(ente || '').trim(); return !!e && (e === com || (!!dir && dirDi(e) === dir)); };
}
function betaDaConfermare_(d) {
  const a = betaRichiedi_(d.token, 1), tz = Session.getScriptTimeZone();
  const ev = betaEventi_().righe.filter(x => ((x.r[2] === 'DA CONFERMARE' && x.r[1] !== 'collettivo') || x.r[2] === 'DA CONVALIDARE') && betaPuoConfermare_(a, x));
  const conta = {}; ['comando', 'direzione', 'tutti'].forEach(k => { const ok = betaInAmbito_(a, d, k); conta[k] = ev.filter(x => ok(x.r[4])).length; });
  const inAmb = betaInAmbito_(a, d, d.ambito);
  return { conta, eventi: ev.filter(x => inAmb(x.r[4])).map(x => ({ id: x.r[0], tipo: x.r[1], stato: x.r[2], nominativi: String(x.r[3]).split('\n').filter(Boolean), appartenenza: x.r[4], tipologia: x.r[8], settore: x.r[9],
    giorno: x.r[7] instanceof Date ? Utilities.formatDate(x.r[7], tz, 'yyyy-MM-dd') : String(x.r[7]).slice(0, 10), inserito: x.r[10] instanceof Date ? x.r[10].toISOString() : '', inseritoDa: x.r[11] })) };
}
function betaConfermaEventi_(d) {
  const a = betaRichiedi_(d.token, 1), ids = [].concat(d.ids || []), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const { sh, righe } = betaEventi_(); let n = 0; const ora = new Date();
    ids.forEach(id => { const ev = righe.find(x => x.r[0] === id);
      if (!ev || !/^DA CON/.test(ev.r[2]) || !betaPuoConfermare_(a, ev)) return;
      const conv = ev.r[2] === 'DA CONVALIDARE';
      sh.getRange(ev.riga, 3).setValue('CONFERMATO'); sh.getRange(ev.riga, 14, 1, 2).setValues([[ora, a.nome]]); n++;
      betaRegistro_(a, conv ? 'CONVALIDATO' : 'CONFERMATO', id, 'registrazione', conv ? 'convalida (data dell\'anno precedente)' : 'conferma individuale'); });
    return { confermati: n };
  } finally { lock.releaseLock(); }
}
// conferma collettiva dei presenti di un addestramento (IC): tutti gli eventi registrati a quel piano
function betaConfermaPresentiPiano_(chi, p) {
  const { sh, righe } = betaEventi_(), ora = new Date(), nT = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const g = String(p.giorno || p.inizio || '').slice(0, 10), tz = Session.getScriptTimeZone();
  const gg = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').slice(0, 10);
  let n = 0; const ids = [];
  righe.forEach(ev => {
    if (ev.r[1] !== 'collettivo' || ev.r[2] !== 'DA CONFERMARE') return;
    const stesso = (p.uid && ev.r[17] === p.uid) || (p.codice && ev.r[16] === p.codice) || (nT(ev.r[5]) === nT(p.comando) && nT(ev.r[6]) === nT(p.squadra) && gg(ev.r[7]) === g && (!p.tipologia || !ev.r[8] || nT(ev.r[8]) === nT(p.tipologia)));
    if (!stesso) return;
    sh.getRange(ev.riga, 3).setValue('CONFERMATO'); sh.getRange(ev.riga, 14, 1, 2).setValues([[ora, chi.nome]]); n++; ids.push(ev.r[0]);
  });
  if (n) betaRegistro_(chi, 'CONFERMATO', ids.join(' '), 'registrazione', 'conferma collettiva dei presenti: ' + [p.comando, g, p.squadra, p.tipologia].join(' · '));
  if (n) try { betaReintegroDaPiano_(chi, p, righe.filter(ev => ids.indexOf(ev.r[0]) >= 0)); } catch (e) { Logger.log('Reintegro: ' + e); }
  return { confermati: n, ids };
}
// ================= IDONEITÀ: date dell'anno precedente, non idoneo che resta, reintegro operativo =================
function betaAnnoPrecedente_(giorno) {   // una data dell'anno precedente (o prima) va convalidata da ROP / ROR
  const a = Number(String(giorno instanceof Date ? Utilities.formatDate(giorno, Session.getScriptTimeZone(), 'yyyy') : giorno || '').slice(0, 4));
  const oggi = new Date(), anno = oggi.getFullYear();
  if (oggi.getMonth() === 0 && a === anno - 1) return false;   // gennaio è libero per chiudere l'anno appena finito
  return a > 1900 && a < anno;
}
const BETA_NONIDO_COL = ['Nome', 'Comando', 'Corso', 'Dal', 'Impostato da', 'Stato', 'Tolto il', 'Tolto da', 'Motivo', 'Note'];
function betaFoglioNonIdonei_() { return betaFoglio_('BETA_Non_Idonei', BETA_NONIDO_COL); }
function betaNonIdonei_(comando) {   // non idonei attivi (Stato = ATTIVO) di un Comando
  const sh = betaFoglioNonIdonei_(); if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, BETA_NONIDO_COL.length).getDisplayValues().map((r, i) => ({ riga: i + 2, nome: r[0], comando: r[1], corso: r[2], dal: r[3], da: r[4], stato: r[5], motivo: r[8] }))
    .filter(x => x.stato === 'ATTIVO' && (!comando || String(x.comando).trim() === String(comando).trim()));
}
function betaPuoNonIdoneo_(a, comando) {   // da ROP in su, sul proprio Comando (o la struttura di Comando / Direzione)
  if (a.livello >= BETA_SUPER || betaPuoRuoli_(a, comando)) return true;
  return a.livello >= 1 && String(a.comando).trim() === String(comando).trim() || betaPuoQuiescenza_(a, comando);
}
function betaNonIdoneo_(d) {
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || a.comando).trim();
  if (!betaPuoNonIdoneo_(a, comando)) throw new Error('🔒 Il non idoneo lo imposta o lo toglie solo da ROP in su del Comando');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglioNonIdonei_(), nome = String(d.nome || '').trim(), corso = String(d.corso || '').trim();
    if (d.azione === 'elenco') return { nonIdonei: betaNonIdonei_(comando) };
    if (!nome || !corso) throw new Error('Indica persona e corso');
    const att = betaNonIdonei_(comando).filter(x => x.nome === nome && x.corso === corso);
    if (d.azione === 'imposta') {
      if (att.length) return { ok: true, gia: true };
      sh.appendRow([nome, comando, corso, new Date(), a.nome, 'ATTIVO', '', '', String(d.motivo || '').slice(0, 300), '']);
      betaRegistro_(a, 'NON IDONEO', '', 'idoneita', nome + ' · ' + corso + (d.motivo ? ' · ' + d.motivo : ''));
    } else {
      att.forEach(x => sh.getRange(x.riga, 6, 1, 3).setValues([['TOLTO', new Date(), a.nome]]));
      if (d.motivo) att.forEach(x => sh.getRange(x.riga, 10).setValue(String(d.motivo).slice(0, 300)));
      betaRegistro_(a, 'NON IDONEO TOLTO', '', 'idoneita', nome + ' · ' + corso + (d.motivo ? ' · ' + d.motivo : ''));
    }
    return { ok: true, nonIdonei: betaNonIdonei_(comando) };
  } finally { lock.releaseLock(); }
}
// piano con la spunta "Reintegro operativo": i presenti confermati che erano non idonei in quel corso tornano idonei
function betaReintegroDaPiano_(chi, p, eventi) {
  const x = betaRigheBozze_().righe.find(x => x.r[0] === p.codice || (p.uid && x.r[16] === p.uid)); if (!x) return 0;
  let ris = {}; try { ris = JSON.parse(x.r[11] || '{}'); } catch (e) {}
  if (!Object.keys(ris).some(k => /^x_reintegro/.test(k) && ris[k] && String(ris[k]).length)) return 0;
  const corso = String(x.r[7] || p.tipologia || '').trim().toLowerCase(), sh = betaFoglioNonIdonei_(); let n = 0;
  const nomi = {}; eventi.forEach(ev => String(ev.r[3]).split('\n').forEach(z => { if (z.trim()) nomi[betaNomeDi_(z)] = 1; }));
  betaNonIdonei_('').forEach(ni => { if (nomi[betaNomeDi_(ni.nome)] && String(ni.corso).trim().toLowerCase() === corso) {
    sh.getRange(ni.riga, 6, 1, 5).setValues([['TOLTO', new Date(), chi.nome, sh.getRange(ni.riga, 9).getValue(), 'Reintegro operativo ' + (p.codice || '')]]); n++;
    betaRegistro_(chi, 'REINTEGRO OPERATIVO', p.codice || '', 'idoneita', ni.nome + ' · ' + ni.corso); } });
  return n;
}
// ================= REFERENTE DI TURNO: vede il personale del proprio turno nel proprio Comando =================
const BETA_REFTURNO_COL = ['Nome', 'Comando', 'Settori', 'Stato', 'Nominato il', 'Nominato da', 'Turno'];
function betaFoglioRefTurno_() {
  const sh = betaFoglio_('BETA_Referenti_Turno', BETA_REFTURNO_COL);
  if (sh.getMaxColumns() < BETA_REFTURNO_COL.length) sh.insertColumnsAfter(sh.getMaxColumns(), BETA_REFTURNO_COL.length - sh.getMaxColumns());
  if (sh.getRange(1, 7).getValue() !== 'Turno') sh.getRange(1, 7).setValue('Turno').setFontWeight('bold');
  return sh;
}
function betaRigheRefTurno_(sh) { return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, BETA_REFTURNO_COL.length).getDisplayValues(); }
function betaTurniRefComando_(comando) {   // nome → turno di riferimento (A, B, C, D)
  const o = {}; betaRigheRefTurno_(betaFoglioRefTurno_()).forEach(r => { if (String(r[1]).trim() === comando) o[String(r[0]).trim()] = r[3] === 'ATTIVO' ? r[6] || '' : null; });
  Object.keys(o).forEach(k => { if (o[k] === null) delete o[k]; }); return o;
}
function betaRefTurno_(nome, comando) {   // { settori } se è Referente di turno attivo, altrimenti null
  const sh = betaFoglioRefTurno_(); if (sh.getLastRow() < 2) return null;
  const v = betaRigheRefTurno_(sh);
  for (let i = v.length - 1; i >= 0; i--) if (String(v[i][0]).trim() === String(nome).trim() && String(v[i][1]).trim() === String(comando).trim()) return v[i][3] === 'ATTIVO' ? { settori: v[i][2], turno: v[i][6] || '' } : null;
  return null;
}
function betaRefTurnoImposta_(d) {   // nomina / toglie (Referente di Comando in su)
  const a = betaRichiedi_(d.token, 2), comando = String(d.comando || a.comando).trim();
  if (!betaPuoRuoli_(a, comando)) throw new Error('🔒 Il Referente di turno lo nomina il Referente di Comando');
  betaFoglioRefTurno_().appendRow([String(d.nome).trim(), comando, String(d.settori || '').slice(0, 200), d.attivo ? 'ATTIVO' : 'TOLTO', new Date(), a.nome, /^[A-D]$/.test(String(d.turno || '')) ? String(d.turno) : '']);
  betaRegistro_(a, d.attivo ? 'REFERENTE DI TURNO' : 'REFERENTE DI TURNO TOLTO', '', 'personale', d.nome + ' · ' + comando);
  return { ok: true, refTurno: betaRefTurniComando_(comando), refTurnoTurni: betaTurniRefComando_(comando) };
}
function betaRefTurnoSettore_(d) {   // dalla Gestione ruoli: aggiunge o toglie un settore al Referente di turno
  const a = betaRichiedi_(d.token, 2), comando = String(d.comando || a.comando).trim(), nome = String(d.nome || '').trim(), st = String(d.settore || '').trim();
  if (!betaPuoRuoli_(a, comando)) throw new Error('🔒 Il Referente di turno lo nomina il Referente di Comando');
  if (!nome || !st) throw new Error('Indica persona e settore');
  const cur = String(betaRefTurniComando_(comando)[nome] || '').split(',').map(x => x.trim()).filter(x => x && x !== 'tutti');
  const nuovi = d.azione === 'rimuovi' ? cur.filter(x => x !== st) : [...new Set(cur.concat([st]))];
  const turno = /^[A-D]$/.test(String(d.turno || '')) ? String(d.turno) : (betaTurniRefComando_(comando)[nome] || '');
  if (d.azione !== 'rimuovi' && !turno) throw new Error('Indica il turno di riferimento (A, B, C, D)');
  betaFoglioRefTurno_().appendRow([nome, comando, nuovi.join(', '), nuovi.length ? 'ATTIVO' : 'TOLTO', new Date(), a.nome, turno]);
  betaRegistro_(a, d.azione === 'rimuovi' ? 'REFERENTE DI TURNO TOLTO' : 'REFERENTE DI TURNO', '', 'personale', nome + ' · ' + comando + ' · ' + st);
  return { ok: true, refTurno: betaRefTurniComando_(comando), refTurnoTurni: betaTurniRefComando_(comando) };
}
function betaRefTurniComando_(comando) {
  const sh = betaFoglioRefTurno_(), o = {}; if (sh.getLastRow() < 2) return o;
  betaRigheRefTurno_(sh).forEach(r => { if (String(r[1]).trim() === comando) o[String(r[0]).trim()] = r[3] === 'ATTIVO' ? (r[2] || 'tutti') : null; });
  Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; }); return o;
}
function betaMioTurno_(d) {   // il personale del turno del Referente di turno (solo consultazione)
  const a = betaRichiedi_(d.token, 0), rt = betaRefTurno_(a.nome, a.comando);
  if (!rt) throw new Error('🔒 Solo per i Referenti di turno');
  const turni = {}; try { betaFoglioProfili_().getDataRange().getDisplayValues().slice(1).forEach(r => { if (String(r[1]).trim() === String(a.comando).trim()) turni[String(r[0]).trim()] = [r[2], r[3]]; }); } catch (e) {}
  const mio = rt.turno || (turni[a.nome] && turni[a.nome][0]); if (!mio) throw new Error('Manca il turno di riferimento: chiedilo al Referente di Comando (Gestione ruoli)');
  const g = (betaPersone_().comandi || []).find(x => x.comando === a.comando);
  // settore per settore: solo chi ha almeno un corso dei settori del Referente
  const settori = String(rt.settori || '').split(',').map(x => x.trim()).filter(x => x && x !== 'tutti');
  let settoriDi = null;
  if (settori.length) {
    const tps = betaTipologiePerSettore_(), sett = {}; Object.keys(tps).forEach(k => tps[k].forEach(t => sett[String(t).replace(/\s+/g, ' ').trim().toLowerCase()] = k));
    const el = {}; try { betaElenco_('Elenco_Filtrato').slice(1).forEach(r => {
      if (String(r[2]).trim() === String(a.comando).trim()) el[String(r[1]).split(' - ')[0].trim()] = betaDividiCorsi_(r[6]).map(c => sett[c.replace(/\s+/g, ' ').trim().toLowerCase()]).filter(Boolean); }); } catch (e) {}
    settoriDi = n => el[n] || [];
  }
  const persone = (g ? g.persone : []).filter(p => turni[p[0]] && turni[p[0]][0] === mio && p[4] !== 'Q' && (!settoriDi || settoriDi(p[0]).some(x => settori.indexOf(x) >= 0)))
    .map(p => ({ nome: p[0], qual: p[1], cf: p[2] ? String(p[2]).split(' - ').pop() : '', salto: turni[p[0]][1] || '', settori: settoriDi ? [...new Set(settoriDi(p[0]))] : [] }));
  return { comando: a.comando, turno: mio, settori: settori.join(', ') || 'tutti', persone, nonIdonei: betaNonIdonei_(a.comando).filter(x => persone.some(p => p.nome === x.nome)) };
}
function betaConfermaPresenti_(d) {
  const a = betaRichiedi_(d.token, 0), p = d.piano || {};
  // il Responsabile Addestramento di quel piano, oppure chi ha un livello sul Comando organizzatore
  let ok = a.livello >= 1 && (betaPuoRuoli_(a, p.comando) || String(a.comando).trim() === String(p.comando).trim());
  if (!ok) { try { ok = (betaDatiPdf_(p.comando, p.squadra, [String(p.inizio || p.giorno || '').slice(0, 10)], p.tipologia).personale || [])
      .some(x => /responsabile addestramento/i.test(x.funzione) && betaNomeDi_(x.nome) === betaNomeDi_(a.nome)); } catch (e) {} }
  if (!ok) throw new Error('🔒 Solo il Responsabile Addestramento (IC) o la struttura del Comando possono confermare i presenti');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return betaConfermaPresentiPiano_(a, p); } finally { lock.releaseLock(); }
}

// ---- ATTESTATI per gli ALTRI ENTI: li scaricano ROP e Funzionario di Settore (o la struttura) e li fa firmare
//      al Comandante Provinciale (piani del Comando) o al Comandante Regionale (piani della Direzione)
function betaPuoAttestati_(a, ente, settore) {
  if (a.livello >= 2 && betaPuoRuoli_(a, ente)) return true;
  return (betaRuoliUtente_(a) || []).some(r => /funzionario di settore|responsabile operativo (provinciale|regionale)/i.test(r.ruolo) && String(r.ambito || '').trim() === String(ente).trim() && betaSettOk_(r.settore, settore));
}
function betaAttestatiPiani_(d) {
  const a = betaRichiedi_(d.token, 1), tz = Session.getScriptTimeZone(), da = new Date(Date.now() - 400 * 864e5);
  const { righe } = betaRigheBozze_(), cache = {}, inAmb = betaInAmbito_(a, d, d.ambito);
  const ok = (ente, tip) => { const k = ente + '|' + tip; if (!(k in cache)) cache[k] = inAmb(ente) && betaPuoAttestati_(a, ente, betaSettoreRuolo_(tip)); return cache[k]; };
  const piani = righe.filter(x => x.r[4] === 'piano' && x.r[3] === 'CONCLUSO' && x.r[8] && new Date(x.r[8]) >= da && ok(String(x.r[5]).trim(), x.r[7]))
    .map(x => { let r = {}; try { r = JSON.parse(x.r[11] || '{}'); } catch (e) {}
      return { corso: String(r[Object.keys(r).find(k => /^x_corso/.test(k))] || ''), codice: x.r[0], uid: String(x.r[16] || ''), comando: x.r[5], squadra: x.r[6], tipologia: x.r[7], inizio: x.r[8] instanceof Date ? Utilities.formatDate(x.r[8], tz, "yyyy-MM-dd'T'HH:mm") : String(x.r[8]) }; })
    .sort((p, q) => String(q.inizio).localeCompare(String(p.inizio)));
  // da scaricare: partecipanti di altri enti registrati dalla beta e non ancora scaricati
  const fatti = betaAttestatiFatti_(), ev = betaEventi_().righe.filter(x => x.r[1] === 'collettivo' && x.r[2] !== 'CANCELLATO' && x.r[4] && !/^(comando|direzione)/i.test(String(x.r[4]).trim()));
  piani.forEach(p => { p.daScaricare = ev.filter(x => ((p.uid && x.r[17] === p.uid) || x.r[16] === p.codice) && !String(x.r[3]).split('\n').every(n => fatti[p.codice + '|' + betaNomeDi_(n)])).length; });
  // prima quelli con attestati da scaricare: il numero del pallino rosso e l'elenco coincidono sempre
  return { piani: piani.filter(p => p.daScaricare).concat(piani.filter(p => !p.daScaricare)).slice(0, 200) };
}
function betaAttestatiFatti_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Attestati'), o = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(r => o[r[1] + '|' + betaNomeDi_(r[2])] = r[0]);
  return o;
}
function betaAttestatiScaricati_(d) {
  const a = betaRichiedi_(d.token, 1), p = d.piano || {};
  if (!betaPuoAttestati_(a, String(p.comando).trim(), betaSettoreRuolo_(p.tipologia))) throw new Error('🔒 Non autorizzato');
  const sh = betaFoglio_('BETA_Attestati', ['Scaricato', 'Codice addestramento', 'Nominativo', 'ID evento', 'Scaricato da']), ora = new Date();
  (d.persone || []).forEach(x => sh.appendRow([ora, p.codice, x.nome, x.id || '', a.nome]));
  const rq = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Attestati_Richieste');
  if (rq && rq.getLastRow() > 1) { const ids = (d.persone || []).map(x => x.id).filter(Boolean), v = rq.getRange(2, 2, rq.getLastRow() - 1, 1).getValues();
    v.forEach((r, i) => { if (ids.indexOf(r[0]) >= 0) rq.getRange(i + 2, 6, 1, 2).setValues([['IN FIRMA', ora]]); }); }
  betaRegistro_(a, 'ATTESTATI SCARICATI', p.codice, 'piano', (d.persone || []).map(x => x.nome).join(', '));
  return { ok: true };
}
// partecipanti di altri enti di un piano, con ID evento (per l'attestato)
function betaAttestatiPersone_(d) {
  const a = betaRichiedi_(d.token, 1), p = d.piano || {};
  if (!betaPuoAttestati_(a, String(p.comando).trim(), betaSettoreRuolo_(p.tipologia))) throw new Error('🔒 Gli attestati li scaricano ROP e Funzionario di Settore del Comando organizzatore');
  const giorno = String(p.inizio || '').slice(0, 10), pers = betaDatiPdf_(p.comando, p.squadra, [giorno], p.tipologia).personale || [];
  const ev = betaEventi_().righe.filter(x => x.r[1] === 'collettivo' && x.r[2] !== 'CANCELLATO' && ((p.uid && x.r[17] === p.uid) || x.r[16] === p.codice || (String(x.r[5]).trim() === String(p.comando).trim() && String(x.r[6]).trim() === String(p.squadra || '').trim())));
  const idDi = n => { const e = ev.find(x => String(x.r[3]).split('\n').some(y => betaNomeDi_(y) === betaNomeDi_(n))); return e ? { id: e.r[0], stato: e.r[2] } : { id: '', stato: '' }; };
  const fatti = betaAttestatiFatti_(), ric = betaAttestatiRichieste_();
  return { persone: pers.filter(x => x.comando && !/^(comando|direzione)/i.test(String(x.comando).trim()))
    .map(x => Object.assign({ nome: x.nome, qual: x.qual || '', ente: x.comando, funzione: x.funzione || '', scaricato: fatti[p.codice + '|' + betaNomeDi_(x.nome)] || null }, idDi(x.nome))).map(x => Object.assign(x, { richiesto: !!(x.id && ric[x.id]) })) };
}

// ---- UTENTI ESTERNI (altri enti): richiesta del proprio attestato di presenza (iter di firma: da completare)
// Stati: RICHIESTO → (scaricato da ROP/Funzionario) IN FIRMA → [futuro: FIRMATO, INVIATO]
function betaAttestatiRichieste_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Attestati_Richieste'), o = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach(r => o[r[1]] = { richiesto: r[0], stato: r[5] });
  return o;
}
function betaMieiAttestati_(d) {
  const a = betaRichiedi_(d.token, 0), tz = Session.getScriptTimeZone(), ric = betaAttestatiRichieste_(), fatti = betaAttestatiFatti_();
  const ev = betaEventi_().righe.filter(x => x.r[1] === 'collettivo' && x.r[2] !== 'CANCELLATO' && betaEventoMio_(a, x)).reverse();
  return { eventi: ev.map(x => { const scar = fatti[x.r[16] + '|' + betaNomeDi_(a.nome)], q = ric[x.r[0]];
    return { id: x.r[0], stato: x.r[2], organizzatore: x.r[5], squadra: x.r[6], tipologia: x.r[8], codice: x.r[16],
      giorno: x.r[7] instanceof Date ? Utilities.formatDate(x.r[7], tz, 'yyyy-MM-dd') : String(x.r[7]).slice(0, 10),
      attestato: scar ? 'IN FIRMA' : q ? q.stato : '', richiesto: q && q.richiesto instanceof Date ? q.richiesto.toISOString() : '' }; }) };
}
function betaRichiediAttestato_(d) {
  const a = betaRichiedi_(d.token, 0), ev = betaEventi_().righe.find(x => x.r[0] === d.id);
  if (!ev || !betaEventoMio_(a, ev)) throw new Error('Evento non trovato tra le tue presenze');
  if (ev.r[1] !== 'collettivo') throw new Error('L\'attestato si richiede per gli addestramenti collettivi');
  if (ev.r[2] !== 'CONFERMATO') throw new Error('La presenza non è ancora confermata dal Responsabile Addestramento');
  if (betaAttestatiRichieste_()[d.id]) return { ok: true, gia: true };
  betaFoglio_('BETA_Attestati_Richieste', ['Richiesto', 'ID evento', 'Nominativo', 'Ente', 'Codice addestramento', 'Stato', 'Aggiornato', 'Note'])
    .appendRow([new Date(), d.id, a.nome, a.comando, ev.r[16], 'RICHIESTO', new Date(), '']);
  betaRegistro_(a, 'ATTESTATO RICHIESTO', d.id, 'registrazione', ev.r[16]);
  return { ok: true };
}
function betaInvia_(d) {
  const cfg = BETA_MODULI[d.m]; if (!cfg) throw new Error('Modulo sconosciuto: ' + d.m);
  const risposte = d.risposte || {}, items = betaItemsSchema_(d.m);
  const trova = re => items.find(i => re.test(i.titolo || ''));

  // squadra senza doppioni anche quando il piano si invia senza pianificazione salvata
  if (d.m === 'piano' && !d.bozzaId && d.meta && d.meta.comando && d.meta.inizio) {
    const itS = trova(/^\s*squadra\s*$/i);
    if (itS) {
      const lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        const amm = itS.scelte ? itS.scelte.map(c => c.v) : null;
        const sq = betaSquadraLibera_(d.meta.comando, d.meta.inizio, null, risposte[itS.id], amm, d.meta.tipologia, betaGiorniDi_(d.meta.inizio, risposte));
        if (sq) { risposte[itS.id] = sq; d.meta.squadra = sq; }
      } finally { lock.releaseLock(); }
    }
  }

  // COLLAUDO: Piano delle Operazioni sempre "Test"
  if (d.m === 'piano' && BETA_SOLO_TEST) {
    const comp = trova(/^\s*compilazione\s*$/i);
    if (comp) risposte[comp.id] = 'Test';
    const mailTest = trova(/destinatario.*test/i);
    if (mailTest && !String(risposte[mailTest.id] || '').includes('@'))
      throw new Error('Beta in collaudo: serve l\'indirizzo e-mail di test ("' + mailTest.titolo + '")');
  }
  // registrazione a un piano (Partecipa): la domanda "Che cosa vuoi fare?" non si mostra, ma il foglio la vuole.
  // Senza "2a - CONFERMA presenza…" PERSONALE_OGGI non conta la persona: Real_Time_Map e FireOps davano 0 presenti
  if (d.m === 'registrazione' && d.piano) {
    const itC = trova(/^\s*che cosa vuoi fare\?*\s*$/i);
    if (itC && !String(risposte[itC.id] || '').trim()) {
      const sc = (itC.scelte || []).map(c => c.v).find(v => /^\s*2a\b/i.test(v));
      risposte[itC.id] = sc || BETA_COSA_COLLETTIVO;
    }
  }
  const titoli = {}; items.forEach(i => titoli[i.id] = i.titolo);
  const chi = betaSessione_(d.token) || { nome: '', comando: '' };
  if (d.m === 'profilazione') {   // una persona, un solo Comando: niente registrazioni doppie
    const val = re => { const it = items.find(i => re.test(i.titolo || '') && String([].concat(risposte[i.id] == null ? '' : risposte[i.id])[0] || '').trim()); return it ? String([].concat(risposte[it.id])[0]).trim() : ''; };
    const lockP = LockService.getScriptLock(); lockP.waitLock(20000);
    try { betaControllaDoppia_(chi, { cf: val(/codice\s*fiscale/i), nome: (val(/^\s*cognome\s*$/i) + ' ' + val(/^\s*nome\s*$/i)).trim(), ente: val(/amministrazione\s*\/\s*ente/i), comando: val(/direzione\s*\/\s*comando appartenenza|comando\s*\/\s*direzione appartenenza/i) }); }
    finally { lockP.releaseLock(); }
  }
  // SEDE FITTIZIA (solo Super amministratori): si registra "come se" fosse in un altro Comando; resta sempre segnato
  const fitt = d.sedeFittizia && chi.livello >= BETA_SUPER ? String(d.sedeFittizia) : '';
  const chiNome = chi.nome + (fitt ? ' [SEDE FITTIZIA: ' + fitt + ' · reale: ' + chi.comando + ']' : '');
  // a un addestramento ci si registra SOLO nel giorno (o nei giorni) in cui si svolge; prima si può solo consultare.
  // Fa eccezione chi aggiunge un partecipante dal piano (Responsabile, in pianificazione o compilazione)
  if (d.m === 'registrazione' && d.piano && !d.perAltri) {
    const oggi = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    if (betaGiorniPiano_(d.piano).indexOf(oggi) < 0) throw new Error('📅 Ci si registra solo il giorno dell\'addestramento: prima puoi consultare il piano, il documento e la mappa');
  }
  // niente doppioni: chi è già registrato a questo addestramento (anche aggiunto da chi l'ha pianificato) non si registra di nuovo
  if (d.m === 'registrazione' && d.piano) {
    const per = d.perAltri && d.persona && d.persona.nome ? d.persona.nome : chi.nome;
    const oggiG = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), gg = betaGiorniPiano_(d.piano);
    if (per && betaGiaRegistrato_(per, d.piano.comando, d.piano.squadra, gg.indexOf(oggiG) >= 0 ? oggiG : gg[0], d.piano.tipologia))
      throw new Error(d.perAltri ? 'GIÀ REGISTRATO: ' + per + ' è già registrato a questo addestramento' : 'GIÀ REGISTRATO: Sei già registrato a questo addestramento (forse ti ha aggiunto chi l\'ha pianificato). Non serve registrarti di nuovo.');
  }
  // registrazione a un piano di Test: l'evento è di Test anche lui (ID "TEST-EV-…"), così si distingue da quelle vere
  const idEvento = d.m === 'registrazione' ? (betaRegTest_(d) ? 'TEST-' : '') + betaNuovoIdEvento_() : '';
  const extraReg = idEvento ? { 'ID evento': idEvento } : null;
  // registrazione: il nominativo ("Nome - CF") si scrive sempre. Gli elenchi del modulo possono non contenere la persona
  // (sono una copia del vecchio Modulo Google): senza nominativo la presenza non si vedeva tra i partecipanti.
  if (d.m === 'registrazione') {
    const gia = Object.keys(risposte).some(id => /^elenco personale/i.test(titoli[id] || '') && String([].concat(risposte[id])[0] || '').trim());
    if (!gia) {
      const per = d.persona && d.persona.nome ? d.persona : chi, chiave = betaChiaveNominativo_(per.nome, per.comando, per.k || chi.k || '');
      if (chiave) {
        const itE = items.find(i => /^elenco personale/i.test(i.titolo || '') && String(i.titolo).toLowerCase().indexOf(String(per.comando).toLowerCase().replace(/^(comando|direzione)\s+/, '')) >= 0);
        extraReg[itE ? itE.titolo : 'Elenco personale ' + per.comando] = chiave;
      }
    }
  }
  const scritto = betaScriviRisposta_(d.m, risposte, extraReg), ts = scritto.ts;
  if (d.m === 'profilazione') { SpreadsheetApp.flush(); betaPersoneSvuota_(); }   // nuovo registrato o dati corretti: l'elenco si rilegge subito
  let avviso = '';
  if (d.m === 'registrazione') { try { betaScriviSemplificata_(ts, scritto.valori, idEvento); } catch (e) { Logger.log('Semplificata non scritta: ' + e); avviso = 'Registrazione salvata, ma non nel foglio semplificato (' + e.message + '): avvisa l\'amministratore'; } }

  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    // ogni invio dalla beta lascia una riga in BETA_Pianificazioni (anche senza pianificazione),
    // così restano salvati i campi in più (punti di ritrovo) e l'ora di invio
    let id = d.bozzaId || null;
    if (cfg.bozze) {
      const { sh, righe } = betaRigheBozze_();
      let x = id ? righe.find(x => x.r[0] === id) : null;
      if (!x) {
        id = betaSalvaBozzaSenzaLock_(d, 'CONCLUSO');
        x = betaRigheBozze_().righe.find(x => x.r[0] === id);
      }
      sh.getRange(x.riga, 3, 1, 2).setValues([[new Date(), 'CONCLUSO']]);
      sh.getRange(x.riga, 12, 1, 2).setValues([[JSON.stringify(risposte), ts]]);
      sh.getRange(x.riga, 15).setValue(JSON.stringify(betaSoloExtra_(risposte)));
    }
    // registrazione a un addestramento: si annota anche la tipologia (le registrazioni del Modulo non la hanno),
    // così report e PDF distinguono squadre con la stessa lettera ma tipologia diversa. I dati vecchi restano abbinati come prima.
    if (d.m === 'registrazione' && d.piano && d.piano.tipologia) {
      const nomi = Object.keys(scritto.valori).filter(t => /^elenco personale/i.test(t)).map(t => String([].concat(scritto.valori[t])[0] || '').trim()).filter(Boolean);
      const g = String(d.piano.inizio || '').slice(0, 10);
      if (nomi.length) betaFoglio_('BETA_Iscrizioni', ['Data', 'Nominativo', 'Comando organizzatore', 'Squadra', 'Giorno', 'Tipologia', 'Codice addestramento'])
        .appendRow([ts, nomi[0], d.piano.comando || '', d.piano.squadra || '', g, d.piano.tipologia, d.piano.codice || '', idEvento]);
      const fi = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Iscrizioni'); if (fi.getRange(1, 8).getValue() !== 'ID evento') fi.getRange(1, 8).setValue('ID evento');
    }
    if (idEvento && d.m === 'registrazione' && d.piano && !Object.keys(risposte).some(k => /^x_basico/.test(k))) {
      // registrazione a un piano con la spunta «conta anche nel SAF Basico»: la spunta passa all'evento (i report la leggono da lì)
      try { const x = betaRigheBozze_().righe.find(x => x.r[0] === d.piano.codice || (d.piano.uid && x.r[16] === d.piano.uid));
        if (x) { const rp = JSON.parse(x.r[11] || '{}'); const k = Object.keys(rp).find(k => /^x_basico/.test(k) && [].concat(rp[k]).join('').trim()); if (k) risposte.x_basico = rp[k]; } } catch (e) { Logger.log('Spunta Basico: ' + e); }
    }
    if (idEvento) {
      const info = betaInfoRegistrazione_(scritto.valori, ts, d);
      betaFoglioEventi_().appendRow([idEvento, info.tipo, betaAnnoPrecedente_(info.giorno) ? 'DA CONVALIDARE' : 'DA CONFERMARE', info.nomi.join('\n'), info.appartenenza, info.organizzatore, info.squadra, info.giorno, info.tipologia, info.settore,
        ts, chiNome, '', '', '', JSON.stringify(risposte), d.piano && d.piano.codice || '', d.piano && d.piano.uid || '']);
      betaRegistro_(chi, fitt ? 'INSERITO (SEDE FITTIZIA ' + fitt + ')' : 'INSERITO', idEvento, 'registrazione', info);
    } else betaRegistro_(chi, fitt ? 'INSERITO (SEDE FITTIZIA ' + fitt + ')' : 'INSERITO', id || '', d.m, d.m === 'piano' ? (d.meta || {}) : '');
    Logger.log('Inviato modulo ' + d.m + (d.bozzaId ? ' (bozza ' + d.bozzaId + ')' : '') + ' alle ' + ts);
    var esito = { inviata: ts.toISOString(), id, idEvento, foglio: cfg.foglio, riga: scritto.riga, avviso, test: d.m === 'piano' && BETA_SOLO_TEST };
  } finally { lock.releaseLock(); }
  if (d.m === 'piano' && d.meta) {   // conferma collettiva dei presenti: l'IC li ha confermati prima dell'invio
    try { const l2 = LockService.getScriptLock(); l2.waitLock(30000);
      try { const bz = d.bozzaId ? betaRigheBozze_().righe.find(x => x.r[0] === esito.id || x.r[0] === d.bozzaId) : null;
        esito.confermati = betaConfermaPresentiPiano_(chi, { comando: d.meta.comando, squadra: d.meta.squadra, inizio: d.meta.inizio, tipologia: d.meta.tipologia, codice: esito.id, uid: bz ? String(bz.r[16] || '') : '' }).confermati; }
      finally { l2.releaseLock(); } } catch (e) { Logger.log('Conferma presenti: ' + e); }
  }
  if (d.m === 'piano') {   // PDF della pagina: archivio e mail (fuori dal lock: può richiedere qualche secondo)
    try { esito.invio = betaInviaPdfPiano_(d, ts, esito.id); if (esito.invio.avviso) esito.avviso = esito.invio.avviso;
      if (esito.invio.file && esito.id) { const { sh, righe } = betaRigheBozze_(), x = righe.find(x => x.r[0] === esito.id);
        if (sh.getRange(1, 16).getValue() !== 'PDF') sh.getRange(1, 16).setValue('PDF').setFontWeight('bold');
        if (x) sh.getRange(x.riga, 16).setValue(esito.invio.file); } }
    catch (e) { Logger.log('PDF/mail del piano: ' + (e && e.stack || e)); esito.avviso = 'Piano registrato, ma PDF o mail non partiti: ' + e.message; }
  }
  return esito;
}

// "2026-12-03T08:00" o "2026-12-03" → Date nel fuso del progetto (Europe/Rome)
function betaData_(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) throw new Error('data non valida: ' + s);
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}


// ================= ACCESSO: Comando di appartenenza e nominativo =================
// Da Elenco_Filtrato: per ogni Comando i nominativi con qualifica (niente CF, e-mail, cellulare).
// codice fiscale con carattere di controllo corretto (per scartare le righe doppie con errori di battitura)
function betaCfValido_(cf) {
  cf = String(cf || '').trim().toUpperCase(); if (!/^[A-Z]{6}[\dLMNP-V]{2}[ABCDEHLMPRST][\dLMNP-V]{2}[A-Z][\dLMNP-V]{3}[A-Z]$/.test(cf)) return false;
  const disp = { 0: 1, 1: 0, 2: 5, 3: 7, 4: 9, 5: 13, 6: 15, 7: 17, 8: 19, 9: 21, A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23 };
  const pari = c => /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
  let t = 0; for (let i = 0; i < 15; i++) t += i % 2 === 0 ? disp[cf[i]] : pari(cf[i]);
  return String.fromCharCode(65 + t % 26) === cf[15];
}
let BETA_PERSONE_MEM = null;
// ================= ELENCO DEL PERSONALE, letto direttamente da Profilazione =================
// Stesso risultato delle formule di Elenco_Filtrato ed Elenco_Filtrato_NONVVF (che restano per gli altri fogli), ma senza aspettarne
// il ricalcolo: chi si registra c'è subito. Verificato il 23/12/2026 sui dati veri: elenchi identici, nello stesso ordine.
function betaPropria_(s) { return String(s).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (x, a, b) => a + b.toUpperCase()); }   // come PROPER()
function betaCalcolaElenchi_(righe, tempi) {   // righe = Profilazione A:K senza intestazione, tempi = millisecondi della colonna A
  const nomi = righe.map(r => (betaPropria_(r[2] + ' ' + r[1]) + ' |$' + String(r[3]).toUpperCase() + ' £').split('  ').join(' ').split(' |$').join(' - ').split(' £').join(''));
  const ord = righe.map((r, i) => i).filter(i => righe[i][1] !== '' && righe[i][0] !== '').sort((a, b) => tempi[b] - tempi[a]);
  const vvf = {}, non = {};
  ord.forEach(i => { const r = righe[i], n = nomi[i], eVvf = String(r[6]).toLowerCase() === 'vigili del fuoco', ente = betaPropria_(r[6]);
    // la prima (la più recente) per nominativo+CF vince; chi è passato «In Quiescenza» esce dall'elenco VVF
    if (eVvf || ente === 'In Quiescenza') { if (!(n in vvf)) vvf[n] = eVvf ? [r[0], n, r[8], r[7], r[4], r[5], r[10]] : null; }
    if (!eVvf && !(n in non)) non[n] = [r[0], n, '', '', r[4], r[5], '', ente]; });
  return { vvf: Object.keys(vvf).filter(n => vvf[n]).sort((a, b) => a.localeCompare(b, 'it')).map(n => vvf[n]), nonvvf: Object.values(non) };
}
let BETA_ELENCHI_MEM = null;   // una lettura sola per richiesta
function betaElenco_(f) {   // f = 'Elenco_Filtrato' o 'Elenco_Filtrato_NONVVF'; righe come getDisplayValues() (la prima è l'intestazione)
  if (!BETA_ELENCHI_MEM) {
    try {
      const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Profilazione'), n = sh.getLastRow() - 1;
      if (n < 1) throw new Error('foglio vuoto');
      const o = betaCalcolaElenchi_(sh.getRange(2, 1, n, 11).getDisplayValues(), sh.getRange(2, 1, n, 1).getValues().map(r => r[0] instanceof Date ? r[0].getTime() : 0));
      if (!o.vvf.length) throw new Error('elenco vuoto');
      const h = ['Informazioni cronologiche', 'Cognome Nome - Codice Fiscale', 'Direzione/Comando Appartenenza', 'Qualifica', 'e-mail', 'Cellulare', 'Corsi in possesso', ''];
      BETA_ELENCHI_MEM = { Elenco_Filtrato: [h].concat(o.vvf), Elenco_Filtrato_NONVVF: [h].concat(o.nonvvf) };
    } catch (e) {   // riserva: i fogli con le formule
      Logger.log('Elenco da Profilazione non riuscito, uso le formule: ' + e);
      const ss = SpreadsheetApp.openById(BETA_DB_ID), leggi = x => { const q = ss.getSheetByName(x); return q ? q.getDataRange().getDisplayValues() : [[]]; };
      BETA_ELENCHI_MEM = { Elenco_Filtrato: leggi('Elenco_Filtrato'), Elenco_Filtrato_NONVVF: leggi('Elenco_Filtrato_NONVVF') };
    }
  }
  return BETA_ELENCHI_MEM[f];
}
function betaPersone_() {
  if (BETA_PERSONE_MEM) return BETA_PERSONE_MEM;
  const c = betaCacheLeggi_('persone7');
  if (c) return (BETA_PERSONE_MEM = JSON.parse(c));
  const gen = CacheService.getScriptCache().get('persone7_gen');   // se qualcuno si registra mentre si legge, questa copia non si conserva
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  const el = betaElenco_('Elenco_Filtrato');
  const ord = {}; ss.getSheetByName('Qualifiche').getDataRange().getDisplayValues().forEach(r => ord[String(r[0]).trim()] = Number(r[1]) || 99);
  // alias (scheda BETA_Alias: Nominativo | Codice fiscale | Comando | Alias): nome alternativo, utile per gli omonimi
  const alias = {}; const shA = ss.getSheetByName('BETA_Alias');
  if (shA && shA.getLastRow() > 1) shA.getRange(2, 1, shA.getLastRow() - 1, 4).getDisplayValues().forEach(r => { const k = String(r[1] || '').trim().toUpperCase() || (String(r[0]).trim().toLowerCase() + '|' + String(r[2]).trim()); if (r[3]) alias[k] = String(r[3]).trim(); });
  const per = {};
  el.slice(1).forEach(r => {
    const nome = String(r[1] || '').split(' - ')[0].trim(), cf = String(r[1] || '').split(' - ')[1] || '', com = String(r[2] || '').trim();
    if (!nome || !com) return;
    const al = alias[cf.trim().toUpperCase()] || alias[nome.toLowerCase() + '|' + com] || '';
    (per[com] = per[com] || {})[nome + '|' + cf] = { nome, qual: r[3] || '', o: ord[String(r[3]).trim()] || 99, alias: al, k: betaChiavePersona_(cf) };
  });
  const via = betaPersComApplica_(ss, per, ord, alias) || {};
  // stesso nome nello stesso Comando:
  //  - se uno dei codici fiscali è sbagliato (errore di battitura: carattere di controllo non valido) è la stessa persona → resta solo quello valido
  //  - se sono persone diverse (omonimi veri, data di nascita diversa) e non hanno alias → "Moretti Massimo 68" / "Moretti Massimo 71"
  Object.keys(per).forEach(com => {
    const gruppi = {}; Object.keys(per[com]).forEach(key => (gruppi[per[com][key].nome] = gruppi[per[com][key].nome] || []).push(key));
    Object.values(gruppi).filter(g => g.length > 1).forEach(g => {
      const validi = g.filter(key => betaCfValido_(key.split('|')[1]));
      if (validi.length && validi.length < g.length) g.filter(key => validi.indexOf(key) < 0).forEach(key => delete per[com][key]);
      const rest = g.filter(key => per[com][key]);
      if (rest.length > 1) rest.forEach(key => { const p = per[com][key], cf = String(key.split('|')[1] || '').trim(); if (!p.alias && /^[A-Z]{6}\d{2}/i.test(cf)) p.alias = p.nome + ' ' + cf.slice(6, 8); });
    });
  });
  if (!shA) { try { ss.insertSheet('BETA_Alias').getRange(1, 1, 1, 4).setValues([['Nominativo', 'Codice fiscale', 'Comando', 'Alias']]).setFontWeight('bold'); } catch (e) {} }
  // Direzione regionale di ogni Comando (per l'ambito dei Referenti di Direzione)
  const dirDi = {};
  try {
    const tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), h = tab[0].map(x => String(x).trim()), k = h.indexOf('Direzione VVF');
    ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().forEach((r, i) => { const d = k >= 0 && tab[i] ? String(tab[i][k]).trim() : ''; if (/^direzione/i.test(d)) dirDi[String(r[0]).trim()] = d; });
  } catch (e) { Logger.log('Direzioni non lette: ' + e); }
  const gruppi = m => Object.keys(m).sort((a, b) => a.localeCompare(b, 'it'))
    .map(cm => ({ comando: cm, direzione: /^direzione/i.test(cm) ? cm : (dirDi[cm] || ''), persone: Object.keys(m[cm]).sort((a, b) => m[cm][a].nome.localeCompare(m[cm][b].nome, 'it')).map(key => { const p = m[cm][key];   // 6° elemento: codice fiscale (mostrato accanto al nome nell'accesso)
      return [p.nome, p.qual, p.alias || '', p.k || '', betaQuiescente_(p.nome, cm) ? 'Q' : '', String(key.split('|')[1] || '').trim().toUpperCase()]; }) }));
  // Personale non VVF: raggruppato per ente (ultima colonna), altrimenti per appartenenza
  const nv = {};
  betaElenco_('Elenco_Filtrato_NONVVF').slice(1).forEach(r => {
    const nome = String(r[1] || '').split(' - ')[0].trim(); if (!nome) return;
    const ente = String(r[7] || '').trim() || String(r[2] || '').trim() || 'Altri enti';
    const cfN = String(String(r[1] || '').split(' - ')[1] || '').trim().toUpperCase();
    (nv[ente] = nv[ente] || {})[nome + '|' + cfN] = { nome, qual: /^-+$/.test(r[3]) ? '' : (r[3] || ''), alias: alias[cfN] || '', k: betaChiavePersona_(cfN) };
  });
  // persone tolte dal loro Comando: restano nell'accesso, che al primo ingresso chiede il nuovo Comando
  const tolti = {}; Object.keys(via).forEach(kk => { const com = kk.split('|')[0], t = via[kk]; (tolti[com] = tolti[com] || []).push([t.p.nome, t.p.qual, t.p.alias || '', t.p.k || '', 'T', String(String(t.key || '').split('|')[1] || '').trim().toUpperCase(), t.motivo || '']); });
  const out = { comandi: gruppi(per), nonvvf: gruppi(nv), tolti: Object.keys(tolti).map(c => ({ comando: c, persone: tolti[c] })) };
  out.v = betaVersioneElenco_(out);   // la versione viaggia con l'elenco in cache
  if (CacheService.getScriptCache().get('persone7_gen') === gen) betaCacheScrivi_('persone7', JSON.stringify(out));
  return (BETA_PERSONE_MEM = out);
}


// ================= I MIEI DATI (da Elenco_Filtrato / Elenco_Filtrato_NONVVF) =================
// Con la sessione della persona stessa: tutti i dati. Senza: CF, e-mail e cellulare mascherati.
const BETA_RE_SAF1A = /^SAF\b.*SAF\s*1\s*A\s*$/i, BETA_SAF_PRIMARIE = 'SAF (Speleo Alpino Fluviale) Competenze primarie';
function betaDividiCorsi_(t) {
  const out = []; let liv = 0, cur = '';
  for (const ch of String(t || '')) {
    if (ch === '(') liv++; else if (ch === ')') liv = Math.max(0, liv - 1);
    if (ch === ',' && !liv) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  // il SAF 1A non esiste più (28 dicembre 2026): chi lo aveva risulta con le Competenze primarie, come già nei report
  return out.map(c => BETA_RE_SAF1A.test(c) ? BETA_SAF_PRIMARIE : c).filter((c, n, l) => l.indexOf(c) === n);
}
// ================= VERIFICA INIZIALE: turno, salto, qualifica e corsi =================
// Una volta sola per persona, al primo ingresso con password (dal 28 dicembre 2026): serve a esportare dati aggiornati.
// BETA_Profili, colonna I «Verifica iniziale» = "V2026-12-28". I corsi si scrivono con una nuova riga in Profilazione, solo se è cambiato qualcosa.
// Dopo un cambio di Comando il profilo riparte senza verifica: rifacendola, anche l'elenco ufficiale prende il nuovo Comando.
function betaVerificaPersona_(a) {
  const nome = String(a.nome).trim(), g = (betaPersone_().comandi || []).find(c => c.comando === String(a.comando).trim());
  const l = g ? g.persone.filter(p => p[0] === nome) : [], p = l.find(x => a.k && x[3] === a.k) || (l.length === 1 ? l[0] : null), cf = p ? String(p[5] || '').trim().toUpperCase() : '';
  if (!cf || p[4] === 'Q') return null;
  const fine = r => String(r[1] || '').toUpperCase().slice(-cf.length - 3) === ' - ' + cf, v = betaElenco_('Elenco_Filtrato').slice(1).filter(fine);
  const r = v.find(x => String(x[2]).trim() === String(a.comando).trim()) || v[0];
  return r ? { cf, comandoElenco: String(r[2] || '').trim(), qualifica: String(p[1] || r[3] || '').trim(), qualElenco: String(r[3] || '').trim(), corsi: betaDividiCorsi_(r[6]), vecchio: /SAF\s*1\s*A/i.test(String(r[6] || '')) } : null;
}
function betaVerificaScelte_() {
  const items = betaItemsSchema_('profilazione'), sc = re => { const i = items.find(i => re.test(String(i.titolo || '').trim()) && i.scelte); return i ? i.scelte.map(c => c.v).filter((x, n, l) => x && l.indexOf(x) === n) : []; };
  return { corsi: sc(/^corsi in possesso/i), qualifiche: sc(/^qualifica$/i) };
}
function betaVerificaLeggi_(a) {
  const pr = betaLeggiProfilo_(a.nome, a.comando) || {}; if (pr.verificato) return { verificato: pr.verificato };
  const p = betaVerificaPersona_(a); if (!p) return { nonPrevista: true };
  const s = betaVerificaScelte_();
  return { verificato: '', turno: pr.turno || '', salto: pr.salto || '', qualifica: p.qualifica, comando: a.comando, corsi: p.corsi, scelteCorsi: s.corsi, scelteQual: s.qualifiche };
}
function betaVerificaSalva_(a, d) {   // { turno, salto, qualifica, corsi: [], nessuno }
  const turno = String(d.turno || '').trim().toUpperCase(), conSalto = /^[A-D]$/.test(turno), salto = conSalto ? String(d.salto || '') : '';
  if (!/^[A-IMN]$/.test(turno)) throw new Error('Scegli il turno');
  if (conSalto && !/^[1-8]$/.test(salto)) throw new Error('Scegli il salto turno');
  const p = betaVerificaPersona_(a); if (!p) throw new Error('Non risulti nell\'elenco del personale di ' + a.comando);
  const s = betaVerificaScelte_(), qual = String(d.qualifica || '').trim(), corsi = [].concat(d.corsi || []).map(String).filter((x, n, l) => l.indexOf(x) === n);
  if (s.qualifiche.indexOf(qual) < 0 && qual !== p.qualifica) throw new Error('Scegli la qualifica');
  if (corsi.some(c => s.corsi.indexOf(c) < 0 && p.corsi.indexOf(c) < 0)) throw new Error('Corso non riconosciuto: ricarica la pagina e riprova');
  if (!corsi.length && !d.nessuno) throw new Error('Spunta i corsi che hai, oppure «Non ho nessun corso»');
  const piu = corsi.filter(c => p.corsi.indexOf(c) < 0), meno = p.corsi.filter(c => corsi.indexOf(c) < 0);
  if (piu.length || meno.length || p.vecchio || qual !== p.qualElenco || p.comandoElenco !== String(a.comando).trim()) {   // nuova riga in Profilazione: copia dell'ultima, con i dati verificati
    const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Profilazione'), v = sh.getDataRange().getDisplayValues(), h = v[0].map(x => String(x).trim().toLowerCase()), iCf = h.indexOf('codice fiscale');
    const tempi = sh.getRange(1, 1, v.length, 1).getValues(); let ult = 0;
    for (let i = 1; i < v.length; i++) if (String(v[i][iCf]).trim().toUpperCase() === p.cf && tempi[i][0] instanceof Date && (!ult || tempi[i][0] >= tempi[ult][0])) ult = i;
    if (!ult) throw new Error('Profilazione di ' + a.nome + ' non trovata: reinviala da I miei dati');
    const risposte = {};
    betaItemsSchema_('profilazione').forEach(it => {
      const t = String(it.titolo || '').trim().toLowerCase(), k = h.indexOf(t); if (!t || k < 0) return;
      risposte[it.id] = /^corsi in possesso/.test(t) ? corsi : t === 'qualifica' ? qual : /comando appartenenza/.test(t) ? a.comando : v[ult][k];
    });
    betaScriviRisposta_('profilazione', risposte, null);
    SpreadsheetApp.flush(); betaPersoneSvuota_();
  }
  betaSalvaProfilo_({ nome: a.nome, comando: a.comando, turno, salto });
  const oggi = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglioProfili_(), v = sh.getDataRange().getDisplayValues();
    if (String(v[0][8] || '') !== 'Verifica iniziale') sh.getRange(1, 9).setValue('Verifica iniziale').setFontWeight('bold');
    for (let r = v.length - 1; r >= 1; r--) if (v[r][0] === String(a.nome).trim() && v[r][1] === String(a.comando).trim()) { sh.getRange(r + 1, 9).setValue('V' + oggi); break; }
  } finally { lock.releaseLock(); }
  betaRegistro_(a, 'VERIFICA DATI', '', 'profilazione', [testoCorsi_('+', piu), testoCorsi_('−', meno), qual !== p.qualElenco ? 'qualifica ' + p.qualElenco + ' → ' + qual : ''].filter(Boolean).join(' · ') || 'nessuna modifica ai corsi');
  return { ok: true, verificato: oggi, aggiunti: piu.length, tolti: meno.length };
}
function testoCorsi_(segno, l) { return l.length ? segno + ' ' + l.join(', ') : ''; }

function betaMieiDati_(d) {
  const nome = String(d.nome || '').trim(), comando = String(d.comando || '').trim();
  if (!nome) throw new Error('Nominativo mancante');
  const s = betaSessione_(d.token);
  // per conto di un altro: chi gestisce il personale del Comando (Referente di Comando / Direzione, ROP, Funzionario, amministratori)
  // vede i dati completi e può reinviare la sua profilazione (es. aggiungere un corso che non si è segnato)
  const perConto = !!d.perConto && !!s && !(s.nome === nome && s.comando === comando);
  if (perConto) { const a = betaRichiedi_(d.token, 0); if (!betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Puoi sistemare la profilazione solo del personale del tuo Comando'); }
  const completo = !!(s && s.nome === nome && s.comando === comando) || perConto;
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let r = null, fonte = '';
  // trasferito in P.U.M.A.: nell'elenco ufficiale può essere ancora nel vecchio Comando, lo si riconosce dal codice fiscale
  const gP = (betaPersone_().comandi || []).find(c => c.comando === comando), lP = gP ? gP.persone.filter(p => p[0] === nome) : [], cfP = lP.length === 1 ? String(lP[0][5] || '').trim().toUpperCase() : '';
  for (const f of ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF']) {
    const v = betaElenco_(f);
    for (let i = v.length - 1; i >= 1; i--) {
      if (String(v[i][1]).split(' - ')[0].trim() !== nome) continue;
      if (f === 'Elenco_Filtrato' && String(v[i][2]).trim() !== comando && !(cfP && String(v[i][1]).toUpperCase().split(' - ').pop().trim() === cfP)) continue;
      r = v[i]; fonte = f; break;
    }
    if (r) break;
  }
  if (!r) return { trovato: false, completo };
  const cf = String(r[1]).split(' - ')[1] ? String(r[1]).split(' - ').slice(1).join(' - ').trim() : '';
  // Nome e Cognome separati: dall'ultima Profilazione con lo stesso CF, altrimenti dal nominativo
  let nn = '', cg = '', ente = '';
  try {
    const sp = ss.getSheetByName('Profilazione'), pv = sp.getDataRange().getDisplayValues(), h = pv[0].map(x => String(x).trim().toLowerCase());
    const ci = h.indexOf('codice fiscale'), ni = h.indexOf('nome'), gi = h.indexOf('cognome'), ei = h.findIndex(x => /amministrazione|ente|associazione/.test(x));
    if (cf && ci >= 0) for (let i = pv.length - 1; i >= 1; i--) if (String(pv[i][ci]).trim().toUpperCase() === cf.toUpperCase()) { nn = pv[i][ni] || ''; cg = pv[i][gi] || ''; ente = ei >= 0 ? pv[i][ei] : ''; break; }
  } catch (e) { Logger.log('Profilazione non letta: ' + e); }
  if (!cg) { const p = nome.split(' '); cg = p[0]; nn = p.slice(1).join(' '); }
  const nonvvf = fonte !== 'Elenco_Filtrato';
  const email = String(r[4] || '').trim(), cel = String(r[5] || '').trim();
  return {
    trovato: true, completo, nonvvf,
    nome: nn, cognome: cg, nominativo: nome,
    cf: completo ? cf : (cf ? cf.slice(0, 3) + '*'.repeat(Math.max(0, cf.length - 5)) + cf.slice(-2) : ''),
    email: completo ? email : (email ? betaMaschera_(email) : ''),
    cellulare: completo ? cel : (cel ? '*'.repeat(Math.max(0, cel.length - 3)) + cel.slice(-3) : ''),
    comando: String(r[2] || '').trim(), qualifica: /^-+$/.test(r[3]) ? '' : String(r[3] || '').trim(),
    corsi: betaDividiCorsi_(r[6]), ente: nonvvf ? (String(r[7] || '').trim() || ente) : ente,
    categoria: nonvvf ? '' : String(r[9] || '').trim(),
    aggiornato: String(r[0] || ''),
    extra: completo && !perConto ? betaLeggiExtra_(nome, comando).extra : null, perConto
  };
}
// ---- dati aggiuntivi dell'area personale: patente, visita medica, libretto, certificato INSARAG e vaccinazioni
const BETA_FOGLIO_EXTRA = 'BETA_DatiExtra';
function betaLeggiExtra_(nome, comando, conCorsi) {
  const v = betaFoglio_(BETA_FOGLIO_EXTRA, ['Nome', 'Comando', 'Aggiornato', 'Dati']).getDataRange().getValues();
  let extra = {};
  for (let i = v.length - 1; i >= 1; i--) if (String(v[i][0]).trim() === nome && String(v[i][1]).trim() === comando) { try { extra = JSON.parse(v[i][3] || '{}'); } catch (e) {} break; }
  const out = { extra };
  if (conCorsi) { const r = betaRigaArchivio_(nome, comando); out.corsi = r ? betaDividiCorsi_(r[6]) : []; }
  return out;
}
function betaSalvaExtra_(nome, comando, x) {
  const data = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : '';
  const vac = {}; Object.entries((x && x.vaccini) || {}).slice(0, 20).forEach(([k, v]) => { vac[String(k).slice(0, 60)] = /\(tipo\)$/.test(k) ? (/^(13|23)$/.test(String(v)) ? String(v) : '') : data(v); });
  const e = { patente: String((x && x.patente) || '').slice(0, 30), visitaMedica: data(x && x.visitaMedica), libretto: data(x && x.libretto),
              patenteScad: data(x && x.patenteScad), nautica: !!(x && x.nautica), nauticaVisita: data(x && x.nauticaVisita), nauticaScad: data(x && x.nauticaScad),
              insarag: !!(x && x.insarag), insaragScadenza: data(x && x.insaragScadenza), vaccini: vac, anniCorso: {} };
  const annoOggi = new Date().getFullYear();   // anno del corso, corso per corso (esonera dalle ore di quell'anno)
  Object.entries((x && x.anniCorso) || {}).slice(0, 40).forEach(([k, v]) => { const n = Number(v); if (n >= 1980 && n <= annoOggi) e.anniCorso[String(k).slice(0, 80)] = n; });
  if (x && x.cane) { const vc = {}; Object.entries(x.cane.vaccini || {}).slice(0, 20).forEach(([k, v]) => { vc[String(k).slice(0, 60)] = data(v); });
                     e.cane = { nome: String(x.cane.nome || '').slice(0, 40), vaccini: vc, titolazione: data(x.cane.titolazione) }; }
  const sh = betaFoglio_(BETA_FOGLIO_EXTRA, ['Nome', 'Comando', 'Aggiornato', 'Dati']), v = sh.getDataRange().getValues();
  const i = v.findIndex((r, k) => k > 0 && String(r[0]).trim() === nome && String(r[1]).trim() === comando);
  const riga = [nome, comando, new Date(), JSON.stringify(e)];
  if (i > 0) sh.getRange(i + 1, 1, 1, 4).setValues([riga]); else sh.appendRow(riga);
  return { extra: e };
}

// ================= PROFILO PERSONALE: turno e salto (solo personale VVF) =================
// Scheda BETA_Profili (creata da sola): Nome | Comando | Turno | Salto | Aggiornato
const BETA_FOGLIO_PROFILI = 'BETA_Profili';
// turno e salto in breve (es. "B5", "M") per codice fiscale: si mostrano accanto a qualifica e codice fiscale
function betaTurniPerCf_() {
  const out = {}; try {
    const t = {}; betaFoglioProfili_().getDataRange().getDisplayValues().slice(1).forEach(r => { const x = String(r[2] || '').trim(); if (x) t[String(r[0]).trim() + '|' + String(r[1]).trim()] = /^giornaliero/i.test(x) ? 'G' : x + (/^[A-D]$/.test(x) ? String(r[3] || '').trim() : ''); });
    (betaPersone_().comandi || []).forEach(c => c.persone.forEach(p => { const cf = String(p[5] || '').trim().toUpperCase(), x = t[p[0] + '|' + c.comando]; if (cf && x) out[cf] = x; }));
  } catch (e) {}
  return out;
}
function betaFoglioProfili_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_PROFILI);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_PROFILI); sh.getRange(1, 1, 1, 5).setValues([['Nome', 'Comando', 'Turno', 'Salto', 'Aggiornato']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  if (sh.getLastColumn() < 7) sh.getRange(1, 6, 1, 2).setValues([['Regione di attività', 'Provincia di attività']]).setFontWeight('bold');   // altri enti
  return sh;
}
function betaLeggiProfilo_(nome, comando) {
  const v = betaFoglioProfili_().getDataRange().getDisplayValues();
  for (let r = v.length - 1; r >= 1; r--) if (v[r][0] === String(nome).trim() && v[r][1] === String(comando).trim()) return { turno: v[r][2], salto: v[r][3], aggiornato: v[r][4], confermato: String(v[r][7] || '').replace(/^P/, ''), verificato: String(v[r][8] || '').replace(/^V/, '') };
  return null;
}
// conferma bimestrale di turno, salto, Comando e qualifica: colonna H, "P2026-12" (la P evita che il foglio lo legga come data)
function betaConfermaDati_(a, periodo) {
  if (!/^\d{4}-\d{2}$/.test(String(periodo || ''))) throw new Error('Periodo non valido');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglioProfili_(), v = sh.getDataRange().getDisplayValues(), nome = String(a.nome).trim(), comando = String(a.comando).trim();
    if (sh.getRange(1, 8).getValue() !== 'Dati confermati') sh.getRange(1, 8).setValue('Dati confermati').setFontWeight('bold');
    for (let r = v.length - 1; r >= 1; r--) if (v[r][0] === nome && v[r][1] === comando) { sh.getRange(r + 1, 8).setValue('P' + periodo); return { confermato: periodo }; }
    sh.appendRow([nome, comando, '', '', new Date(), '', '', 'P' + periodo]); return { confermato: periodo };
  } finally { lock.releaseLock(); }
}
function betaSalvaProfilo_(d) {
  if (!d.nome || !d.comando) throw new Error('Nome e Comando obbligatori');
  if (d.turno && !/^([A-IMN]|Giornaliero.*)$/i.test(d.turno)) throw new Error('Turno non valido');   // A-D con salto · M, N diurni · E F H I 24/72 · G giornaliero
  if (d.salto && !/^[1-8]$/.test(String(d.salto))) throw new Error('Salto non valido');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglioProfili_(), v = sh.getDataRange().getValues();
    const riga = [String(d.nome).trim(), String(d.comando).trim(), d.turno || '', d.salto || '', new Date(),
                  String(d.regione || '').trim().slice(0, 40), String(d.provincia || '').trim().slice(0, 40)];
    for (let r = 1; r < v.length; r++) if (v[r][0] === riga[0] && v[r][1] === riga[1]) {
      if (!d.regione && !d.provincia) { riga[5] = v[r][5] || ''; riga[6] = v[r][6] || ''; }
      if (!d.turno && v[r][2]) { riga[2] = v[r][2]; riga[3] = v[r][3]; }
      sh.getRange(r + 1, 1, 1, 7).setValues([riga]); return { aggiornato: true }; }
    sh.appendRow(riga); return { aggiornato: false };
  } finally { lock.releaseLock(); }
}


// ================= DATI PER IL PDF DEL SITO =================
// Stesse fonti della Scheda_Unica_Addestramento:
//  - COMANDI_TABELLA / COMANDI_SIGLA (intestazione e piè di pagina del Comando)
//  - VDR_Matrici (punteggi e soglie della valutazione del rischio)
//  - Registrazione_Attivita_Semplificata + Elenco_Filtrato + Qualifiche (personale e ICS),
//    con la regola di COR_Personale: stesso Comando organizzatore, stesso Team, stesso giorno.
// Come nel registro presenze ufficiale: codice fiscale dei partecipanti; niente e-mail; cellulare solo per i responsabili.
// Tipologia annotata dalla beta per ogni registrazione (nome|comando|squadra|giorno → tipologia). Le registrazioni senza annotazione
// (vecchie o dal Modulo) restano abbinate solo con Comando, squadra e giorno, come prima.
// la persona ha già una registrazione COLLETTIVA a quell'addestramento (Comando organizzatore + squadra + giorno, e tipologia se nota)?
function betaGiaRegistrato_(nome, comando, squadra, giorno, tipologia) {
  if (!nome || !giorno) return false;
  const tz = Session.getScriptTimeZone(), reg = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Registrazione_Attivita_Semplificata'), n = reg.getLastRow();
  if (n < 2) return false;
  const da = Math.max(2, n - 3000), rv = reg.getRange(da, 1, n - da + 1, 8).getValues();   // A..H: data, appartenenza, nominativo, cosa, organizzatore, team, ICS, data collettivo
  const tipi = betaTipiIscrizioni_(), nn = String(nome).split(' - ')[0].trim().toLowerCase(), com = String(comando || '').trim().toLowerCase(), sq = String(squadra || '').trim().toUpperCase();
  const tip = String(tipologia || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return rv.some(x => {
    const g = x[7] instanceof Date ? x[7] : x[0];
    if (!(g instanceof Date) || Utilities.formatDate(g, tz, 'yyyy-MM-dd') !== giorno) return false;
    if (String(x[2]).split(' - ')[0].trim().toLowerCase() !== nn || !/collettiv/i.test(x[3])) return false;
    if (String(x[4]).trim().toLowerCase() !== com || String(x[5]).trim().toUpperCase() !== sq) return false;
    const t = tipi[[nn, com, sq, giorno].join('|')];
    return !t || !tip || String(t).replace(/\s+/g, ' ').trim().toLowerCase() === tip;
  });
}
// conferma della presenza di chi è stato iscritto da un altro: la persona sceglie l'addestramento, legge compiti e documenti e conferma
const BETA_COL_PRESE = ['Quando', 'Nominativo', 'Comando', 'ID evento', 'Codice addestramento', 'Documenti letti'];
function betaPreseVisione_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Conferme_Presenza'), m = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 4, sh.getLastRow() - 1, 1).getValues().forEach(r => m[String(r[0])] = 1);
  return m;
}
function betaConfermaPresenza_(d, a) {
  const id = String(d.id || ''); if (!id) throw new Error('Manca la registrazione da confermare');
  const x = betaEventi_().righe.find(e => String(e.r[0]) === id);
  if (!x) throw new Error('Registrazione non trovata');
  if (!String(x.r[3]).split('\n').some(n => betaNomeDi_(n) === betaNomeDi_(a.nome))) throw new Error('Questa registrazione non è a tuo nome');
  if (!betaPreseVisione_()[id]) betaFoglio_('BETA_Conferme_Presenza', BETA_COL_PRESE).appendRow([new Date(), a.nome, a.comando, id, String(d.codice || x.r[16] || ''), d.letti ? 'Sì' : '']);
  betaRegistro_(a, 'CONFERMA PRESENZA', id, 'registrazione', { codice: d.codice || '', letti: !!d.letti });
  return { confermato: true };
}
function betaTipiIscrizioni_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Iscrizioni'), m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  const n = v => String(v || '').split(' - ')[0].replace(/\s+/g, ' ').trim().toLowerCase();
  sh.getRange(2, 1, sh.getLastRow() - 1, 7).getDisplayValues().forEach(r => { m[[n(r[1]), String(r[2]).trim().toLowerCase(), String(r[3]).trim().toUpperCase(), String(r[4]).slice(0, 10)].join('|')] = r[5]; });
  m._n = n; return m;
}
function betaDatiPdf_(comando, squadra, giorni, tipologia) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  const out = { comando: null, matrici: [], soglie: [], personale: [] };

  // --- Comando
  try {
    const tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues();
    const sig = ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().map(r => String(r[0]).trim());
    const i = sig.indexOf(String(comando || '').trim());
    if (i >= 0) { const o = {}; tab[0].forEach((h, k) => { if (h) o[String(h).trim()] = tab[i][k]; }); out.comando = o; }
    const kS = tab[0].map(h => String(h).trim()).indexOf('Sigla');
    if (kS >= 0) { out.sigle = {}; sig.forEach((n, r) => { if (n && r) out.sigle[n] = tab[r][kS]; }); }
  } catch (e) { out.erroreComando = String(e); }

  // --- Tipologie: sigla e "Stampa solo registro" (compilazione semplificata e PDF ridotto)
  try {
    const ft = ss.getRangeByName('FOR_TABELLA').getDisplayValues();
    const h = ss.getRangeByName('FOR_INTESTAZIONI').getDisplayValues()[0].map(x => String(x).trim());
    const tp = ss.getRangeByName('FOR_TIPOLOGIA').getDisplayValues().map(r => String(r[0]).trim());
    const kS = h.indexOf('Sigla'), kR = h.indexOf('Stampa solo registro');
    out.tipologie = tp.map((t, i) => t && i ? { t, sigla: kS >= 0 ? ft[i][kS] : '', soloRegistro: kR >= 0 && /^(true|vero|si|sì|1)$/i.test(String(ft[i][kR]).trim()) } : null).filter(Boolean);
  } catch (e) { out.erroreTipologie = String(e); }

  // --- Matrici di rischio
  const vdr = ss.getSheetByName('VDR_Matrici').getDataRange().getDisplayValues();
  vdr.forEach(r => {
    if (/^[A-C]$/.test(r[0]) && /^[A-C]\d{2}$/.test(r[1])) out.matrici.push({ m: r[0], cod: r[1], voce: r[2], risposta: r[3], punti: Number(r[5]) || 0, max: Number(r[6]) || 0 });
    else if (/^[A-C]$/.test(r[0]) && r[1] !== '' && !isNaN(Number(r[1])) && r[3]) out.soglie.push({ m: r[0], da: Number(r[1]), a: Number(r[2]), esito: r[3] });
  });

  // --- Personale registrato
  if (comando && giorni.length) {
    const tz = Session.getScriptTimeZone();
    const reg = ss.getSheetByName('Registrazione_Attivita_Semplificata').getDataRange().getValues();
    const h = reg[0].map(String);
    const c = n => h.indexOf(n);
    const iTs = 0, iNom = c('Personale partecipante'), iOrg = c('Comando/Direzione ORGANIZZATORE'), iTeam = c('Team'), iIcs = c('Incident Command System'), iApp = c('Comando/Direzione APPARTENENZA'), iDc = c('Data Addestramento Collettivo');
    // giorno dell'addestramento: la data indicata nella registrazione (ci si può registrare anche il giorno prima, subito dopo Pianifica), altrimenti quella dell'invio
    const giornoReg = x => { const v = iDc >= 0 ? x[iDc] : null; return Utilities.formatDate(v instanceof Date ? v : x[iTs], tz, 'yyyy-MM-dd'); };
    const visti = {}, tipi = tipologia ? betaTipiIscrizioni_() : null, tN = String(tipologia || '').replace(/\s+/g, ' ').trim().toLowerCase();
    for (let r = reg.length - 1; r >= 1; r--) {   // dal più recente: in caso di doppioni vale l'ultima registrazione
      const x = reg[r];
      if (!x[iNom] || String(x[iOrg]).trim() !== String(comando).trim()) continue;
      if (squadra && String(x[iTeam]).trim() !== String(squadra).trim()) continue;
      if (!(x[iTs] instanceof Date) || giorni.indexOf(giornoReg(x)) < 0) continue;
      if (tipi) {   // stessa squadra ma altra tipologia (annotata dalla beta): non è di questo addestramento
        const t = tipi[[tipi._n(x[iNom]), String(comando).trim().toLowerCase(), String(x[iTeam]).trim().toUpperCase(), giornoReg(x)].join('|')];
        if (t && String(t).replace(/\s+/g, ' ').trim().toLowerCase() !== tN) continue;
      }
      const chiave = String(x[iNom]).trim();
      if (visti[chiave]) continue;
      visti[chiave] = { chiave, funzione: String(x[iIcs] || ''), appartenenza: String(x[iApp] || '') };
    }
    const el = betaElenco_('Elenco_Filtrato');
    const per = {}; el.slice(1).forEach(r => per[String(r[1]).trim()] = { comando: r[2], qual: r[3], cell: r[5] });
    const ord = {}; ss.getSheetByName('Qualifiche').getDataRange().getDisplayValues().forEach(r => ord[String(r[0]).trim()] = Number(r[1]) || 99);
    const turni = betaTurniPerCf_();
    out.personale = Object.values(visti).map(v => {
      const e = per[v.chiave] || {};
      const nome = v.chiave.split(' - ')[0].trim();
      const resp = /responsabile/i.test(v.funzione);
      const com = e.comando || v.appartenenza;
      const cf = (v.chiave.split(' - ')[1] || '').trim();
      return { nome, cf, turno: turni[cf.toUpperCase()] || '', qual: e.qual || '', ordine: ord[e.qual] || 99, comando: com, sigla: (out.sigle || {})[com] || '', funzione: v.funzione, cell: resp ? (e.cell || '') : '' };
    }).sort((a, b) => a.ordine - b.ordine || a.nome.localeCompare(b.nome));
  }
  return out;
}


// Cambia la funzione ICS di un partecipante già registrato a un piano (corregge la sua ultima registrazione,
// senza crearne un'altra: niente doppioni nel libretto).
// la registrazione è di uno di quei giorni? Vale la data dell'addestramento (chi è aggiunto in Pianifica lo è anche giorni prima), altrimenti quella dell'invio
function betaRegNeiGiorni_(x, h, giorni, tz) {
  const k = h.indexOf('Data Addestramento Collettivo'), g = k >= 0 && x[k] instanceof Date ? x[k] : x[0];
  return g instanceof Date && giorni.indexOf(Utilities.formatDate(g, tz, 'yyyy-MM-dd')) >= 0;
}
function betaCambiaFunzione_(d) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const tz = Session.getScriptTimeZone();
    const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Registrazione_Attivita_Semplificata');
    const v = sh.getDataRange().getValues(), h = v[0].map(String), c = n => h.indexOf(n);
    const iNom = c('Personale partecipante'), iOrg = c('Comando/Direzione ORGANIZZATORE'), iTeam = c('Team'), iIcs = c('Incident Command System');
    const giorni = [].concat(d.giorni || []);
    for (let r = v.length - 1; r >= 1; r--) {
      const x = v[r];
      if (String(x[iNom]).split(' - ')[0].trim() !== String(d.nome).trim()) continue;
      if (String(x[iOrg]).trim() !== String(d.comando).trim()) continue;
      if (d.squadra && String(x[iTeam]).trim() !== String(d.squadra).trim()) continue;
      if (!betaRegNeiGiorni_(x, h, giorni, tz)) continue;
      sh.getRange(r + 1, iIcs + 1).setValue(d.funzione || '');
      Logger.log('Funzione ICS di ' + d.nome + ' (riga ' + (r + 1) + '): ' + d.funzione);
      return { riga: r + 1 };
    }
    throw new Error('Registrazione di ' + d.nome + ' non trovata per questo addestramento');
  } finally { lock.releaseLock(); }
}

// Toglie dal piano un nominativo registrato per errore: si cancella la sua registrazione (tutti i fogli) e l'evento resta come TOLTO
function betaTogliPartecipante_(d) {
  const a = betaRichiedi_(d.token, 0), motivo = String(d.motivo || '').trim();
  if (!motivo) throw new Error('Scrivi il motivo');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const tz = Session.getScriptTimeZone(), ss = SpreadsheetApp.openById(BETA_DB_ID);
    const sh = ss.getSheetByName('Registrazione_Attivita_Semplificata');
    const v = sh.getDataRange().getValues(), h = v[0].map(x => String(x).trim()), c = n => h.indexOf(n);
    const iNom = c('Personale partecipante'), iOrg = c('Comando/Direzione ORGANIZZATORE'), iTeam = c('Team'), iId = c('ID evento');
    const giorni = [].concat(d.giorni || []);
    for (let r = v.length - 1; r >= 1; r--) {
      const x = v[r];
      if (String(x[iNom]).split(' - ')[0].trim() !== String(d.nome).trim()) continue;
      if (String(x[iOrg]).trim() !== String(d.comando).trim()) continue;
      if (d.squadra && String(x[iTeam]).trim() !== String(d.squadra).trim()) continue;
      if (!betaRegNeiGiorni_(x, h, giorni, tz)) continue;
      const id = iId >= 0 ? String(x[iId] || '').trim() : '';
      if (id) {
        const { sh: shE, righe } = betaEventi_(), ev = righe.find(y => y.r[0] === id);
        if (ev && ev.r[2] === 'CONFERMATO' && a.livello < 2) throw new Error('Presenza già confermata: la può togliere solo il Referente');
        [BETA_MODULI.registrazione.foglio, 'Registrazione_Attivita_Semplificata', 'BETA_Iscrizioni'].forEach(f => { const y = ss.getSheetByName(f); if (y) betaCancellaRighePerId_(y, id); });
        if (ev) { shE.getRange(ev.riga, 3).setValue('TOLTO'); shE.getRange(ev.riga, 13).setValue(new Date()); }
      } else sh.deleteRow(r + 1);
      betaRegistro_(a, 'TOLTO DAL PIANO', id, 'registrazione', { nome: d.nome, comando: d.comando, squadra: d.squadra || '', motivo });
      return { ok: true, id };
    }
    throw new Error('Registrazione di ' + d.nome + ' non trovata per questo addestramento');
  } finally { lock.releaseLock(); }
}

// ---- Registrazioni TARDIVE: arrivate dopo che il piano è stato inviato o dopo la conferma dei presenti.
//      Il Responsabile Addestramento (IC) di quel piano le vede all'accesso e le conferma o le toglie.
function betaTardive_() {
  const tz = Session.getScriptTimeZone(), da = Date.now() - 10 * 864e5, nT = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const gg = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').slice(0, 10);
  const ev = betaEventi_().righe.filter(x => x.r[1] === 'collettivo' && x.r[10] instanceof Date && x.r[10].getTime() >= da);
  const chiave = x => x.r[17] || x.r[16] || [nT(x.r[5]), nT(x.r[6]), gg(x.r[7])].join('|');
  const inviato = {}; try { betaRigheBozze_().righe.forEach(b => { if (b.r[3] === 'CONCLUSO' && b.r[2] instanceof Date) { inviato[b.r[0]] = b.r[2].getTime(); if (b.r[16]) inviato[b.r[16]] = b.r[2].getTime(); } }); } catch (e) {}
  const confermato = {}; ev.forEach(x => { if (x.r[2] === 'CONFERMATO' && x.r[13] instanceof Date) { const k = chiave(x); confermato[k] = Math.min(confermato[k] || Infinity, x.r[13].getTime()); } });
  return ev.filter(x => {
    if (x.r[2] !== 'DA CONFERMARE') return false;
    const t = x.r[10].getTime(), k = chiave(x), inv = inviato[x.r[17]] || inviato[x.r[16]];
    return (confermato[k] && t > confermato[k]) || (inv && t > inv);
  }).map(x => ({ id: x.r[0], nomi: String(x.r[3] || '').split('\n').map(n => n.split(' - ')[0].trim()).filter(Boolean), quando: x.r[10].toISOString(),
    piano: { codice: x.r[16] || '', uid: x.r[17] || '', comando: x.r[5], squadra: x.r[6], giorno: gg(x.r[7]), tipologia: x.r[8] || '' } }));
}
function betaSonoICDi_(a, p) {
  try { return (betaDatiPdf_(p.comando, p.squadra, [p.giorno], p.tipologia).personale || []).some(x => /responsabile addestramento/i.test(x.funzione) && betaNomeDi_(x.nome) === betaNomeDi_(a.nome)); }
  catch (e) { return false; }
}
function betaAvvisiIC_(d) {
  const a = betaRichiedi_(d.token, 0), memo = {};
  const el = betaTardive_().filter(t => { const k = [t.piano.comando, t.piano.squadra, t.piano.giorno, t.piano.tipologia].join('|'); if (!(k in memo)) memo[k] = betaSonoICDi_(a, t.piano); return memo[k]; });
  return { tardive: el };
}
function betaDecidiTardivo_(d) {
  const a = betaRichiedi_(d.token, 0), t = betaTardive_().find(x => x.id === d.id);
  if (!t) throw new Error('Registrazione non trovata o già gestita');
  if (!betaSonoICDi_(a, t.piano) && !(a.livello >= 1 && (betaPuoRuoli_(a, t.piano.comando) || String(a.comando).trim() === String(t.piano.comando).trim())))
    throw new Error('🔒 Solo il Responsabile Addestramento (IC) di questo addestramento');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { sh, righe } = betaEventi_(), ev = righe.find(x => x.r[0] === d.id); if (!ev) throw new Error('Evento non trovato');
    if (d.azione === 'togli') {
      if (!String(d.motivo || '').trim()) throw new Error('Scrivi il motivo');
      const ss = SpreadsheetApp.openById(BETA_DB_ID);
      [BETA_MODULI.registrazione.foglio, 'Registrazione_Attivita_Semplificata', 'BETA_Iscrizioni'].forEach(f => { const y = ss.getSheetByName(f); if (y) betaCancellaRighePerId_(y, d.id); });
      sh.getRange(ev.riga, 3).setValue('TOLTO'); sh.getRange(ev.riga, 13).setValue(new Date());
      betaRegistro_(a, 'TOLTO DAL PIANO', d.id, 'registrazione', { nomi: t.nomi, piano: t.piano, motivo: d.motivo, tardiva: true });
      return { ok: true, tolto: true };
    }
    sh.getRange(ev.riga, 3).setValue('CONFERMATO'); sh.getRange(ev.riga, 14, 1, 2).setValues([[new Date(), a.nome]]);
    betaRegistro_(a, 'CONFERMATO', d.id, 'registrazione', 'registrazione tardiva confermata dall\'IC: ' + t.nomi.join(', '));
    return { ok: true, confermato: true };
  } finally { lock.releaseLock(); }
}

// ================= PROVE DALL'EDITOR =================
// Lancia questa con Esegui: controlla che i tre moduli si leggano e conta le domande.
function betaProvaSchema() {
  Object.keys(BETA_MODULI).forEach(m => {
    try {
      const s = betaSchema_(m, true).schema;
      const n = s.pagine.reduce((a, p) => a + p.items.length, 0);
      const ng = [].concat(...s.pagine.map(p => p.items.filter(i => i.nonGestito).map(i => i.titolo)));
      Logger.log(`✅ ${m}: "${s.titolo}" — ${s.pagine.length} sezioni, ${n} domande` + (ng.length ? ` — NON gestite: ${ng.join(', ')}` : ''));
    } catch (e) { Logger.log(`❌ ${m}: ${e}`); }
  });
  Logger.log('Scheda bozze: ' + betaFoglioBozze_().getName() + ' · SOLO_TEST = ' + BETA_SOLO_TEST);
}


// =====================================================================
// LIVELLI DI ACCESSO E PASSWORD
// ---------------------------------------------------------------------
// Livelli: 0 Utente ordinario · 1 ROP / Funzionario di Settore · 2 Referente di Comando
//          3 ROR / Funzionario di Settore Regionale · 4 Referente di Direzione
//          5 Referente nazionale · 6 Super amministratore (anche il Collegamento)
// I livelli 1 e 3 vengono anche dai ruoli nella tabella dei responsabili (Gestione ruoli).
// - Le azioni da livello 1 in su (pianificare, inviare il Piano, gestire i
//   partecipanti) e la gestione degli accessi richiedono l'accesso con password.
// - La password si imposta con un codice inviato all'e-mail di Elenco_Filtrato
//   (o Elenco_Filtrato_NONVVF); per chi non ha e-mail la imposta un referente.
// - Nel foglio si salvano solo "sale" e impronta della password, mai il testo.
// =====================================================================
const BETA_SUPER_ADMIN = ['Pelizza Andrea', 'Franz Francesco'];   // nome come in Elenco_Filtrato
const BETA_PROTEGGI = true;    // false = nessun controllo (solo per prove)
const BETA_LIVELLI = ['Utente ordinario', 'ROP / Funzionario di Settore', 'Referente di Comando', 'ROR / Funzionario di Settore Regionale', 'Referente di Direzione', 'Referente nazionale', 'Super amministratore'];
const BETA_SUPER = 6, BETA_GEN = 5, BETA_DIR = 4;
const BETA_FOGLIO_UTENTI = 'BETA_Utenti';
const BETA_COL_UTENTI = ['Nome', 'Comando', 'Livello', 'Richiesta', 'Motivo', 'Data richiesta', 'Deciso da', 'Data decisione', 'Sale', 'Impronta', 'Codice', 'Scadenza codice', 'Tentativi', 'E-mail corretta', 'Tentativi verifica', 'Chiave persona'];
// OMONIMI: la persona è riconosciuta anche dal codice fiscale, tramite una chiave non reversibile ("Chiave persona",
// 10 caratteri ricavati dal codice fiscale con il segreto dello script). Il CF non esce mai dal server.
let BETA_K_REQ = '';
let BETA_K_SESS = null;   // { nome, comando, k } di chi ha fatto l'accesso: la SUA chiave non va mai usata per un'altra persona
function betaChiavePersona_(cf) { cf = String(cf || '').trim().toUpperCase(); return cf ? b64u(Utilities.computeHmacSha256Signature('cf:' + cf, betaSegreto_())).slice(0, 10) : ''; }
function betaOmonimi_(nome, comando) {   // quante persone con lo stesso nome nello stesso Comando
  try { const c = (betaPersone_().comandi || []).concat(betaPersone_().nonvvf || []).find(x => x.comando === String(comando).trim());
    return c ? c.persone.filter(p => p[0] === String(nome).trim()).length : 1; } catch (e) { return 1; }
}
const BETA_SESSIONE_GIORNI = 30;
const BETA_URL_PAGINA = 'https://gesaddvvf.github.io/PUMA/';   // pagina a cui porta il link di invito
const BETA_INVITO_ORE = 72;

function betaFoglioUtenti_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_UTENTI);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_UTENTI); sh.getRange(1, 1, 1, BETA_COL_UTENTI.length).setValues([BETA_COL_UTENTI]).setFontWeight('bold'); sh.setFrozenRows(1); }
  else if (sh.getLastColumn() < BETA_COL_UTENTI.length) sh.getRange(1, 1, 1, BETA_COL_UTENTI.length).setValues([BETA_COL_UTENTI]).setFontWeight('bold');   // colonne nuove
  betaMigraLivelli_(sh);
  return sh;
}
function betaTrovaUtente_(nome, comando, crea, k) {
  if (k === undefined) k = BETA_K_REQ;
  const sh = betaFoglioUtenti_(), v = sh.getRange(1, 1, Math.max(1, sh.getLastRow()), BETA_COL_UTENTI.length).getValues();
  if (String(v[0][15] || '') !== 'Chiave persona') sh.getRange(1, 16).setValue('Chiave persona').setFontWeight('bold');
  const stessi = []; for (let r = 1; r < v.length; r++) if (String(v[r][0]).trim() === String(nome).trim() && String(v[r][1]).trim() === String(comando).trim()) stessi.push(r);
  // chiave scritta anche sulla riga di una persona con un altro nome: non è di questa persona
  const diAltri = x => !!x && v.some((q, i) => i > 0 && String(q[15] || '') === x && String(q[0]).trim() !== String(nome).trim());
  // un Referente che lavora sulla riga di un altro: la chiave di chi ha fatto l'accesso non vale (prima finiva sulla riga dell'altro,
  // che al rientro si ritrovava con una riga nuova a livello 0)
  if (k && BETA_K_SESS && k === BETA_K_SESS.k && (BETA_K_SESS.nome !== String(nome).trim() || BETA_K_SESS.comando !== String(comando).trim())) k = '';
  if (k && !stessi.some(r => String(v[r][15] || '') === k) && diAltri(k)) k = '';
  if (k) {
    const x = stessi.find(r => String(v[r][15] || '') === k); if (x != null) return { sh, riga: x + 1, r: v[x] };
    // utente creato prima della chiave: lo si lega alla persona se non ci sono omonimi nel Comando
    const libero = stessi.find(r => !v[r][15] || diAltri(String(v[r][15])));   // senza chiave, o con la chiave di un altro scritta per errore
    if (libero != null && betaOmonimi_(nome, comando) <= 1) { sh.getRange(libero + 1, 16).setValue(k); v[libero][15] = k; return { sh, riga: libero + 1, r: v[libero] }; }
  } else if (stessi.length) return { sh, riga: stessi[0] + 1, r: v[stessi[0]] };
  if (!crea) return { sh, riga: 0, r: null };
  const nuova = [String(nome).trim(), String(comando).trim(), 0, '', '', '', '', '', '', '', '', '', 0, '', 0, k || ''];
  sh.appendRow(nuova);
  return { sh, riga: sh.getLastRow(), r: nuova };
}
// una volta sola: vecchia scala (1 Pianificatore, 3 Direzione, 4 Super) -> nuova (0, 4, 6)
function betaMigraLivelli_(sh) {
  const pr = PropertiesService.getScriptProperties();
  if (pr.getProperty('BETA_SCALA_LIVELLI') === '2') return;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (pr.getProperty('BETA_SCALA_LIVELLI') === '2') return;
    const n = sh.getLastRow() - 1;
    if (n > 0) {
      const mappa = x => x === '' || x === null ? x : ({ 0: 0, 1: 0, 2: 2, 3: 4, 4: 6 }[Number(x)] ?? x);
      const r = sh.getRange(2, 3, n, 2), v = r.getValues().map(([a, b]) => [mappa(a), mappa(b)]);
      r.setValues(v);
    }
    pr.setProperty('BETA_SCALA_LIVELLI', '2');
  } finally { lock.releaseLock(); }
}
const betaSuper_ = nome => BETA_SUPER_ADMIN.some(n => n.toLowerCase() === String(nome).trim().toLowerCase());
// Livello assegnato (base: 0, 2, 4, 5, 6) e ruoli (ROP, Funzionario di Settore, ROR, regionale) si SOMMANO:
// livello = il più alto dei due; base = solo quello assegnato (un Referente di Comando che è anche ROR ha livello 3 e base 2)
function betaLivello_(nome, comando, k) { return betaLivelli_(nome, comando, k).livello; }
function betaLivelli_(nome, comando, k) {
  if (betaSuper_(nome)) return { livello: BETA_SUPER, base: BETA_SUPER };
  if (betaQuiescente_(nome, comando)) return { livello: 0, base: 0 };   // in quiescenza: come un utente esterno
  const u = betaTrovaUtente_(nome, comando, false, k), dato = u.r ? Number(u.r[2]) || 0 : 0;
  let daRuolo = 0;
  try { const r = betaRuoliUtente_({ nome, comando }).filter(x => x.ruolo !== 'Staff');
        daRuolo = r.some(x => x.regionale) ? 3 : r.length ? 1 : 0; } catch (e) {}
  return { livello: Math.max(dato, daRuolo), base: dato };
}
function betaImpronta_(sale, pw) {
  let h = sale + '|' + pw;
  for (let i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sale, Utilities.Charset.UTF_8));
  return h;
}
function betaSegreto_() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('BETA_SEGRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('BETA_SEGRETO', s); }
  return s;
}
// i testi vanno codificati in UTF-8, altrimenti le lettere accentate (es. "Forlì") diventano "?"
const b64u = x => (typeof x === 'string' ? Utilities.base64EncodeWebSafe(x, Utilities.Charset.UTF_8) : Utilities.base64EncodeWebSafe(x)).replace(/=+$/, '');
function betaFirma_(nome, comando, k) {
  if (k === undefined) k = BETA_K_REQ;
  const dati = b64u(JSON.stringify({ n: nome, c: comando, k: k || '', e: Date.now() + BETA_SESSIONE_GIORNI * 86400000 }));
  return dati + '.' + b64u(Utilities.computeHmacSha256Signature(dati, betaSegreto_()));
}
function betaSessione_(token) {   // { nome, comando, livello } oppure null
  if (!token) return null;
  const [dati, firma] = String(token).split('.');
  if (!dati || !firma || b64u(Utilities.computeHmacSha256Signature(dati, betaSegreto_())) !== firma) return null;
  let o; try { o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(dati)).getDataAsString('UTF-8')); } catch (e) { return null; }
  if (!o || o.e < Date.now()) return null;
  if (/[?\uFFFD]/.test(o.n + o.c)) { const g = betaRiparaNomi_(o.n, o.c); o.n = g.n; o.c = g.c; }   // token firmati prima della correzione UTF-8
  BETA_K_SESS = { nome: String(o.n).trim(), comando: String(o.c).trim(), k: o.k || '' };
  if (!BETA_K_REQ && o.k) BETA_K_REQ = o.k;   // la chiave della persona viaggia nel token
  const lv = betaLivelli_(o.n, o.c, o.k || '');
  return { nome: o.n, comando: o.c, k: o.k || '', livello: lv.livello, base: lv.base, quiescenza: betaQuiescente_(o.n, o.c), quiescenzaDal: betaQuiescProgrammata_(o.n, o.c), tolto: betaTolto_(o.n, o.c) };
}
function betaRiparaNomi_(n, c) {   // "Comando Forl?-Cesena" -> "Comando Forlì-Cesena" (cerca tra gli utenti registrati)
  const re = x => new RegExp('^' + String(x).replace(/[.*+^${}()|[\]\\]/g, '\\$&').replace(/[?\uFFFD]/g, '.{1,2}') + '$');
  const rn = re(n), rc = re(c);
  const r = betaFoglioUtenti_().getDataRange().getValues().find(x => rn.test(String(x[0])) && rc.test(String(x[1])));
  return r ? { n: String(r[0]), c: String(r[1]) } : { n, c };
}
function betaRichiedi_(token, minimo) {
  if (!BETA_PROTEGGI) return betaSessione_(token) || { nome: '', comando: '', livello: BETA_SUPER };
  const s = betaSessione_(token);
  if (!s) throw new Error('ACCESSO: questa azione richiede l\'accesso con password');
  if (s.livello < minimo) throw new Error('ACCESSO: serve il livello "' + BETA_LIVELLI[minimo] + '" (tu: ' + BETA_LIVELLI[s.livello] + ')');
  return s;
}

// e-mail della persona (Elenco_Filtrato o Elenco_Filtrato_NONVVF), per il codice
function betaEmail_(nome, comando) {
  const u = betaTrovaUtente_(nome, comando, false);
  if (u.r && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(u.r[13] || ''))) return String(u.r[13]).trim();   // e-mail corretta dall'utente
  return betaEmailArchivio_(nome, comando);
}
function betaRigaArchivio_(nome, comando) {   // riga di Elenco_Filtrato / _NONVVF della persona
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  for (const f of ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF']) {
    const v = betaElenco_(f);
    for (let r = v.length - 1; r >= 1; r--) {
      if (String(v[r][1]).split(' - ')[0].trim() !== String(nome).trim()) continue;
      if (f === 'Elenco_Filtrato' && String(v[r][2]).trim() !== String(comando).trim()) continue;
      return v[r];
    }
  }
  return null;
}
function betaEmailArchivio_(nome, comando) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  for (const f of ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF']) {
    const v = betaElenco_(f);
    for (let r = v.length - 1; r >= 1; r--) {
      if (String(v[r][1]).split(' - ')[0].trim() !== String(nome).trim()) continue;
      if (f === 'Elenco_Filtrato' && String(v[r][2]).trim() !== String(comando).trim()) continue;
      const m = String(v[r][4] || '').trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return m;
    }
  }
  return '';
}
const betaMaschera_ = m => m.replace(/^(.)(.*)(@.*)$/, (x, a, b, c) => a + '*'.repeat(Math.min(6, b.length)) + c);

// Direzione regionale di un Comando (per i Referenti di Direzione)
function betaDirezione_(comando) {
  if (/^direzione/i.test(comando)) return String(comando).trim();
  try {
    const ss = SpreadsheetApp.openById(BETA_DB_ID);
    const tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), h = tab[0].map(x => String(x).trim());
    const sg = ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().map(r => String(r[0]).trim());
    const i = sg.indexOf(String(comando).trim()), k = h.indexOf('Direzione VVF');
    const d = i >= 0 && k >= 0 ? String(tab[i][k]).trim() : '';
    return /^direzione/i.test(d) ? d : '';
  } catch (e) { return ''; }
}
function betaPuoGestire_(admin, nome, comando, livello) {   // può decidere su quell'utente e quel livello?
  if (admin.livello >= BETA_SUPER) return livello <= BETA_GEN;
  if (admin.livello >= BETA_GEN) return livello <= BETA_DIR;
  if (admin.livello === BETA_DIR) { const d = betaDirezione_(admin.comando); return livello <= 3 && !!d && (betaDirezione_(comando) === d || comando === d); }   // tutti i Comandi della sua Direzione
  if (admin.livello >= 2) return livello <= 1 && String(comando).trim() === String(admin.comando).trim();   // solo il suo Comando
  return false;
}
// Una richiesta la decide (approva o rifiuta) SOLO chi ha un livello superiore a quello chiesto; lo stesso per chi ha già un livello:
// conta il più alto tra livello attuale e livello chiesto. Vale anche per inviti e password temporanee (solo il livello attuale).
function betaLivelloFoglio_(nome, r) { return betaSuper_(nome) ? BETA_SUPER : (r ? Number(r[2]) || 0 : 0); }
function betaChiDecide_(liv) { return liv >= BETA_GEN ? 'un Super amministratore' : liv >= BETA_DIR ? 'il Referente nazionale o un Super amministratore'
  : liv >= 2 ? 'il Referente di Direzione, il Referente nazionale o un Super amministratore' : 'il Referente di Comando o un livello superiore'; }
function betaVerificaSuperiore_(admin, nome, comando) {   // inviti e password: mai su chi ha un livello pari o superiore
  if (!betaPuoGestire_(admin, nome, comando, 0)) throw new Error('Utente fuori dal tuo ambito');
  const l = betaLivelloFoglio_(nome, betaTrovaUtente_(nome, comando, false).r);
  if (l > 0 && !betaPuoGestire_(admin, nome, comando, l)) throw new Error('🔒 ' + nome + ' è ' + BETA_LIVELLI[l] + ': serve un livello superiore al suo');
}

// ---- stato di un utente all'accesso
function betaStatoUtente_(nome, comando) {
  const u = betaTrovaUtente_(nome, comando, false);
  const { livello, base } = betaLivelli_(nome, comando);
  return { livello, base, nomeLivello: BETA_LIVELLI[livello], haPassword: !!(u.r && u.r[9]), quiescenza: betaQuiescente_(nome, comando), quiescenzaRichiesta: betaQuiescenzaRichiesta_(nome, comando), quiescenzaDal: betaQuiescProgrammata_(nome, comando), tolto: betaTolto_(nome, comando),
           richiesta: u.r && u.r[3] !== '' ? { livello: Number(u.r[3]), motivo: u.r[4], data: u.r[5] } : null,
           email: betaMaschera_(betaEmail_(nome, comando) || '') };
}
// ---- accesso con password
function betaAccedi_(d) {
  const u = betaTrovaUtente_(d.nome, d.comando, false);
  if (!u.r || !u.r[9]) throw new Error('Password non ancora impostata: usa "Crea / recupera password"');
  if (Number(u.r[12]) >= 8) throw new Error('Troppi tentativi: recupera la password con il codice via e-mail');
  if (betaImpronta_(u.r[8], String(d.password || '')) !== u.r[9]) {
    u.sh.getRange(u.riga, 13).setValue(Number(u.r[12] || 0) + 1);
    throw new Error('Password errata');
  }
  u.sh.getRange(u.riga, 13).setValue(0);
  return Object.assign({ token: betaFirma_(d.nome, d.comando) }, betaStatoUtente_(d.nome, d.comando));
}
// ---- codice via e-mail (crea o recupera password)
function betaInviaCodice_(d) {
  const mail = betaEmail_(d.nome, d.comando);
  if (!mail) throw new Error('Nessuna e-mail valida in archivio: chiedi al Referente del tuo Comando una password temporanea, oppure aggiorna i tuoi dati');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const u = betaTrovaUtente_(d.nome, d.comando, true);
    if (u.r[11] && new Date(u.r[11]).getTime() - 14 * 60000 > Date.now()) throw new Error('Codice appena inviato: attendi un minuto');
    const codice = String(Math.floor(100000 + Math.random() * 900000));
    u.sh.getRange(u.riga, 11, 1, 3).setValues([[betaImpronta_('codice', codice), new Date(Date.now() + 15 * 60000), 0]]);
    MailApp.sendEmail(mail, 'P.U.M.A. - codice di accesso ' + codice,
      'Ciao ' + d.nome + ',\n\nil tuo codice per impostare la password di P.U.M.A. è:\n\n    ' + codice + '\n\nVale 15 minuti. Se non l\'hai richiesto tu, ignora questo messaggio.\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti', { name: BETA_MITTENTE });
    return { email: betaMaschera_(mail) };
  } finally { lock.releaseLock(); }
}
function betaImpostaPassword_(d) {
  const pw = String(d.password || '');
  if (pw.length < 8) throw new Error('La password deve avere almeno 8 caratteri');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (d.invito) { const x = betaLeggiInvito_(d.invito); d.nome = x.nome; d.comando = x.comando; }
    const u = betaTrovaUtente_(d.nome, d.comando, false);
    if (!u.r || !u.r[10]) throw new Error('Richiedi prima il codice');
    if (new Date(u.r[11]).getTime() < Date.now()) throw new Error('Codice o invito scaduto: richiedine un altro');
    if (Number(u.r[12]) >= 5) throw new Error('Troppi tentativi: richiedi un nuovo codice');
    const atteso = d.invito ? betaImpronta_('invito', betaInvitoChiave_(d.invito)) : betaImpronta_('codice', String(d.codice || '').trim());
    if (atteso !== u.r[10]) { u.sh.getRange(u.riga, 13).setValue(Number(u.r[12] || 0) + 1); throw new Error(d.invito ? 'Invito già usato o sostituito da uno più recente' : 'Codice errato'); }
    const sale = Utilities.getUuid();
    u.sh.getRange(u.riga, 9, 1, 5).setValues([[sale, betaImpronta_(sale, pw), '', '', 0]]);
  } finally { lock.releaseLock(); }
  return Object.assign({ token: betaFirma_(d.nome, d.comando) }, betaStatoUtente_(d.nome, d.comando));
}
const betaEsterno_ = comando => !!comando && !/^(comando|direzione)/i.test(String(comando).trim());   // utente esterno (altri enti): livello 0 fisso
function betaRichiediLivello_() {   // dal 28/12/2026 il livello non si chiede più (pagine vecchie ancora aperte)
  throw new Error('Il livello non si chiede: lo assegna direttamente chi ha un livello superiore. Puoi chiedere un ruolo da Area personale → Livello e ruoli (ricarica la pagina)');
}
// ---- gestione (Referenti e Super amministratori)
// codice fiscale e qualifica per nome+Comando (da Elenco_Filtrato), per le schermate di gestione (livelli, ruoli)
function betaAnagrafica_() {
  const c = CacheService.getScriptCache(), x = c.get('anagr1'); if (x) return JSON.parse(x);
  const o = {}; betaElenco_('Elenco_Filtrato').slice(1).forEach(r => {
    const nome = String(r[1] || '').split(' - ')[0].trim(), cf = String(String(r[1] || '').split(' - ')[1] || '').trim().toUpperCase(), com = String(r[2] || '').trim();
    if (nome && com) o[nome + '|' + com] = [cf, String(r[3] || '').trim()];
    if (nome && cf) o[nome + '|' + cf] = [cf, String(r[3] || '').trim()];
  });
  try { c.put('anagr1', JSON.stringify(o), 900); } catch (e) {}
  return o;
}
function betaUtenti_(d) {
  const a = betaRichiedi_(d.token, 2);
  const v = betaFoglioUtenti_().getDataRange().getValues().slice(1);
  const visibili = v.filter(r => r[0] && (a.livello >= BETA_GEN || betaPuoGestire_(a, r[0], r[1], 1)));
  let an = {}; try { an = betaAnagrafica_(); } catch (e) {}
  const turni = betaTurniPerCf_();
  const inElenco = new Set(); try { const p = betaPersone_(); [p.comandi, p.nonvvf, p.tolti].forEach(g => (g || []).forEach(c => c.persone.forEach(x => inElenco.add(x[0] + '|' + c.comando)))); } catch (e) {}
  const ruoli = {}; try { const m = betaMatriceRuoli_(), h = m[0].map(x => String(x).trim());   // ruoli di ogni persona: nome -> [{ ruolo, settore, ente }]
    m.slice(1).forEach(r => { if (r[0] && r[1]) r.forEach((c, i) => { if (i > 1 && c) String(c).split(/\n|,(?=\s*[A-Z])/).forEach(n => { n = n.split(' - ')[0].trim(); if (n) (ruoli[n] = ruoli[n] || []).push({ ruolo: r[0], settore: r[1], ente: h[i] }); }); }); }); } catch (e) {}
  return { admin: { livello: a.livello }, assistenza: betaElencoAssistenza_(a), utenti: visibili.map(r => ({
    fuori: inElenco.size > 0 && !inElenco.has(String(r[0]).trim() + '|' + String(r[1]).trim()),
    ruoli: (ruoli[String(r[0]).trim()] || []).filter(x => x.ente === String(r[1]).trim() || /^direzione/i.test(x.ente)),
    quiescenza: betaQuiescente_(r[0], r[1]),
    nome: r[0], comando: r[1], livello: betaSuper_(r[0]) ? BETA_SUPER : Number(r[2]) || 0, richiesta: r[3] === '' ? null : Number(r[3]), motivo: r[4],
    dataRichiesta: r[5] instanceof Date ? r[5].toISOString() : r[5], decisoDa: r[6], haPassword: !!r[9], k: r[15] || '',
    turno: turni[String((an[String(r[0]).trim() + '|' + String(r[1]).trim()] || [])[0] || '').trim().toUpperCase()] || '',
    cf: (an[String(r[0]).trim() + '|' + String(r[1]).trim()] || [])[0] || '', qual: (an[String(r[0]).trim() + '|' + String(r[1]).trim()] || [])[1] || '' })) };
}
function betaDecidi_(d) {
  const a = betaRichiedi_(d.token, 2);
  const liv = Number(d.livello);
  if (!d.rifiuta && liv > 0 && (betaEsterno_(d.comando) || betaQuiescente_(d.nome, d.comando))) throw new Error('Gli utenti esterni (altri enti) e il personale in quiescenza restano al livello base');
  if (!d.rifiuta && (liv === 1 || liv === 3)) throw new Error('ROP, ROR e Funzionario di Settore sono ruoli: si nominano da Gestione ruoli e si sommano al livello');
  if (!betaPuoGestire_(a, d.nome, d.comando, isNaN(liv) ? 0 : liv)) throw new Error('Non puoi assegnare questo livello a questo utente');
  if (betaSuper_(d.nome)) throw new Error('I Super amministratori non si modificano da qui');
  const u = betaTrovaUtente_(d.nome, d.comando, true);
  const alto = Math.max(betaLivelloFoglio_(d.nome, u.r), u.r[3] === '' ? 0 : Number(u.r[3]) || 0);   // livello attuale o chiesto
  if (alto > 0 && !betaPuoGestire_(a, d.nome, d.comando, alto)) throw new Error('🔒 Serve un livello superiore a ' + BETA_LIVELLI[alto] + ': decide ' + betaChiDecide_(alto));
  // d.livello = nuovo livello (accetta); d.rifiuta = true (respinge la richiesta e lascia il livello)
  const nuovo = d.rifiuta ? (Number(u.r[2]) || 0) : liv;
  u.sh.getRange(u.riga, 3, 1, 6).setValues([[nuovo, '', '', '', a.nome, new Date()]]);
  let invito = '';
  if (!d.rifiuta && nuovo > 0 && !u.r[9]) { try { invito = betaInvita_(d.nome, d.comando, a.nome).email; } catch (e) { invito = ''; Logger.log('Invito non inviato: ' + e); } }
  return { livello: nuovo, invito };
}
// ---- invito via mail: link firmato, valido 72 ore, usabile una volta (l'ultimo inviato annulla i precedenti)
function betaInvita_(nome, comando, da) {
  const mail = betaEmail_(nome, comando);
  if (!mail) throw new Error('Nessuna e-mail valida in archivio per ' + nome + ': usa la password temporanea');
  const chiave = Utilities.getUuid();
  const dati = b64u(JSON.stringify({ n: nome, c: comando, k: chiave, i: 1, e: Date.now() + BETA_INVITO_ORE * 3600000 }));
  const t = dati + '.' + b64u(Utilities.computeHmacSha256Signature(dati, betaSegreto_()));
  const u = betaTrovaUtente_(nome, comando, true);
  u.sh.getRange(u.riga, 11, 1, 3).setValues([[betaImpronta_('invito', chiave), new Date(Date.now() + BETA_INVITO_ORE * 3600000), 0]]);
  let api = ''; try { api = ScriptApp.getService().getUrl(); } catch (e) {}
  const link = BETA_URL_PAGINA + '?invito=' + encodeURIComponent(t) + (api ? '&api=' + encodeURIComponent(api) : '');
  const liv = BETA_LIVELLI[betaLivello_(nome, comando)];
  MailApp.sendEmail({ name: BETA_MITTENTE, to: mail, subject: 'P.U.M.A. - invito: imposta la tua password',
    htmlBody: '<p>Ciao <b>' + nome + '</b>,</p><p>' + (da ? da + ' ti ha' : 'Ti è stato') + ' abilitato in <b>P.U.M.A.</b> con il livello <b>' + liv + '</b>.</p>' +
      '<p>Per impostare la tua password apri questo link dal telefono:</p><p style="margin:18px 0"><a href="' + link + '" style="background:#c62828;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Imposta la password</a></p>' +
      '<p style="color:#666;font-size:12px">Il link vale ' + BETA_INVITO_ORE + ' ore e si può usare una volta sola. Se non ti aspettavi questo messaggio, ignoralo.</p><p style="color:#666;font-size:12px">P.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti</p>' });
  return { email: betaMaschera_(mail) };
}
function betaInvitoChiave_(t) {
  const [dati, firma] = String(t || '').split('.');
  if (!dati || !firma || b64u(Utilities.computeHmacSha256Signature(dati, betaSegreto_())) !== firma) throw new Error('link non valido');
  const o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(dati)).getDataAsString("UTF-8"));
  if (!o.i || o.e < Date.now()) throw new Error('link scaduto: chiedi un nuovo invito');
  return o.k;
}
function betaLeggiInvito_(t) {
  betaInvitoChiave_(t);
  const o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(String(t).split('.')[0])).getDataAsString("UTF-8"));
  const u = betaTrovaUtente_(o.n, o.c, false);
  if (!u.r || u.r[10] !== betaImpronta_('invito', o.k)) throw new Error('link già usato o sostituito da uno più recente');
  return Object.assign({ nome: o.n, comando: o.c }, betaStatoUtente_(o.n, o.c));
}
function betaPasswordTemporanea_(d) {
  const a = betaRichiedi_(d.token, 2);
  betaVerificaSuperiore_(a, d.nome, d.comando);
  const ch = 'abcdefghjkmnpqrstuvwxyz23456789'; let pw = '';
  for (let i = 0; i < 10; i++) pw += ch[Math.floor(Math.random() * ch.length)];
  const u = betaTrovaUtente_(d.nome, d.comando, true), sale = Utilities.getUuid();
  u.sh.getRange(u.riga, 9, 1, 5).setValues([[sale, betaImpronta_(sale, pw), '', '', 0]]);
  Logger.log('Password temporanea per ' + d.nome + ' impostata da ' + a.nome);
  return { password: pw };
}


// =====================================================================
// E-MAIL SBAGLIATA E ASSISTENZA
// =====================================================================
// Confronto: codice fiscale e cellulare devono coincidere con quelli in archivio.
// Se coincidono si salva la nuova e-mail (solo per l'accesso) e il codice parte lì.
function betaVerificaIdentita_(d) {
  const nuova = String(d.nuovaEmail || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuova)) throw new Error('Nuova e-mail non valida');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let u;
  try {
    u = betaTrovaUtente_(d.nome, d.comando, true);
    if (Number(u.r[14] || 0) >= 5) throw new Error('Troppi tentativi di verifica: contatta un amministratore');
    const r = betaRigaArchivio_(d.nome, d.comando);
    const cf = r ? String(r[1]).split(' - ')[1] || '' : '';
    const cifre = x => String(x || '').replace(/\D/g, '').replace(/^(0039|39)(?=3\d{8,9}$)/, '');
    const okCf = cf && cf.trim().toUpperCase() === String(d.cf || '').trim().toUpperCase();
    const okCell = r && cifre(r[5]).length >= 6 && cifre(r[5]) === cifre(d.cellulare);
    if (!okCf || !okCell) {
      u.sh.getRange(u.riga, 15).setValue(Number(u.r[14] || 0) + 1);
      throw new Error('I dati non coincidono con quelli registrati in P.U.M.A. (tentativi rimasti: ' + Math.max(0, 4 - Number(u.r[14] || 0)) + ')');
    }
    u.sh.getRange(u.riga, 14, 1, 2).setValues([[nuova, 0]]);
    u.sh.getRange(u.riga, 11, 1, 2).setValues([['', '']]);   // il vecchio codice (mandato alla mail sbagliata) non vale più
  } finally { lock.releaseLock(); }
  betaAvvisaAdmin_(d.nome, d.comando, 'E-mail di accesso corretta', d.nome + ' (' + d.comando + ') ha corretto l\'e-mail di accesso in ' + nuova + ' dopo la verifica di codice fiscale e cellulare.\nSe non è stato lui, reimposta la password dalla Gestione accessi.', false);
  return betaInviaCodice_({ nome: d.nome, comando: d.comando });
}

const BETA_FOGLIO_ASSISTENZA = 'BETA_Assistenza';
function betaFoglioAssistenza_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_ASSISTENZA);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_ASSISTENZA); sh.getRange(1, 1, 1, 8).setValues([['Data', 'Nome', 'Comando', 'Messaggio', 'Contatto', 'Stato', 'Chiusa da', 'Data chiusura']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
// destinatari: Super amministratori + Referenti del Comando / della Direzione della persona
function betaDestinatariAdmin_(nome, comando) {
  const out = new Set();
  BETA_SUPER_ADMIN.forEach(n => {
    const v = betaElenco_('Elenco_Filtrato');
    for (let r = v.length - 1; r >= 1; r--) if (String(v[r][1]).split(' - ')[0].trim().toLowerCase() === n.toLowerCase()) { const m = betaEmail_(n, v[r][2]); if (m) out.add(m); break; }
  });
  const dir = betaDirezione_(comando);
  betaFoglioUtenti_().getDataRange().getValues().slice(1).forEach(r => {
    const liv = Number(r[2]) || 0;
    if (((liv === 2 || liv === 3) && String(r[1]).trim() === String(comando).trim()) || (liv === BETA_DIR && dir && betaDirezione_(r[1]) === dir)) { const m = betaEmail_(r[0], r[1]); if (m) out.add(m); }
  });
  return [...out];
}
function betaAvvisaAdmin_(nome, comando, oggetto, testo, conLink) {
  const dest = betaDestinatariAdmin_(nome, comando);
  if (!dest.length) return 0;
  let api = ''; try { api = ScriptApp.getService().getUrl(); } catch (e) {}
  MailApp.sendEmail({ name: BETA_MITTENTE, to: dest.join(','), subject: 'P.U.M.A. - ' + oggetto + ': ' + nome,
    body: testo + (conLink ? '\n\nGestisci la richiesta: ' + BETA_URL_PAGINA + (api ? '?api=' + encodeURIComponent(api) : '') + '\n(Area personale → Gestione accessi)' : '') + '\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti' });
  return dest.length;
}
function betaAssistenza_(d) {
  const msg = String(d.messaggio || '').trim().slice(0, 1000), contatto = String(d.contatto || '').trim().slice(0, 120);
  if (!d.nome || !d.comando) throw new Error('Scegli prima il tuo nominativo');
  if (msg.length < 5) throw new Error('Descrivi il problema');
  const sh = betaFoglioAssistenza_(), v = sh.getDataRange().getValues();
  const recenti = v.slice(1).filter(r => r[1] === d.nome && r[0] instanceof Date && Date.now() - r[0].getTime() < 30 * 60000).length;
  if (recenti >= 2) throw new Error('Hai già inviato una richiesta: un amministratore ti contatterà');
  sh.appendRow([new Date(), d.nome, d.comando, msg, contatto, 'APERTA', '', '']);
  const n = betaAvvisaAdmin_(d.nome, d.comando, 'Problema di accesso',
    d.nome + ' (' + d.comando + ') chiede aiuto per l\'accesso a P.U.M.A.\n\nMessaggio: ' + msg + '\nContatto: ' + (contatto || 'non indicato') +
    '\nE-mail in archivio: ' + (betaEmailArchivio_(d.nome, d.comando) || 'nessuna'), true);
  return { avvisati: n };
}
function betaElencoAssistenza_(a) {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(BETA_FOGLIO_ASSISTENZA);
  if (!sh) return [];
  return sh.getDataRange().getValues().map((r, i) => ({ r, riga: i + 1 })).slice(1)
    .filter(x => x.r[5] === 'APERTA' && (a.livello >= BETA_GEN || betaPuoGestire_(a, x.r[1], x.r[2], 0)))
    .map(x => ({ riga: x.riga, data: x.r[0] instanceof Date ? x.r[0].toISOString() : x.r[0], nome: x.r[1], comando: x.r[2], messaggio: x.r[3], contatto: x.r[4] }));
}
function betaChiudiAssistenza_(d) {
  const a = betaRichiedi_(d.token, 2), sh = betaFoglioAssistenza_();
  const r = sh.getRange(Number(d.riga), 1, 1, 8).getValues()[0];
  if (!(a.livello >= BETA_GEN || betaPuoGestire_(a, r[1], r[2], 0))) throw new Error('Richiesta fuori dal tuo ambito');
  sh.getRange(Number(d.riga), 6, 1, 3).setValues([['CHIUSA', a.nome, new Date()]]);
  return { chiusa: true };
}


// ================= CANALI RADIO =================
// VHF provinciale del Comando organizzatore (COMANDI_TABELLA, "Canale Radio Comando")
// + canali VHF/UHF già usati nei Piani (per la combo con elenco)
function betaCanali_(comando) {
  const c = betaCacheLeggi_('canali');
  let usati = c ? JSON.parse(c) : null;
  if (!usati) {
    const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Piano_Di_Sicurezza');
    const v = sh.getDataRange().getDisplayValues(), h = v[0];
    const iV = h.indexOf('Canale Radio (VHF)'), iU = h.indexOf('Canale Radio di Squadra (UHF)');
    const conta = (i) => { const m = {}; v.slice(1).forEach(r => { const x = String(r[i] || '').trim(); if (x) m[x] = (m[x] || 0) + 1; }); return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 60); };
    usati = { vhf: iV >= 0 ? conta(iV) : [], uhf: iU >= 0 ? conta(iU) : [] };
    betaCacheScrivi_('canali', JSON.stringify(usati));
  }
  let vhfComando = '';
  if (comando) try {
    const ss = SpreadsheetApp.openById(BETA_DB_ID);
    const tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), h = tab[0].map(x => String(x).trim());
    const sg = ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().map(r => String(r[0]).trim());
    const i = sg.indexOf(String(comando).trim()), k = h.indexOf('Canale Radio Comando');
    if (i >= 0 && k >= 0) vhfComando = String(tab[i][k]).trim();
  } catch (e) {}
  return { vhfComando, vhfUsati: usati.vhf, uhfUsati: usati.uhf };
}


// ================= DOCUMENTI D'IMPIANTO =================
// Un documento (facoltativo) raggruppa più siti del territorio, scelti in base alle condizioni meteo,
// con un PDF allegato. Si associa all'addestramento in Pianifica; in Compila le coordinate arrivano dal sito scelto.
// Ambito: un Comando vede i suoi documenti e quelli della sua Direzione; una Direzione i suoi.
const BETA_FOGLIO_IMPIANTI = 'BETA_Impianti';
const BETA_COL_IMPIANTI = ['ID', 'Creato', 'Aggiornato', 'Livello', 'Ambito', 'Titolo', 'Descrizione', 'Siti', 'PDF id', 'PDF nome', 'Autore', 'Stato', 'Settore', 'Tipologia', 'Data documento'];
const BETA_FOGLIO_VISIONI = 'BETA_PreseVisione';
const BETA_CARTELLA_IMPIANTI = 'PUMA BETA - Documenti d\'impianto';

function betaFoglio_(nome, colonne) {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(nome);
  if (!sh) { sh = ss.insertSheet(nome); sh.appendRow(colonne); sh.setFrozenRows(1); sh.getRange(1, 1, 1, colonne.length).setFontWeight('bold'); }
  return sh;
}
function betaOggettoImpianto_(r) {
  let siti = []; try { siti = JSON.parse(r[7] || '[]'); } catch (e) {}
  return { id: r[0], creato: r[1] instanceof Date ? r[1].toISOString() : r[1], aggiornato: r[2] instanceof Date ? r[2].toISOString() : r[2],
           livello: r[3], ambito: r[4], titolo: r[5], descrizione: r[6], siti, pdfId: r[8], pdfNome: r[9], autore: r[10], stato: r[11], settore: r[12] || '',
           tipologia: r[13] || '', data: r[14] instanceof Date ? Utilities.formatDate(r[14], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[14] || ''),
           pdfUrl: r[8] ? 'https://drive.google.com/file/d/' + r[8] + '/view' : '' };
}
// documenti visibili per un Comando (i suoi e quelli della sua Direzione) o per una Direzione (i suoi)
function betaImpianti_(comando) {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(BETA_FOGLIO_IMPIANTI);
  if (!sh) return [];
  const cm = String(comando || '').trim(), dir = /^direzione/i.test(cm) ? cm : betaDirezione_(cm);
  return sh.getDataRange().getValues().slice(1).filter(r => r[0] && r[11] !== 'ARCHIVIATO').map(betaOggettoImpianto_).filter(o => {
    return o.livello === 'direzione' ? (!!dir && o.ambito === dir) : o.ambito === cm;
  }).sort((a, b) => String(a.titolo).localeCompare(String(b.titolo), 'it'));
}
function betaPuoModificareImpianto_(a, livello, ambito, settore) {
  if (a.livello >= BETA_GEN) return true;
  if (a.livello < 2) {   // Funzionario di Settore / ROP: solo il proprio Comando e i propri settori
    if (livello === 'direzione' || String(ambito).trim() !== String(a.comando).trim()) return false;
    return betaRuoliUtente_(a).some(r => r.ruolo !== 'Staff' && betaSettOk_(r.settore, settore));
  }
  const dirA = /^direzione/i.test(a.comando) ? a.comando : betaDirezione_(a.comando);
  if (livello === 'direzione') return (a.livello >= BETA_DIR || (a.livello === 3 && betaRuoliUtente_(a).some(r => r.regionale && betaSettOk_(r.settore, settore)))) && !!dirA && ambito === dirA;
  if (a.livello >= BETA_DIR) return !!dirA && (betaDirezione_(ambito) === dirA || ambito === dirA);
  return a.livello >= 2 && String(ambito).trim() === String(a.comando).trim();
}
function betaSalvaImpianto_(d) {
  const a = betaRichiedi_(d.token, 0), x = d.impianto || {};
  const livello = x.livello === 'direzione' ? 'direzione' : 'comando', ambito = String(x.ambito || '').trim(), settore = String(x.settore || '').trim().slice(0, 120);
  if (!ambito) throw new Error('Indica il Comando o la Direzione');
  if (!settore) throw new Error('Indica il settore del documento');
  if (!betaPuoModificareImpianto_(a, livello, ambito, settore)) throw new Error('🔒 Non puoi gestire documenti d\'impianto di ' + ambito);
  const titolo = String(x.titolo || '').trim().slice(0, 150);
  if (!titolo) throw new Error('Manca il titolo del documento');
  const siti = (x.siti || []).map(z => ({ nome: String(z.nome || '').trim().slice(0, 120), meteo: String(z.meteo || '').trim().slice(0, 120),
    coord: String(z.coord || '').trim().slice(0, 40), amb: String(z.amb || '').trim().slice(0, 40), eli: String(z.eli || '').trim().slice(0, 40), note: String(z.note || '').trim().slice(0, 300), categoria: String(z.categoria || '').trim().slice(0, 60), rischi: String(z.rischi || '').trim().slice(0, 1500),
    comune: String(z.comune || '').trim().slice(0, 80), sigla: String(z.sigla || '').trim().slice(0, 4), provincia: String(z.provincia || '').trim().slice(0, 60), regione: String(z.regione || '').trim().slice(0, 60), ammDi: String(z.ammDi || '').trim().slice(0, 40),
    immagini: (z.immagini || []).filter(f => f && f.id).slice(0, 6).map(f => ({ id: String(f.id), nome: String(f.nome || '').slice(0, 100) })),
    nuove: (z.nuove || []).slice(0, 6) })).filter(z => z.nome || z.coord);
  if (!siti.length) throw new Error('Inserisci almeno un sito con le coordinate');
  siti.forEach(z => { if (!/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(z.coord)) throw new Error('Coordinate non valide per il sito "' + (z.nome || '?') + '" (es. 44.2226, 12.0407)'); });
  siti.forEach(z => [['amb', 'Ritrovo ambulanza'], ['eli', 'Ritrovo elicottero']].forEach(p => { if (!z[p[0]]) delete z[p[0]]; else if (!/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(z[p[0]])) throw new Error(p[1] + ': coordinate non valide per il sito "' + (z.nome || '?') + '"'); }));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglio_(BETA_FOGLIO_IMPIANTI, BETA_COL_IMPIANTI), v = sh.getDataRange().getValues();
    let riga = x.id ? v.findIndex(r => r[0] === x.id) : -1, vecchio = riga > 0 ? v[riga] : null;
    if (vecchio && !betaPuoModificareImpianto_(a, vecchio[3], vecchio[4], vecchio[12])) throw new Error('🔒 Documento fuori dal tuo ambito');
    let pdfId = vecchio ? vecchio[8] : '', pdfNome = vecchio ? vecchio[9] : '';
    if (x.pdf && x.pdf.dati) {   // nuovo PDF allegato: va nella cartella dei documenti d'impianto su Drive
      const byt = Utilities.base64Decode(String(x.pdf.dati).replace(/^data:[^,]*,/, ''));
      if (byt.length > 15 * 1024 * 1024) throw new Error('PDF troppo grande (massimo 15 MB)');
      const it = DriveApp.getFoldersByName(BETA_CARTELLA_IMPIANTI), cart = it.hasNext() ? it.next() : DriveApp.createFolder(BETA_CARTELLA_IMPIANTI);
      const nome = String(x.pdf.nome || 'documento.pdf').replace(/[^\w\-. àèéìòù]+/g, '_').slice(0, 100);
      const f = cart.createFile(Utilities.newBlob(byt, 'application/pdf', nome));
      try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { Logger.log('Condivisione PDF: ' + e); }
      if (pdfId) { try { DriveApp.getFileById(pdfId).setTrashed(true); } catch (e) {} }
      pdfId = f.getId(); pdfNome = nome;
    } else if (x.togliPdf) { pdfId = ''; pdfNome = ''; }
    // immagini dei siti: le nuove vanno su Drive (cartella dei documenti d'impianto), quelle tolte nel cestino
    const tutteVecchie = []; if (vecchio) { try { JSON.parse(vecchio[7] || '[]').forEach(z => (z.immagini || []).forEach(f => tutteVecchie.push(f.id))); } catch (e) {} }
    let cartImg = null;
    siti.forEach(z => {
      z.nuove.forEach(n => {
        if (z.immagini.length >= 6 || !n || !n.dati) return;
        const byt = Utilities.base64Decode(String(n.dati).replace(/^data:[^,]*,/, ''));
        if (byt.length > 4 * 1024 * 1024) throw new Error('Immagine troppo grande per il sito "' + (z.nome || '?') + '" (massimo 4 MB)');
        if (!cartImg) { const it = DriveApp.getFoldersByName(BETA_CARTELLA_IMPIANTI); cartImg = it.hasNext() ? it.next() : DriveApp.createFolder(BETA_CARTELLA_IMPIANTI); }
        const nome = String(n.nome || 'foto.jpg').replace(/[^\w\-. àèéìòù]+/g, '_').slice(0, 100);
        const f = cartImg.createFile(Utilities.newBlob(byt, String(n.tipo || 'image/jpeg'), nome));
        try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { Logger.log('Condivisione immagine: ' + e); }
        z.immagini.push({ id: f.getId(), nome });
      });
      delete z.nuove;
    });
    const tenute = {}; siti.forEach(z => z.immagini.forEach(f => tenute[f.id] = 1));
    tutteVecchie.filter(i => !tenute[i]).forEach(i => { try { DriveApp.getFileById(i).setTrashed(true); } catch (e) {} });
    const ora = new Date(), id = vecchio ? vecchio[0] : 'IMP_' + Utilities.formatDate(ora, Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    const dataDoc = /^\d{4}-\d{2}-\d{2}$/.test(String(x.data || '')) ? "'" + x.data : Utilities.formatDate(ora, Session.getScriptTimeZone(), "'yyyy-MM-dd");
    const r = [id, vecchio ? vecchio[1] : ora, ora, livello, ambito, titolo, String(x.descrizione || '').slice(0, 3000), JSON.stringify(siti), pdfId, pdfNome, a.nome, 'ATTIVO', settore,
               String(x.tipologia || '').trim().slice(0, 120), dataDoc];
    if (sh.getLastColumn() < r.length) sh.getRange(1, 13, 1, 3).setValues([['Settore', 'Tipologia', 'Data documento']]).setFontWeight('bold');
    if (riga > 0) sh.getRange(riga + 1, 1, 1, r.length).setValues([r]); else sh.appendRow(r);
    return { impianto: betaOggettoImpianto_(r) };
  } finally { lock.releaseLock(); }
}
function betaArchiviaImpianto_(d) {
  const a = betaRichiedi_(d.token, 0), sh = betaFoglio_(BETA_FOGLIO_IMPIANTI, BETA_COL_IMPIANTI), v = sh.getDataRange().getValues();
  const i = v.findIndex(r => r[0] === d.id); if (i < 1) throw new Error('Documento non trovato');
  if (!betaPuoModificareImpianto_(a, v[i][3], v[i][4], v[i][12])) throw new Error('🔒 Documento fuori dal tuo ambito');
  sh.getRange(i + 1, 12).setValue('ARCHIVIATO'); sh.getRange(i + 1, 3).setValue(new Date());
  return { archiviato: true };
}
// presa visione del partecipante ("Dichiaro di aver letto") dopo aver scelto l'addestramento
function betaPresaVisione_(d) {
  if (!d.nome || !d.codice || !d.impianto) throw new Error('Dati della presa visione incompleti');
  const sh = betaFoglio_(BETA_FOGLIO_VISIONI, ['Data', 'Codice addestramento', 'Documento', 'Titolo', 'Nominativo', 'Comando', 'Registrato da']);
  const v = sh.getDataRange().getValues();
  if (v.some(r => r[1] === d.codice && r[2] === d.impianto && r[4] === d.nome)) return { gia: true };
  const s = betaSessione_(d.token);
  sh.appendRow([new Date(), String(d.codice).slice(0, 80), String(d.impianto).slice(0, 40), String(d.titolo || '').slice(0, 150), String(d.nome).slice(0, 80), String(d.comando || '').slice(0, 80), s ? s.nome : '']);
  return { registrata: true };
}
// Da eseguire UNA volta dall'editor (▶ Esegui) dopo l'aggiornamento: autorizza lo script a salvare i PDF su Drive
function betaAutorizzaDrive() {
  const it = DriveApp.getFoldersByName(BETA_CARTELLA_IMPIANTI);
  const c = it.hasNext() ? it.next() : DriveApp.createFolder(BETA_CARTELLA_IMPIANTI);
  Logger.log('Cartella pronta: ' + c.getUrl());
}


// ================= ACCESSO CON LE CREDENZIALI DIPARTIMENTALI (PREVISTO) =================
// Nome utente "nome.cognome" (la pagina toglie @vigilfuoco.it / @dipvvf.it; qui si ricompone l'indirizzo).
// La password la verifica un servizio dipartimentale (es. PUMA DIPVVF sulla rete VVF), da indicare in
// BETA_VERIFICA_VVF_URL: riceve {utente, email, password} e risponde {ok: true} se le credenziali sono giuste.
// Finché è vuoto l'accesso non è attivo.
const BETA_VERIFICA_VVF_URL = '';
function betaPersonaDaMail_(email) {
  const m = String(email || '').trim().toLowerCase();
  const uv = betaFoglioUtenti_().getDataRange().getValues();
  for (let i = uv.length - 1; i >= 1; i--) if (String(uv[i][13] || '').trim().toLowerCase() === m) return { nome: uv[i][0], comando: uv[i][1] };
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  for (const f of ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF']) {
    const v = betaElenco_(f);
    for (let r = v.length - 1; r >= 1; r--) if (String(v[r][4] || '').trim().toLowerCase() === m)
      return { nome: String(v[r][1]).split(' - ')[0].trim(), comando: f === 'Elenco_Filtrato' ? String(v[r][2]).trim() : (String(v[r][7] || '').trim() || String(v[r][2]).trim()) };
  }
  return null;
}
function betaAccediVVF_(d) {
  const utente = String(d.utente || '').trim().toLowerCase().replace(/@(vigilfuoco\.it|dipvvf\.it)$/, '');
  if (!/^[^\s@.]+(\.[^\s@.]+)+$/.test(utente)) throw new Error('Nome utente non valido: scrivi nome.cognome');
  if (!BETA_VERIFICA_VVF_URL) throw new Error('L\'accesso con le credenziali dipartimentali non è ancora attivo: accedi con il tuo nome e la password di P.U.M.A.');
  const email = utente + '@vigilfuoco.it';
  const r = UrlFetchApp.fetch(BETA_VERIFICA_VVF_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ utente, email, password: String(d.password || '') }) });
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (r.getResponseCode() !== 200 || !j.ok) throw new Error('Credenziali dipartimentali errate');
  const p = betaPersonaDaMail_(email);
  if (!p) throw new Error('Credenziali giuste, ma ' + email + ' non risulta nell\'elenco del personale di P.U.M.A.: registrati con la Profilazione');
  let qual = '', profilo = null;
  try { const a = betaRigaArchivio_(p.nome, p.comando); qual = a ? (/^-+$/.test(a[3]) ? '' : String(a[3] || '').trim()) : ''; } catch (e) {}
  try { profilo = betaLeggiProfilo_(p.nome, p.comando); } catch (e) {}
  return Object.assign({ token: betaFirma_(p.nome, p.comando), nome: p.nome, comando: p.comando, qual, profilo }, betaStatoUtente_(p.nome, p.comando));
}


// ================= GESTIONE RUOLI (Funzionario di Settore, ROP, Staff) =================
// Si legge la matrice RESPONSABILI_COMANDO (righe 32-88, una colonna per Comando) e si nomina aggiungendo una riga
// in "Gestione_Responsabili" del PUMA VVF Database Comandi, come fa il modulo "4b - NOMINA Ruoli Comando":
// le formule della matrice prendono, per Comando + Settore + Ruolo, la nomina più recente.
const BETA_DB_COMANDI_ID = '1IcfJqAYx9866RIwH4QVNQim4S-jdhoYI1g8fmvC4_Mc';
function betaPuoRuoli_(a, ente) {
  if (a.livello >= BETA_GEN) return true;
  const dirA = /^direzione/i.test(a.comando) ? a.comando : betaDirezione_(a.comando);
  if (/^direzione/i.test(ente)) return a.livello >= BETA_DIR && !!dirA && ente === dirA;
  if (a.livello >= BETA_DIR) return !!dirA && betaDirezione_(ente) === dirA;
  return a.livello >= 2 && String(ente).trim() === String(a.comando).trim();
}
const BETA_STAFF_MAX = 3;
// matrice aggiornata direttamente dal DB Comandi (foglio Responsabili, stesse righe di RESPONSABILI_COMANDO)
function betaMatriceDB_() { return SpreadsheetApp.openById(BETA_DB_COMANDI_ID).getSheetByName('Responsabili').getRange('A32:IO88').getDisplayValues(); }
// ---- NEVE GHIACCIO: ROP, Funzionario di Settore e ROR propri, FACOLTATIVI (in alcune regioni coincidono con quelli del SAF).
// Non sono nel DB Comandi: stanno nel foglio BETA_Ruoli_NEGH (Ente | Ruolo | Nominativo | Aggiornato | Da) e si aggiungono
// alla tabella dei responsabili come righe del settore «NEGH (Neve Ghiaccio)». Se non c'è nessuno, valgono quelli del SAF.
const BETA_NEGH = 'NEGH (Neve Ghiaccio)', BETA_SAF = 'SAF (Speleo Alpino Fluviale)';
const BETA_RUOLI_NEGH = ['Funzionario di Settore', 'Responsabile Operativo Provinciale', 'Responsabile Operativo Regionale'];
const BETA_RE_NEGH = /\bnegh\b|neve\s*-?\s*ghiaccio/i;
function betaFoglioRuoliNegh_() { return betaFoglio_('BETA_Ruoli_NEGH', ['Ente', 'Ruolo', 'Nominativo', 'Aggiornato', 'Da']); }
function betaMatriceFresca_() {
  const v = betaMatriceDB_();
  try {
    const ruoli = {}; betaFoglioRuoliNegh_().getDataRange().getDisplayValues().slice(1).forEach(r => { if (r[0] && r[1]) ruoli[String(r[0]).trim() + '|' + r[1]] = String(r[2] || '').trim(); });
    const righe = BETA_RUOLI_NEGH.map(ru => v[0].map((h, k) => k === 0 ? ru : k === 1 ? BETA_NEGH : (k >= 2 && ruoli[String(h).trim() + '|' + ru]) || ''));
    let dopo = -1; v.forEach((r, i) => { if (i && String(r[1]).trim() === BETA_SAF) dopo = i; });
    v.splice(dopo < 0 ? v.length : dopo + 1, 0, ...righe);
  } catch (e) { Logger.log('Ruoli NEGH: ' + e); }
  return v;
}
// settore per i ruoli: le tipologie Neve Ghiaccio hanno il loro (se nominato); i ruoli del SAF valgono anche per la Neve Ghiaccio
function betaSettoreRuolo_(tipologia) { return BETA_RE_NEGH.test(String(tipologia || '')) ? BETA_NEGH : betaSettoreDi_(tipologia); }
function betaSettOk_(ruoloSett, sett) { return !sett || ruoloSett === sett || (sett === BETA_NEGH && ruoloSett === BETA_SAF); }
function betaRuoli_(d) {
  const a = betaRichiedi_(d.token, 2), ente = String(d.comando || '').trim(), dir = /^direzione/i.test(ente);
  if (!betaPuoRuoli_(a, ente)) throw new Error('🔒 Non puoi gestire i ruoli di ' + ente);
  const v = betaMatriceFresca_(), col = v[0].findIndex(x => String(x).trim() === ente);
  if (col < 2) throw new Error(ente + ' non è nella tabella dei responsabili');
  const ruoli = v.slice(1).filter(r => r[0] && r[1]).map(r => ({ ruolo: r[0], settore: r[1],
    nomi: String(r[col] || '').split('\n').map(x => x.trim()).filter(Boolean),
    max: r[0] === 'Staff' ? BETA_STAFF_MAX : 1, facoltativo: r[1] === BETA_NEGH,
    modificabile: r[0] === 'Responsabile Operativo Regionale' ? dir : true }));
  let refTurno = {}, refTurnoTurni = {}; if (!dir) try { refTurno = betaRefTurniComando_(ente); refTurnoTurni = betaTurniRefComando_(ente); } catch (e) {}
  // qualifica di ogni nominato (dal codice fiscale, che sta nel nome "Cognome Nome - CF")
  let an = {}; try { an = betaAnagrafica_(); } catch (e) {}
  const qual = {}; ruoli.forEach(r => r.nomi.forEach(n => { const p = n.split(' - '), q = (an[p[0].trim() + '|' + String(p[1] || '').trim().toUpperCase()] || an[p[0].trim() + '|' + ente] || [])[1]; if (q) qual[n] = q; }));
  const tuttiT = betaTurniPerCf_(), turni = {}; ruoli.forEach(r => r.nomi.forEach(n => { const t = tuttiT[String(n.split(' - ')[1] || '').trim().toUpperCase()]; if (t) turni[n] = t; }));
  let corsi = [], istruttori = [];
  try { corsi = betaCorsiRuolo_(); istruttori = betaIstruttoriEnte_(ente); istruttori.forEach(x => { if (x.qual) qual[x.nome] = x.qual; const t = tuttiT[String(x.nome.split(' - ')[1] || '').trim().toUpperCase()]; if (t) turni[x.nome] = t; }); } catch (e) { Logger.log('Istruttori: ' + e); }
  return { comando: ente, direzione: dir, ruoli, refTurno, refTurnoTurni, qual, turni, corsi, istruttori };
}
// ---- ISTRUTTORI E FORMATORI: ruoli corso per corso (es. Istruttore SAF Basico ma non SAF Avanzato), si sommano a tutti gli altri.
// Non danno livelli né permessi. Foglio BETA_Istruttori: una riga per persona + corso + ruolo; seguono la persona se cambia Comando.
const BETA_RUOLI_CORSO = ['Istruttore', 'Formatore'];
const BETA_ISTR_COL = ['Nominativo', 'Corso', 'Ruolo', 'Stato', 'Ente', 'Aggiornato', 'Da'];
function betaCorsiRuolo_() {   // [{settore, corso}] dal foglio Formazione, più i corsi aggiunti dall'app
  const t = betaTipologiePerSettore_(), out = [];
  Object.keys(t).forEach(s => { if (/^(varie|formazione generale|piano di sicurezza)/i.test(s)) return; t[s].forEach(c => { if (!BETA_RE_SAF1A.test(c)) out.push({ settore: s, corso: c }); }); });
  BETA_CORSI_NUOVI.forEach(x => { const i = out.findIndex(c => x[0].test(c.corso)); if (i >= 0 && !out.some(c => c.corso === x[1])) out.splice(i + 1, 0, { settore: out[i].settore, corso: x[1] }); });
  return out;
}
function betaIstrRighe_() {   // solo le nomine attive
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Istruttori'); if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().map((r, i) => ({ r, riga: i + 2 })).filter(x => x.r[0] && x.r[3] === 'ATTIVO');
}
const betaCfDi_ = n => String(String(n || '').split(' - ')[1] || '').trim().toUpperCase();
function betaIstruttoriEnte_(ente) {   // chi è OGGI nel Comando; per la Direzione anche chi è nei suoi Comandi
  const l = betaIstrRighe_(); if (!l.length) return [];
  const per = {}; betaElenco_('Elenco_Filtrato').slice(1).forEach(r => { const cf = betaCfDi_(r[1]); if (cf) per[cf] = { nome: String(r[1]).trim(), comando: String(r[2]).trim(), qual: String(r[3] || '').trim() }; });
  const ok = betaInAmbito_({ livello: 0, comando: ente }, {}, /^direzione/i.test(ente) ? 'direzione' : 'comando');
  return l.map(x => { const p = per[betaCfDi_(x.r[0])]; return p && ok(p.comando) ? { nome: p.nome, comando: p.comando, qual: p.qual, corso: x.r[1], ruolo: x.r[2] } : null; }).filter(Boolean)
    .sort((a, b) => a.nome.localeCompare(b.nome) || b.ruolo.localeCompare(a.ruolo));
}
function betaIstruttoreUtente_(a) {
  const l = betaIstrRighe_().filter(x => x.r[0].split(' - ')[0].trim() === String(a.nome).trim()); if (!l.length) return [];
  const p = betaRigaArchivio_(a.nome, a.comando), cf = p ? betaCfDi_(p[1]) : ''; if (!cf) return [];
  return l.filter(x => betaCfDi_(x.r[0]) === cf).map(x => ({ corso: x.r[1], ruolo: x.r[2] }));
}
function betaNominaIstruttore_(d) {   // { comando, corso, ruoli: [], nome, azione }
  const a = betaRichiedi_(d.token, 2), ente = String(d.comando || '').trim(), corso = String(d.corso || ''), ruoli = [].concat(d.ruoli || []), rimuovi = d.azione === 'rimuovi';
  if (!betaPuoRuoli_(a, ente)) throw new Error('🔒 Non puoi gestire i ruoli di ' + ente);
  if (!ruoli.length || ruoli.some(r => BETA_RUOLI_CORSO.indexOf(r) < 0)) throw new Error('Scegli Istruttore, Formatore o entrambi');
  if (!rimuovi && !betaCorsiRuolo_().some(c => c.corso === corso)) throw new Error('Scegli il corso');
  const p = betaPersonaRuolo_(d.nome, ente); if (!p || !betaCfDi_(p.tutto)) throw new Error(d.nome + ' non risulta nel personale di ' + ente);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglio_('BETA_Istruttori', BETA_ISTR_COL), cf = betaCfDi_(p.tutto), log = betaFoglio_('BETA_Log_Ruoli', ['Data', 'Comando', 'Settore', 'Ruolo', 'Nominativo', 'Nominato da']);
    ruoli.forEach(ruolo => {
      const gia = betaIstrRighe_().filter(x => betaCfDi_(x.r[0]) === cf && x.r[1] === corso && x.r[2] === ruolo);
      if (rimuovi) gia.forEach(x => { sh.getRange(x.riga, 4).setValue('TOLTO'); sh.getRange(x.riga, 6, 1, 2).setValues([[new Date(), a.nome]]); });
      else if (!gia.length) sh.appendRow([p.tutto, corso, ruolo, 'ATTIVO', p.comando, new Date(), a.nome]);
      if (rimuovi ? gia.length : !gia.length) log.appendRow([new Date(), ente, corso, ruolo, (rimuovi ? 'RIMOSSO: ' : '') + p.tutto, a.nome]);
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  const istruttori = betaIstruttoriEnte_(ente), qual = {}; istruttori.forEach(x => { if (x.qual) qual[x.nome] = x.qual; });
  return { ok: true, istruttori, qual };
}
// persona "Cognome Nome - CF" del Comando, o di un Comando della Direzione
function betaPersonaRuolo_(nome, ente) {
  if (!/^direzione/i.test(ente)) { const r = betaRigaArchivio_(nome, ente); return r ? { tutto: String(r[1]).trim(), comando: ente } : null; }
  const v = betaElenco_('Elenco_Filtrato');
  for (let r = v.length - 1; r >= 1; r--) {
    if (String(v[r][1]).split(' - ')[0].trim() !== String(nome).trim()) continue;
    const c = String(v[r][2]).trim();
    if (c === ente || betaDirezione_(c) === ente) return { tutto: String(v[r][1]).trim(), comando: c };
  }
  return null;
}
function betaNominaRuolo_(d) {
  const a = betaRichiedi_(d.token, 2), ente = String(d.comando || '').trim(), ruolo = String(d.ruolo || ''), settore = String(d.settore || '');
  const rimuovi = d.azione === 'rimuovi';
  if (!betaPuoRuoli_(a, ente)) throw new Error('🔒 Non puoi gestire i ruoli di ' + ente);
  if (!['Funzionario di Settore', 'Responsabile Operativo Provinciale', 'Responsabile Operativo Regionale', 'Staff'].includes(ruolo)) throw new Error('Ruolo sconosciuto: ' + ruolo);
  const log = (nome) => betaFoglio_('BETA_Log_Ruoli', ['Data', 'Comando', 'Settore', 'Ruolo', 'Nominativo', 'Nominato da'])
    .appendRow([new Date(), ente, settore, ruolo, (rimuovi ? 'RIMOSSO: ' : '') + nome, a.nome]);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    // --- Neve Ghiaccio: ruoli facoltativi nel foglio BETA_Ruoli_NEGH
    if (settore === BETA_NEGH) {
      if (BETA_RUOLI_NEGH.indexOf(ruolo) < 0) throw new Error('Per la Neve Ghiaccio si nominano solo Funzionario di Settore, ROP e ROR');
      if (ruolo === 'Responsabile Operativo Regionale' && !/^direzione/i.test(ente)) throw new Error('Il ROR si nomina dalla Direzione');
      let p = { tutto: '' };
      if (!rimuovi) { p = betaPersonaRuolo_(d.nome, ente); if (!p) throw new Error(d.nome + ' non risulta nel personale di ' + ente); }
      const sh = betaFoglioRuoliNegh_(), vv = sh.getDataRange().getValues();
      const i = vv.findIndex((r, k) => k > 0 && String(r[0]).trim() === ente && r[1] === ruolo);
      const riga = [ente, ruolo, p.tutto, new Date(), a.nome];
      if (i > 0) sh.getRange(i + 1, 1, 1, 5).setValues([riga]); else sh.appendRow(riga);
      log(p.tutto || d.nome || '');
      return rimuovi ? { ok: true } : { ok: true, nominato: p.tutto.split(' - ')[0] };
    }
    // --- ROR: foglio ROR del DB Comandi (Data, Comando, Direzione, Nominativo, Settore, Ruolo); vale l'ultima riga
    if (ruolo === 'Responsabile Operativo Regionale') {
      if (!/^direzione/i.test(ente)) throw new Error('Il ROR si nomina dalla Direzione');
      let p = { tutto: '', comando: '' };
      if (!rimuovi) { p = betaPersonaRuolo_(d.nome, ente); if (!p) throw new Error(d.nome + ' non risulta nel personale della ' + ente); }
      const sh = SpreadsheetApp.openById(BETA_DB_COMANDI_ID).getSheetByName('ROR');
      const colA = sh.getRange(21, 1, Math.max(1, sh.getLastRow() - 20), 1).getValues();
      let r = colA.findIndex(x => x[0] === '' || x[0] === null); r = r < 0 ? colA.length + 21 : r + 21;
      sh.getRange(r, 1, 1, 6).setValues([[new Date(), p.comando || ente, ente, p.tutto, settore, ruolo]]);
      log(p.tutto || d.nome || '');
      return { ok: true };
    }
    // --- Funzionario, ROP, Staff: righe di Gestione_Responsabili (come il modulo "4b - NOMINA Ruoli Comando")
    const sh = SpreadsheetApp.openById(BETA_DB_COMANDI_ID).getSheetByName('Gestione_Responsabili');
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(x => String(x).trim().toLowerCase());
    const cP = h.indexOf('elenco personale ' + ente.toLowerCase()), cS = h.indexOf('settore'), cR = h.indexOf('ruolo'), cA = h.indexOf('che cosa vuoi fare?'), cApp = h.indexOf('comando/direzione appartenenza');
    if (cP < 0 || cS < 0 || cR < 0) throw new Error('Colonne di Gestione_Responsabili non trovate per ' + ente);
    const n = sh.getLastRow() - 1, v = n > 0 ? sh.getRange(2, 1, n, h.length).getValues() : [];
    const righe = v.map((r, i) => ({ i, t: r[0] instanceof Date ? r[0].getTime() : 0, nome: String(r[cP] || '').trim() }))
      .filter(x => x.nome && String(v[x.i][cS]).trim() === settore && String(v[x.i][cR]).trim() === ruolo).sort((x, y) => y.t - x.t);
    const attuali = [...new Set(righe.map(x => x.nome))].slice(0, ruolo === 'Staff' ? BETA_STAFF_MAX : 1);
    const svuota = tieni => righe.forEach(x => { if (!tieni.includes(x.nome)) sh.getRange(x.i + 2, cP + 1).setValue(''); });
    if (rimuovi) {
      // si tolgono le nomine della persona e quelle più vecchie fuori dall'elenco, così non ricompaiono
      const via = attuali.find(x => x.split(' - ')[0].trim() === String(d.nome).trim()) || d.nome;
      svuota(attuali.filter(x => x !== via)); log(via);
      return { ok: true };
    }
    const p = betaPersonaRuolo_(d.nome, ente);
    if (!p) throw new Error(d.nome + ' non risulta nel personale di ' + ente);
    if (attuali.includes(p.tutto)) throw new Error(d.nome + ' ha già questo ruolo');
    if (ruolo === 'Staff' && attuali.length >= BETA_STAFF_MAX) throw new Error('Lo Staff ha già ' + BETA_STAFF_MAX + ' persone: togline una prima');
    if (ruolo === 'Staff') svuota(attuali);   // le nomine di Staff già rimpiazzate non devono tornare
    const r = new Array(h.length).fill('');
    r[0] = new Date(); if (cA >= 0) r[cA] = '4b - NOMINA Ruoli Comando'; if (cApp >= 0) r[cApp] = ente;
    r[cP] = p.tutto; r[cS] = settore; r[cR] = ruolo;
    sh.appendRow(r); log(p.tutto);
    return { ok: true, nominato: p.tutto.split(' - ')[0] };
  } finally { lock.releaseLock(); CacheService.getScriptCache().remove('matrRuoli'); }
}

// ================= RICHIESTA DI UN RUOLO =================
// Il LIVELLO non si chiede: lo assegna direttamente chi ha un livello superiore. Il RUOLO invece lo può chiedere qualsiasi VVF:
// ROP e Funzionario di Settore del Comando → decide il Referente di Comando; ROR e Funzionario di Settore Regionale → il Referente di Direzione
// (sempre anche un livello superiore). All'approvazione è la stessa nomina di Gestione ruoli.
const BETA_RICR_COL = ['ID', 'Chiesto il', 'Nominativo', 'Codice fiscale', 'Comando', 'Ente', 'Ruolo', 'Settore', 'Motivo', 'Stato', 'Deciso da', 'Deciso il', 'Risposta'];
function betaFoglioRicR_() { return betaFoglio_('BETA_Richieste_Ruoli', BETA_RICR_COL); }
function betaRicRRighe_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Richieste_Ruoli'); if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, BETA_RICR_COL.length).getValues().map((r, i) => ({ r, riga: i + 2 }));
}
const betaRicRNome_ = (ruolo, ente) => BETA_RUOLI_CORSO.indexOf(ruolo) >= 0 ? ruolo : ruolo === 'Funzionario di Settore' ? 'Funzionario di Settore' + (/^direzione/i.test(ente) ? ' Regionale' : '') : ruolo === 'Responsabile Operativo Regionale' ? 'ROR' : 'ROP';
const betaRicRPulisci_ = x => String(x || '').replace(/^[=+\-@]/, "'").trim().slice(0, 300);
function betaRicROggetto_(x) { const r = x.r, iso = v => v instanceof Date ? v.toISOString() : '';
  return { id: r[0], il: iso(r[1]), nome: r[2], cf: r[3], comando: r[4], ente: r[5], ruolo: r[6], sigla: betaRicRNome_(r[6], r[5]), settore: r[7], motivo: r[8], stato: r[9], decisoDa: r[10], decisoIl: iso(r[11]), risposta: r[12] }; }
function betaRicRAttuale_(m, ente, ruolo, settore) {   // chi ha adesso quel ruolo
  const col = m[0].findIndex(x => String(x).trim() === ente), r = col < 2 ? null : m.slice(1).find(r => r[0] === ruolo && r[1] === settore);
  return r ? String(r[col] || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '' : '';
}
function betaRicRReferenti_(ente) {   // [nome, comando] dei Referenti che decidono per quell'ente
  const dir = /^direzione/i.test(ente);
  return betaFoglioUtenti_().getDataRange().getValues().slice(1).filter(r => { const l = Number(r[2]) || 0, c = String(r[1]).trim();
    return dir ? l === BETA_DIR && (c === ente || betaDirezione_(c) === ente) : l === 2 && c === ente; }).map(r => [String(r[0]).trim(), String(r[1]).trim()]);
}
function betaRicRMail_(dest, oggetto, testo) {
  const u = dest.filter((x, i, l) => BETA_EMAIL_RE.test(String(x || '')) && l.indexOf(x) === i); if (!u.length) return 0;
  MailApp.sendEmail({ name: BETA_MITTENTE, to: u.join(','), subject: 'P.U.M.A. - ' + oggetto, body: testo + '\n\n' + BETA_URL_PAGINA + '\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti' });
  return u.length;
}
function betaRicRMie_(a) {   // le proprie: in attesa, o decise negli ultimi 30 giorni
  const lim = Date.now() - 30 * 864e5;
  return { richieste: betaRicRRighe_().filter(x => x.r[2] === a.nome && x.r[4] === a.comando && (x.r[9] === 'IN ATTESA' || (x.r[9] !== 'ANNULLATA' && x.r[11] instanceof Date && x.r[11].getTime() > lim))).reverse().map(betaRicROggetto_),
    settori: betaSettori_(), corsi: betaCorsiRuolo_(), direzione: /^direzione/i.test(a.comando) ? a.comando : betaDirezione_(a.comando) };
}
function betaRuoloChiedi_(d) {   // { ruolo, regionale, settore, motivo }
  const a = betaRichiedi_(d.token, 0);
  if (betaEsterno_(a.comando) || betaQuiescente_(a.nome, a.comando)) throw new Error('Gli utenti esterni (altri enti) e il personale in quiescenza non possono avere ruoli');
  const ruolo = String(d.ruolo || ''), settore = String(d.settore || ''), motivo = betaRicRPulisci_(d.motivo), reg = ruolo === 'Responsabile Operativo Regionale' || (ruolo === 'Funzionario di Settore' && !!d.regionale);
  const perCorso = BETA_RUOLI_CORSO.indexOf(ruolo) >= 0;
  if (!perCorso && ['Funzionario di Settore', 'Responsabile Operativo Provinciale', 'Responsabile Operativo Regionale'].indexOf(ruolo) < 0) throw new Error('Scegli il ruolo');
  const ente = reg ? (/^direzione/i.test(a.comando) ? a.comando : betaDirezione_(a.comando)) : a.comando;
  if (!ente) throw new Error('Direzione di ' + a.comando + ' non trovata');
  if (!reg && !perCorso && /^direzione/i.test(ente)) throw new Error('In Direzione si chiede ROR o Funzionario di Settore Regionale');
  const m = betaMatriceFresca_();
  if (perCorso ? !betaCorsiRuolo_().some(c => c.corso === settore) : !m.slice(1).some(r => r[0] === ruolo && r[1] === settore)) throw new Error(perCorso ? 'Scegli il corso' : 'Scegli il settore');
  if (!motivo) throw new Error('Scrivi il motivo della richiesta');
  const p = betaPersonaRuolo_(a.nome, a.comando); if (!p) throw new Error('Non risulti nel personale di ' + a.comando + ': completa la Profilazione');
  const trovate = ((betaPersone_().comandi || []).find(c => c.comando === a.comando) || { persone: [] }).persone.filter(x => x[0] === a.nome), io = trovate.find(x => a.k && x[3] === a.k) || (trovate.length === 1 ? trovate[0] : null);
  const cf = String((io && io[5]) || '').trim().toUpperCase(); if (!cf) throw new Error('Codice fiscale non trovato: controlla I miei dati');
  if (perCorso ? betaIstrRighe_().some(x => betaCfDi_(x.r[0]) === cf && x.r[1] === settore && x.r[2] === ruolo) : betaRicRAttuale_(m, ente, ruolo, settore).toUpperCase().indexOf(cf) >= 0) throw new Error('Hai già questo ruolo');
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let id;
  try {
    const mie = betaRicRRighe_().filter(x => x.r[9] === 'IN ATTESA' && String(x.r[3]) === cf);
    if (mie.some(x => x.r[5] === ente && x.r[6] === ruolo && x.r[7] === settore)) throw new Error('Hai già chiesto questo ruolo: è in attesa');
    if (mie.length >= 10) throw new Error('Hai già 10 richieste in attesa: ritirane una prima');
    id = 'RU-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    betaFoglioRicR_().appendRow([id, new Date(), a.nome, cf, a.comando, ente, ruolo, settore, motivo, 'IN ATTESA', '', '', '']);
  } finally { lock.releaseLock(); }
  const cosa = betaRicRNome_(ruolo, ente) + ' · ' + settore + ' (' + ente + ')';
  betaRegistro_(a, 'RUOLO CHIESTO', id, 'ruoli', a.nome + ' · ' + cosa + ' · ' + motivo);
  try {
    const testo = a.nome + ' (' + a.comando + ') chiede il ruolo di ' + cosa + '.\nMotivo: ' + motivo + '\n\nLa richiesta si approva o si rifiuta in P.U.M.A.: Area Comando → Livelli e ruoli → Gestione ruoli.';
    let n = betaRicRMail_(betaRicRReferenti_(ente).map(x => betaEmailDaNome_(x[0], x[1])), 'richiesta di ruolo: ' + a.nome, testo);
    const dir = betaDirezione_(ente);   // Comando senza Referente: decide la Direzione
    if (!n && !reg && dir) n = betaRicRMail_(betaRicRReferenti_(dir).map(x => betaEmailDaNome_(x[0], x[1])), 'richiesta di ruolo: ' + a.nome, testo);
    if (!n) betaRicRMail_(BETA_SUPER_ADMIN.map(x => betaEmailDaNome_(x, '')), 'richiesta di ruolo: ' + a.nome, testo);
  } catch (e) { Logger.log('Mail richiesta ruolo: ' + e); }
  return Object.assign({ ok: true }, betaRicRMie_(a));
}
// Richieste che la persona può decidere. mia = tocca proprio a lei: Referente dell'ente, oppure chi sta sopra se l'ente non ne ha
function betaRicRElenco_(a) {
  const v = betaRicRRighe_().filter(x => x.r[9] === 'IN ATTESA' && betaPuoTrasf_(a, String(x.r[5])) && betaInComando_(x.r[2], String(x.r[3]), x.r[4])); if (!v.length) return [];
  const m = betaMatriceFresca_(), refs = {}, ha = e => e in refs ? refs[e] : (refs[e] = betaRicRReferenti_(e).length > 0);
  return v.map(x => { const o = betaRicROggetto_(x), dirEnte = /^direzione/i.test(o.ente), dir = dirEnte ? o.ente : betaDirezione_(o.ente);
    o.attuale = betaRicRAttuale_(m, o.ente, o.ruolo, o.settore).split(' - ')[0];
    o.mia = !dirEnte && ha(o.ente) ? a.base === 2 && a.comando === o.ente : ha(dir) ? a.base === BETA_DIR : a.base >= BETA_GEN;
    return o; });
}
function betaRuoloDecidi_(d) {   // { id, ok, motivo }
  const a = betaRichiedi_(d.token, 2), risposta = betaRicRPulisci_(d.motivo), lock = LockService.getScriptLock(); let r;
  const segna = (riga, v) => { const sh = betaFoglioRicR_(); sh.getRange(riga, 10, 1, 4).setValues([v]); SpreadsheetApp.flush(); };
  lock.waitLock(20000);
  try {
    const x = betaRicRRighe_().find(x => x.r[0] === d.id); if (!x) throw new Error('Richiesta non trovata');
    r = x.r; if (r[9] !== 'IN ATTESA') throw new Error('Richiesta già ' + String(r[9]).toLowerCase());
    if (!betaPuoTrasf_(a, String(r[5]))) throw new Error('🔒 Decide il Referente di ' + r[5] + ' (o un livello superiore)');
    if (!d.ok && !risposta) throw new Error('Scrivi il motivo del rifiuto');
    if (d.ok) {   // si nomina per nome: deve essere proprio la persona che l'ha chiesto (omonimi)
      const p = betaPersonaRuolo_(r[2], String(r[5]));
      if (!p || p.tutto.toUpperCase().indexOf(String(r[3])) < 0) throw new Error(r[2] + ' non risulta più in ' + r[5] + ', o c\'è un omonimo: usa Gestione ruoli');
    }
    segna(x.riga, [d.ok ? 'APPROVATA' : 'RIFIUTATA', a.nome, new Date(), risposta]);
  } finally { lock.releaseLock(); }
  if (d.ok) {
    try { if (BETA_RUOLI_CORSO.indexOf(r[6]) >= 0) betaNominaIstruttore_({ token: d.token, comando: r[5], corso: r[7], ruoli: [r[6]], nome: r[2] }); else betaNominaRuolo_({ token: d.token, comando: r[5], ruolo: r[6], settore: r[7], nome: r[2] }); }
    catch (e) { if (!/ha già questo ruolo/.test(String(e.message))) { const x = betaRicRRighe_().find(x => x.r[0] === d.id); if (x) segna(x.riga, ['IN ATTESA', '', '', '']); throw e; } }   // non riuscita: la richiesta resta aperta
  }
  const cosa = betaRicRNome_(r[6], r[5]) + ' · ' + r[7] + ' (' + r[5] + ')';
  betaRegistro_(a, d.ok ? 'RUOLO APPROVATO' : 'RUOLO RIFIUTATO', r[0], 'ruoli', r[2] + ' · ' + cosa + (risposta ? ' · ' + risposta : ''));
  try { betaRicRMail_([betaEmailDaNome_(r[2], r[4])], 'ruolo ' + (d.ok ? 'approvato' : 'non approvato'), 'Ciao ' + r[2] + ',\n\n' + (d.ok ? a.nome + ' ha approvato la tua richiesta: ora hai il ruolo di ' + cosa + '. Il tuo livello non cambia. Riapri P.U.M.A. per vederlo.' : 'la tua richiesta per il ruolo di ' + cosa + ' non è stata approvata da ' + a.nome + '.\nMotivo: ' + risposta)); } catch (e) { Logger.log('Mail ruolo: ' + e); }
  return { ok: true };
}
function betaRuoloAnnulla_(d) {
  const a = betaRichiedi_(d.token, 0), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const x = betaRicRRighe_().find(x => x.r[0] === d.id); if (!x || x.r[9] !== 'IN ATTESA') throw new Error('Richiesta non più in attesa');
    if (x.r[2] !== a.nome || x.r[4] !== a.comando) throw new Error('🔒 La ritira solo chi l\'ha fatta');
    betaFoglioRicR_().getRange(x.riga, 10, 1, 3).setValues([['ANNULLATA', a.nome, new Date()]]);
  } finally { lock.releaseLock(); }
  betaRegistro_(a, 'RUOLO: RICHIESTA RITIRATA', d.id, 'ruoli', a.nome);
  return Object.assign({ ok: true }, betaRicRMie_(a));
}

// ruoli (Funzionario di Settore, ROP, ROR, Staff) dell'utente nel proprio Comando, dalla tabella RESPONSABILI_COMANDO
function betaMatriceRuoli_() {
  const c = CacheService.getScriptCache(), k = 'matrRuoli';
  const x = c.get(k); if (x) return JSON.parse(x);
  const v = betaMatriceFresca_();
  try { c.put(k, JSON.stringify(v), 600); } catch (e) {}
  return v;
}
function betaRuoliUtente_(a) {
  const v = betaMatriceRuoli_(), com = String(a.comando).trim(), dir = /^direzione/i.test(com) ? com : betaDirezione_(com);
  const io = cella => String(cella || '').split(/\n|,(?=\s*[A-Z])/).some(n => n.split(' - ')[0].trim() === String(a.nome).trim());
  const out = [], cC = v[0].findIndex(x => String(x).trim() === com), cD = dir ? v[0].findIndex(x => String(x).trim() === dir) : -1;
  v.slice(1).forEach(r => {
    if (!r[0] || !r[1]) return;
    const reg = r[0] === 'Responsabile Operativo Regionale';
    if (cD >= 2 && io(r[cD])) out.push({ ruolo: r[0], settore: r[1], regionale: true, ambito: dir });   // ruoli di Direzione (ROR, Funzionario di Settore Regionale…)
    else if (cC >= 2 && cC !== cD && io(r[cC])) out.push({ ruolo: r[0], settore: r[1], regionale: reg, ambito: reg ? dir : com });
  });
  return out;
}
// tipologie d'addestramento (Formazione, colonna B) raggruppate per categoria/settore (colonna C)
function betaTipologiePerSettore_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Formazione'), o = {};
  if (!sh) return o;
  sh.getRange(2, 2, Math.max(1, sh.getLastRow() - 1), 2).getDisplayValues().forEach(r => { const t = String(r[0]).trim(), c = String(r[1]).trim(); if (t && c) (o[c] = o[c] || []).push(t); });
  return o;
}
function betaSettori_() { return [...new Set(betaMatriceRuoli_().slice(1).map(r => r[1]).filter(Boolean))]; }

// ---- Organigramma: Referenti (da BETA_Utenti) e ruoli per settore (tabella dei responsabili), vista Comando o Direzione
function betaOrganigramma_(d) {
  const a = betaRichiedi_(d.token, 2), ente = String(d.comando || '').trim(), dir = /^direzione/i.test(ente);
  if (!betaPuoRuoli_(a, ente) && !(dir && a.livello >= 2 && betaDirezione_(a.comando) === ente)) throw new Error('🔒 Non puoi vedere l\'organigramma di ' + ente);
  const v = betaMatriceFresca_(), riga0 = v[0].map(x => String(x).trim());
  const col = c => riga0.indexOf(c);
  const ruoliDi = c => { const k = col(c); if (k < 2) return [];
    return v.slice(1).filter(r => r[0] && r[1]).map(r => ({ ruolo: r[0], settore: r[1], nomi: String(r[k] || '').split('\n').map(x => x.trim().split(' - ')[0]).filter(Boolean) })).filter(r => r.nomi.length); };
  // Istruttori e Formatori, corso per corso, sotto il loro settore
  let istr = [], corsiR = []; try { istr = betaIstruttoriEnte_(ente); corsiR = istr.length ? betaCorsiRuolo_() : []; } catch (e) { Logger.log('Istruttori: ' + e); }
  const istrDi = c => { const o = {}; istr.filter(x => x.comando === c).forEach(x => { const k = x.ruolo + ' · ' + x.corso, s = corsiR.find(y => y.corso === x.corso); (o[k] = o[k] || { ruolo: k, settore: s ? s.settore : x.corso, nomi: [] }).nomi.push(x.nome.split(' - ')[0]); }); return Object.keys(o).map(k => o[k]); };
  const ut = betaFoglioUtenti_().getDataRange().getValues().slice(1);
  const refDi = (c, livelli) => ut.filter(r => String(r[1]).trim() === c && livelli.includes(Number(r[2]) || 0)).map(r => String(r[0]).trim());
  if (!dir) return { ente, direzione: false, referenti: refDi(ente, [2, 3]), ruoli: ruoliDi(ente).concat(istrDi(ente)) };
  const coms = riga0.filter(c => /^comando/i.test(c) && betaDirezione_(c) === ente);
  const refDir = ut.filter(r => (Number(r[2]) || 0) === 4 && (String(r[1]).trim() === ente || betaDirezione_(String(r[1]).trim()) === ente)).map(r => String(r[0]).trim());
  return { ente, direzione: true, referenti: refDir, ruoli: ruoliDi(ente).concat(istrDi(ente)),
           comandi: coms.map(c => ({ comando: c, referenti: refDi(c, [2, 3]), ruoli: ruoliDi(c).filter(r => r.ruolo !== 'Responsabile Operativo Regionale').concat(istrDi(c)) })) };
}



// ================= DESTINATARI DEL PIANO DELLE OPERAZIONI (al posto delle formule di Riepilogo_Stampa) =================
// Una configurazione per ente (scheda BETA_Destinatari), uguale per tutti nel Comando:
//   Comando   (la imposta il Referente di Comando): uffici a cui inviare (es. Sala Operativa, Ufficio Addestramento),
//             ROP e Funzionario di Settore del settore del piano, altri enti (solo informativa, senza PDF);
//   Direzione (la imposta il Referente di Direzione): ROR (e Funzionario di Settore Regionale) del settore, uffici (es. SO DIR).
// All'invio: A = Sala Operativa del Comando organizzatore, Responsabile Addestramento (IC) e Responsabile Manovre; CC = tutti gli altri.
const BETA_FOGLIO_DEST = 'BETA_Destinatari';
const BETA_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
function betaDestDefault_(dir) { return dir ? { uffici: [], ror: true, funzionario: true, soDir: true, soDirEmail: '' } : { uffici: [], rop: true, funzionario: true, altriEnti: [], testoAltriEnti: '' }; }
function betaDestLeggi_(ente) {
  const dir = /^direzione/i.test(ente), sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName(BETA_FOGLIO_DEST);
  if (sh && sh.getLastRow() > 1) {
    const r = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().find(x => String(x[0]).trim() === String(ente).trim());
    if (r) try { return Object.assign(betaDestDefault_(dir), JSON.parse(r[1])); } catch (e) {}
  }
  return betaDestDefault_(dir);
}
// nomi (senza CF) di un ruolo per settore nella colonna di un ente della tabella dei responsabili
function betaNomiRuolo_(v, ente, ruolo, settore) { return betaNomiRuoloT_(v, ente, ruolo, settore); }
function betaNomiRuoloT_(v, ente, ruolo, settore) {
  const k = v[0].findIndex(x => String(x).trim() === String(ente).trim()); if (k < 2) return [];
  const nS = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return [].concat(...v.slice(1).filter(r => r[0] === ruolo && (!settore || nS(r[1]) === nS(settore)))
    .map(r => String(r[k] || '').split('\n').map(x => x.trim().split(' - ')[0].trim()).filter(Boolean)));
}
// e-mail di una persona cercata per nome in tutto l'archivio (i ruoli regionali possono essere di qualsiasi Comando)
function betaEmailDaNome_(nome, comando) {
  let m = comando ? betaEmail_(nome, comando) : '';
  if (m) return m;
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  for (const f of ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF']) {
    const v = betaElenco_(f);
    for (let r = v.length - 1; r >= 1; r--) if (String(v[r][1]).split(' - ')[0].trim() === String(nome).trim() && BETA_EMAIL_RE.test(String(v[r][4]).trim())) return String(v[r][4]).trim();
  }
  return '';
}
function betaSettoreDi_(tipologia) {
  const t = String(tipologia || '').replace(/\s+/g, ' ').trim().toLowerCase(), o = betaTipologiePerSettore_();
  return Object.keys(o).find(k => o[k].some(x => String(x).replace(/\s+/g, ' ').trim().toLowerCase() === t)) || '';
}
// e-mail della Sala Operativa della Direzione (colonna "email SO DIR" della tabella dei Comandi della Direzione)
function betaSoDirTabella_(dir) {
  try {
    const ss = SpreadsheetApp.openById(BETA_DB_ID), tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), h = ss.getRangeByName('COMANDI_INTESTAZIONI').getDisplayValues()[0].map(x => String(x).trim());
    const sg = ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().map(r => String(r[0]).trim()), k = h.indexOf('email SO DIR'); if (k < 0) return '';
    let kd = h.indexOf('Direzione VVF'); if (kd < 0) kd = tab[0].map(x => String(x).trim()).indexOf('Direzione VVF');
    for (let i = 0; i < sg.length; i++) if (sg[i] && (sg[i] === dir || (kd >= 0 && String(tab[i][kd]).trim() === dir)) && String(tab[i][k] || '').trim()) return String(tab[i][k]).trim();
  } catch (e) {}
  return '';
}
function betaDestinatari_(d) {
  const a = betaRichiedi_(d.token, 2), ente = String(d.ente || '').trim(), dir = /^direzione/i.test(ente);
  if (!ente) throw new Error('Indica il Comando o la Direzione');
  if (!betaPuoRuoli_(a, ente)) throw new Error('🔒 Non puoi gestire i destinatari di ' + ente);
  const v = betaMatriceFresca_(), settori = betaSettori_();
  const ruoli = settori.map(st => dir
    ? { settore: st, ror: betaNomiRuolo_(v, ente, 'Responsabile Operativo Regionale', st), funzionario: betaNomiRuolo_(v, ente, 'Funzionario di Settore', st) }
    : { settore: st, rop: betaNomiRuolo_(v, ente, 'Responsabile Operativo Provinciale', st), funzionario: betaNomiRuolo_(v, ente, 'Funzionario di Settore', st) });
  return { ente, direzione: dir, config: betaDestLeggi_(ente), soDirTabella: dir ? betaSoDirTabella_(ente) : '', ruoli: ruoli.filter(r => (r.ror || r.rop || []).length || r.funzionario.length) };
}
function betaSalvaDestinatari_(d) {
  const a = betaRichiedi_(d.token, 2), ente = String(d.ente || '').trim(), dir = /^direzione/i.test(ente);
  if (!betaPuoRuoli_(a, ente)) throw new Error('🔒 Non puoi gestire i destinatari di ' + ente);
  const c = d.config || {}, pul = l => (l || []).map(u => ({ nome: String(u.nome || '').trim().slice(0, 80), email: String(u.email || '').trim().toLowerCase().slice(0, 120), soloPrimo: !!u.soloPrimo }))
    .filter(u => u.nome || u.email);
  const uffici = pul(c.uffici), altri = pul(c.altriEnti);
  const bad = uffici.concat(altri).find(u => !BETA_EMAIL_RE.test(u.email)); if (bad) throw new Error('E-mail non valida per "' + (bad.nome || bad.email) + '"');
  const sde = String(c.soDirEmail || '').trim().toLowerCase().slice(0, 200);
  if (dir && sde && sde.split(/[\s,;]+/).some(e => e && !BETA_EMAIL_RE.test(e))) throw new Error('E-mail non valida per la Sala Operativa della Direzione');
  const cfg = dir ? { uffici, ror: c.ror !== false, funzionario: c.funzionario !== false, soDir: c.soDir !== false, soDirEmail: sde }
                  : { uffici, rop: c.rop !== false, funzionario: c.funzionario !== false, altriEnti: altri, testoAltriEnti: String(c.testoAltriEnti || '').slice(0, 2000) };
  const sh = betaFoglio_(BETA_FOGLIO_DEST, ['Ente', 'Configurazione', 'Aggiornato', 'Da']);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
    const i = v.findIndex(r => String(r[0]).trim() === ente), riga = [ente, JSON.stringify(cfg), new Date(), a.nome];
    if (i >= 0) sh.getRange(i + 2, 1, 1, 4).setValues([riga]); else sh.appendRow(riga);
  } finally { lock.releaseLock(); }
  return { config: cfg };
}
// destinatari di un piano: { a: [...], cc: [...], altri: [...], testoAltri, elenco: [{ chi, email }] }
function betaDestinatariPiano_(comando, tipologia, personale) {
  const settore = betaSettoreRuolo_(tipologia), dir = betaDirezione_(comando), v = betaMatriceFresca_();
  // Neve Ghiaccio senza ROP / Funzionario / ROR propri: valgono quelli del SAF
  const betaNomiRuolo_ = (vv, ente, ruolo, st) => { const n = betaNomiRuoloT_(vv, ente, ruolo, st); return n.length || st !== BETA_NEGH ? n : betaNomiRuoloT_(vv, ente, ruolo, BETA_SAF); };
  const cC = betaDestLeggi_(comando), cD = dir ? betaDestLeggi_(dir) : null;
  const a = [], cc = [], elenco = [], visti = {};
  const metti = (lista, chi, email) => { email = String(email || '').trim().toLowerCase(); if (!BETA_EMAIL_RE.test(email) || visti[email]) return; visti[email] = 1; lista.push(email); elenco.push({ chi, email, a: lista === a }); };
  // Sala Operativa del Comando organizzatore (colonna "email SO" della tabella dei Comandi): sempre in A
  try {
    const ss = SpreadsheetApp.openById(BETA_DB_ID), tab = ss.getRangeByName('COMANDI_TABELLA').getDisplayValues(), h = ss.getRangeByName('COMANDI_INTESTAZIONI').getDisplayValues()[0].map(x => String(x).trim());
    const sg = ss.getRangeByName('COMANDI_SIGLA').getDisplayValues().map(r => String(r[0]).trim()), i = sg.indexOf(String(comando).trim()), k = h.indexOf('email SO');
    if (i >= 0 && k >= 0) String(tab[i][k] || '').split(/[\s,;]+/).forEach(e => metti(a, 'Sala Operativa ' + String(comando).replace(/^comando\s+/i, ''), e));
    var soDir = i >= 0 && h.indexOf('email SO DIR') >= 0 ? String(tab[i][h.indexOf('email SO DIR')] || '') : '';   // in CC, più sotto
  } catch (e) { Logger.log('email SO non letta: ' + e); }
  (personale || []).forEach(p => { if (/responsabile addestramento|responsabile tecnico manovre/i.test(p.funzione || '')) metti(a, (p.funzione.match(/responsabile[^)]*/i) || [''])[0] + ': ' + p.nome, betaEmailDaNome_(p.nome, p.appartenenza || comando)); });
  if (settore) {
    if (cC.rop) betaNomiRuolo_(v, comando, 'Responsabile Operativo Provinciale', settore).forEach(n => metti(cc, 'ROP ' + settore.split(' (')[0] + ': ' + n, betaEmailDaNome_(n, comando)));
    if (cC.funzionario) betaNomiRuolo_(v, comando, 'Funzionario di Settore', settore).forEach(n => metti(cc, 'Funzionario di Settore: ' + n, betaEmailDaNome_(n, comando)));
    if (cD && cD.ror) betaNomiRuolo_(v, dir, 'Responsabile Operativo Regionale', settore).forEach(n => metti(cc, 'ROR ' + settore.split(' (')[0] + ': ' + n, betaEmailDaNome_(n)));
    if (cD && cD.funzionario) betaNomiRuolo_(v, dir, 'Funzionario di Settore', settore).forEach(n => metti(cc, 'Funzionario di Settore Regionale: ' + n, betaEmailDaNome_(n)));
  }
  // Sala Operativa della Direzione: in CC se il Referente di Direzione la lascia spuntata (di base sì), con l'e-mail della tabella o quella indicata
  if (!cD || cD.soDir !== false) String((cD && cD.soDirEmail) || (typeof soDir === 'string' ? soDir : '') || '').split(/[\s,;]+/).forEach(e => metti(cc, 'Sala Operativa della Direzione (SO DIR)', e));
  (cC.uffici || []).forEach(u => metti(cc, u.nome || 'Ufficio', u.email));
  (cD ? cD.uffici || [] : []).forEach(u => metti(cc, (u.nome || 'Ufficio') + ' (Direzione)', u.email));
  if (!a.length && cc.length) { a.push(cc.shift()); elenco.forEach(x => { if (x.email === a[0]) x.a = true; }); }
  return { a, cc, altri: (cC.altriEnti || []).map(x => x.email).filter(e => BETA_EMAIL_RE.test(e)), testoAltri: cC.testoAltriEnti || '', elenco, settore };
}

// ================= RIORDINO DELL'ARCHIVIO SU DRIVE (solo Super amministratore) =================
// Cartella Archivio → Regione → Comando/Direzione → PDF. Il riordino:
//   · libretti (individuali e collettivi) e piani TEST → nel cestino di Drive (recuperabili per 30 giorni);
//   · piani → sottocartella dell'anno dentro il proprio Comando, con un titolo leggibile (il codice resta in fondo al nome);
//   · tutto il resto resta com'è.
// Prima si fa la PROVA (elenco delle azioni nel foglio BETA_Archivio_Riordino, nessuna modifica), poi l'ESECUZIONE a blocchi.
const BETA_ARCH_ROOT = '10LOGfBBqcJSTlAxhxZDoDM06UMDRuymq';
const BETA_ARCH_COL = ['Regione', 'Cartella', 'File', 'Id', 'Creato', 'Azione', 'Motivo', 'Anno', 'Nuovo nome', 'Esito'];
function betaArchivioClassifica_(nome, cartella, tip) {
  // già rinominato ("2026-10-13 · La Spezia · CHARLIE · … – 20261013_LIGSP_CHA_AVA.pdf"): si legge il codice originale in fondo
  const n = String(nome).replace(/^\d{4}-\d{2}-\d{2} · .* – (?=[^–]+$)/, '');
  if (/^L[A-Z]{2,}_|libretto/i.test(n)) return { azione: 'CESTINO', motivo: 'libretto' };
  if (/report|^R[A-Z]{1,}_Coll|riepilogo/i.test(n)) return { azione: 'CESTINO', motivo: 'report collettivo' };
  if (/(^|_)TEST(_|\b)/i.test(n)) return { azione: 'CESTINO', motivo: 'piano di test' };
  const com = String(cartella).replace(/^comando\s+/i, '');
  const natoDi = x => { x = String(x || '').toUpperCase(); return x ? (BETA_NATO.find(y => y.slice(0, 3) === x.slice(0, 3)) || x) : ''; };
  const tipDi = x => { x = String(x || '').toUpperCase(); return tip[x] || x; };
  let g, sq, ti, ver;
  // formato attuale: 20261204_LIGSP_CHA_BAS[_AGGIORNAMENTO][_1].pdf
  let m = n.match(/^(?:PIANIFICATO_)?(\d{8})_[A-Z]*_([A-Za-z]{0,3})[A-Za-z]*_([A-Za-z][A-Za-z0-9]*)(?:_AGGIORNAMENTO)?(?:_(\d+))?\.pdf$/i);
  if (m) { g = m[1]; sq = natoDi(m[2]); ti = tipDi(m[3]); ver = m[4]; }
  // formato vecchio: PG_20250604_SqFOXT_ADDSAF.pdf · PN_20241029_T_B___ADDSAF.pdf · IS_20241023_TAB_D_ADDSAF.pdf
  if (!m && (m = n.match(/^[A-Z]{2,3}\d?_(\d{8})_(?:Sq([A-Z]+)|T([A-Z_]+?))_+(?:ADD)?([A-Za-z]+)(?:_(\d+))?\.pdf$/i))) {
    g = m[1]; sq = m[2] ? natoDi(m[2]) : 'Turno ' + m[3].replace(/_/g, ''); ti = tipDi(m[4]); ver = m[5]; }
  // formato intermedio: AVA_Sq._ZUL_UMBTR_20260623.pdf · PN1_Sq._ALF_FRIPN_20260625.pdf
  if (!m && (m = n.match(/^([A-Za-z0-9]+)_Sq\.?_([A-Z]+)_[A-Z]+_(\d{8})(?:_(\d+))?\.pdf$/i))) {
    g = m[3]; sq = natoDi(m[2]); ti = tipDi(m[1]); ver = m[4]; }
  // senza separatori, turni vari: TR20240326TVADDSAF.pdf
  if (!m && (m = n.match(/^[A-Z]{2}(\d{8})TV(?:ADD)?([A-Za-z]+)\.pdf$/i))) { g = m[1]; sq = 'Turno ABCD'; ti = tipDi(m[2]); }
  if (!m) return { azione: 'LASCIA', motivo: 'nome non riconosciuto' };
  if (/^00\d{6}$/.test(g)) g = '20' + g.slice(2);   // anno scritto male nel nome (VT_00250514 → 2025-05-14)
  const titolo = [g.slice(0, 4) + '-' + g.slice(4, 6) + '-' + g.slice(6, 8), com, sq, ti].filter(Boolean).join(' · ') + (ver ? ' (agg. ' + ver + ')' : '');
  return { azione: 'PIANO', motivo: /^PIANIFICATO_/i.test(n) ? 'piano pianificato' : 'piano', anno: g.slice(0, 4), chiave: [com, g, sq, ti].join('|').toUpperCase(), ver: Number(ver) || 0, nuovo: (titolo + ' – ' + n.replace(/\.pdf$/i, '') + '.pdf').replace(/[\\/:*?"<>|]+/g, '-') };
}
function betaArchivioTipologie_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID), t = {};
  try {
    const ft = ss.getRangeByName('FOR_TABELLA').getDisplayValues(), h = ss.getRangeByName('FOR_INTESTAZIONI').getDisplayValues()[0].map(x => String(x).trim());
    const tp = ss.getRangeByName('FOR_TIPOLOGIA').getDisplayValues().map(r => String(r[0]).trim()), kS = h.indexOf('Sigla');
    tp.forEach((x, i) => { const sg = String(ft[i] && ft[i][kS] || '').trim().toUpperCase(); if (i && x && sg && !t[sg]) t[sg] = x.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); });
  } catch (e) {}
  return t;
}
function betaArchivioProva_(d) {
  betaRichiedi_(d.token, BETA_SUPER);
  const tip = betaArchivioTipologie_(), righe = [], root = DriveApp.getFolderById(BETA_ARCH_ROOT);
  const piani = {};   // doppioni: stesso Comando, giorno, squadra e tipologia → si tiene il più recente
  const visita = (cart, regione, comando) => {
    const fi = cart.getFiles();
    while (fi.hasNext()) { const f = fi.next(), c = betaArchivioClassifica_(f.getName(), comando, tip);
      const fatto = c.azione === 'PIANO' && cart.getName() === c.anno && f.getName() === c.nuovo;   // già a posto
      const riga = [regione, comando + (cart.getName() !== comando ? ' / ' + cart.getName() : ''), f.getName(), f.getId(), f.getDateCreated(), c.azione, c.motivo, c.anno || '', c.nuovo || '', ''];
      if (c.azione === 'PIANO') (piani[c.chiave] = piani[c.chiave] || []).push({ riga, fatto, ver: c.ver, t: f.getDateCreated().getTime() });
      else righe.push(riga); }
    const sub = cart.getFolders(); while (sub.hasNext()) visita(sub.next(), regione, comando);
  };
  const reg = root.getFolders();
  while (reg.hasNext()) { const r = reg.next(), coms = r.getFolders(); while (coms.hasNext()) { const c = coms.next(); visita(c, r.getName(), c.getName()); } }
  Object.keys(piani).forEach(k => {
    const l = piani[k].sort((a, b) => (b.t - a.t) || (b.ver - a.ver)), tieni = l[0];
    if (!tieni.fatto) righe.push(tieni.riga);
    l.slice(1).forEach(x => { x.riga[5] = 'CESTINO'; x.riga[6] = 'doppione (si tiene: ' + tieni.riga[2] + ')'; x.riga[7] = ''; x.riga[8] = ''; righe.push(x.riga); });
  });
  const ss = SpreadsheetApp.openById(BETA_DB_ID); let sh = ss.getSheetByName('BETA_Archivio_Riordino');
  if (sh) sh.clear(); else sh = ss.insertSheet('BETA_Archivio_Riordino');
  sh.getRange(1, 1, 1, BETA_ARCH_COL.length).setValues([BETA_ARCH_COL]).setFontWeight('bold'); sh.setFrozenRows(1);
  if (righe.length) sh.getRange(2, 1, righe.length, BETA_ARCH_COL.length).setValues(righe);
  const conta = {}; righe.forEach(r => { const k = r[5] + ' – ' + r[6]; conta[k] = (conta[k] || 0) + 1; });
  return { totale: righe.length, conta, foglio: 'BETA_Archivio_Riordino' };
}
// ---- riordino AUTOMATICO (timer ogni 10 minuti): i file nuovi dell'archivio vengono sistemati subito
//   libretti/report → cestino; piani → Comando › anno con titolo leggibile; doppioni (Comando, giorno, squadra, tipologia) → si tiene il più recente
function betaArchivioAutomatico() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    const pr = PropertiesService.getScriptProperties(), ora = Date.now();
    const da = Number(pr.getProperty('BETA_ARCH_ULTIMO')) || (ora - 86400000);
    const iso = new Date(da - 5 * 60000).toISOString().replace(/\.\d+Z$/, '');
    const tip = betaArchivioTipologie_(), visti = {};
    // la sintassi della ricerca cambia fra le versioni dell'API di Drive: si prova la più semplice, poi le altre
    let it = null;
    for (const q of ["mimeType = 'application/pdf' and trashed = false and modifiedDate > '" + iso + "'",
                     "mimeType = 'application/pdf' and trashed = false and modifiedTime > '" + iso + "'"]) {
      try { it = DriveApp.searchFiles(q); it.hasNext(); break; } catch (e) { it = null; }
    }
    if (!it) throw new Error('Ricerca dei file nuovi non riuscita');
    let n = 0;
    while (it.hasNext() && Date.now() - ora < 300000) {
      const f = it.next(); if (visti[f.getId()]) continue;
      const pos = betaArchivioPosizione_(f); if (!pos) continue;   // fuori dall'archivio
      const c = betaArchivioClassifica_(f.getName(), pos.comando.getName(), tip);
      try {
        if (c.azione === 'CESTINO') { f.setTrashed(true); n++; continue; }
        if (c.azione !== 'PIANO') continue;
        // stesso piano già presente? (cartella del Comando e cartelle anno)
        const gruppo = [], cartelle = [pos.comando], sub = pos.comando.getFolders();
        while (sub.hasNext()) { const x = sub.next(); if (/^\d{2,4}$/.test(x.getName())) cartelle.push(x); }
        cartelle.forEach(ca => { const fi = ca.getFiles(); while (fi.hasNext()) { const g = fi.next(), k = betaArchivioClassifica_(g.getName(), pos.comando.getName(), tip);
          if (k.azione === 'PIANO' && k.chiave === c.chiave) gruppo.push({ f: g, k, t: g.getDateCreated().getTime() }); } });
        gruppo.sort((a, b) => (b.t - a.t) || (b.k.ver - a.k.ver));
        gruppo.slice(1).forEach(x => { visti[x.f.getId()] = 1; try { x.f.setTrashed(true); n++; } catch (e) {} });
        const tieni = gruppo[0] || { f, k: c }; visti[tieni.f.getId()] = 1;
        const anno = betaArchivioCartellaAnno_(pos.comando, tieni.k.anno), padre = tieni.f.getParents().next();
        if (padre.getId() !== anno.getId()) tieni.f.moveTo(anno);
        if (tieni.f.getName() !== tieni.k.nuovo) tieni.f.setName(tieni.k.nuovo);
        n++;
      } catch (e) { console.warn('riordino automatico: ' + f.getName() + ': ' + e.message); }
    }
    pr.setProperty('BETA_ARCH_ULTIMO', String(ora));
    return n;
  } finally { lock.releaseLock(); }
}
// { regione, comando } se il file sta nell'archivio (Archivio › Regione › Comando [› anno]), altrimenti null
function betaArchivioPosizione_(f) {
  const ps = f.getParents(); if (!ps.hasNext()) return null;
  let cart = ps.next(); const catena = [cart];
  for (let i = 0; i < 4 && cart.getParents().hasNext(); i++) { cart = cart.getParents().next(); catena.push(cart); if (cart.getId() === BETA_ARCH_ROOT) break; }
  const k = catena.findIndex(x => x.getId() === BETA_ARCH_ROOT); if (k < 2) return null;
  return { regione: catena[k - 1], comando: catena[k - 2] };
}
function betaArchivioCartellaAnno_(com, anno) { const it = com.getFoldersByName(String(anno)); return it.hasNext() ? it.next() : com.createFolder(String(anno)); }
// accende/spegne il timer (solo Super amministratore); va anche lanciata una volta dall'editor per dare il permesso
function betaArchivioAutoImposta_(d) {
  betaRichiedi_(d.token, BETA_SUPER);
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'betaArchivioAutomatico').forEach(t => ScriptApp.deleteTrigger(t));
  if (d.acceso === false) return { acceso: false };
  ScriptApp.newTrigger('betaArchivioAutomatico').timeBased().everyMinutes(10).create();
  return { acceso: true, sistemati: betaArchivioAutomatico() || 0 };
}
function betaInstallaRiordinoAutomatico() {   // da lanciare dall'editor di Apps Script (concede anche il permesso)
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'betaArchivioAutomatico').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('betaArchivioAutomatico').timeBased().everyMinutes(10).create();
  return betaArchivioAutomatico();
}
// esecuzione a blocchi (circa 4 minuti per chiamata): la pagina la richiama finché non resta più nulla
function betaArchivioEsegui_(d) {
  betaRichiedi_(d.token, BETA_SUPER);
  const lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) throw new Error('Riordino già in corso');
  try {
    const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Archivio_Riordino');
    if (!sh || sh.getLastRow() < 2) throw new Error('Prima fai la prova del riordino');
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, BETA_ARCH_COL.length).getValues(), t0 = Date.now(), anni = {};
    let fatti = 0, errori = 0;
    for (let i = 0; i < v.length && Date.now() - t0 < 240000; i++) {
      const r = v[i]; if (r[9] || r[5] === 'LASCIA') continue;
      let esito = '';
      try {
        const f = DriveApp.getFileById(r[3]);
        if (r[5] === 'CESTINO') { f.setTrashed(true); esito = 'nel cestino'; }
        else if (r[5] === 'PIANO') {
          const padre = f.getParents().hasNext() ? f.getParents().next() : null;
          let com = padre; if (com && /^\d{2,4}$/.test(com.getName()) && com.getParents().hasNext()) com = com.getParents().next();   // già in una cartella anno
          const k = com.getId() + '|' + r[7];
          if (!anni[k]) { const it = com.getFoldersByName(String(r[7])); anni[k] = it.hasNext() ? it.next() : com.createFolder(String(r[7])); }
          if (!padre || padre.getId() !== anni[k].getId()) f.moveTo(anni[k]);
          if (r[8] && f.getName() !== r[8]) f.setName(r[8]);
          esito = 'spostato in ' + r[7] + ' e rinominato';
        }
        fatti++;
      } catch (e) { esito = 'ERRORE: ' + e.message; errori++; }
      sh.getRange(i + 2, 10).setValue(esito);
    }
    const restanti = sh.getRange(2, 6, sh.getLastRow() - 1, 5).getValues().filter(x => x[0] !== 'LASCIA' && !x[4]).length;
    return { fatti, errori, restanti };
  } finally { lock.releaseLock(); }
}


// ================= ASSOCIAZIONE A P.U.M.A. DIPVVF (futura versione sul dominio vigilfuoco.it) =================
// L'utente attuale (nominativo + Comando) si associa al suo indirizzo @vigilfuoco.it con DOPPIA conferma:
// un codice all'e-mail già registrata in P.U.M.A. e uno all'e-mail @vigilfuoco.it. A conferma fatta resta una
// chiave di importazione: P.U.M.A. DIPVVF la userà per portarsi dietro i dati già inseriti.
const BETA_FOGLIO_ASSOC = 'BETA_Associazioni';
const BETA_COL_ASSOC = ['Nome', 'Comando', 'E-mail P.U.M.A.', 'E-mail VVF', 'Stato', 'Impronta codice P.U.M.A.', 'Impronta codice VVF', 'Scadenza', 'Tentativi', 'Richiesta', 'Confermata', 'Chiave importazione'];
function betaAssocRiga_(nome, comando) {
  const sh = betaFoglio_(BETA_FOGLIO_ASSOC, BETA_COL_ASSOC), v = sh.getDataRange().getValues();
  for (let r = 1; r < v.length; r++) if (String(v[r][0]).trim() === String(nome).trim() && String(v[r][1]).trim() === String(comando).trim()) return { sh, riga: r + 1, r: v[r] };
  return { sh, riga: 0, r: null };
}
function betaAssociaStato_(d) {
  const a = betaRichiedi_(d.token, 0), x = betaAssocRiga_(a.nome, a.comando);
  if (!x.r) return { stato: '' };
  return { stato: x.r[4], emailVvf: x.r[3], emailPuma: betaMaschera_(String(x.r[2] || '')), confermata: x.r[10] instanceof Date ? x.r[10].toISOString() : '' };
}
function betaAssociaRichiedi_(d) {
  const a = betaRichiedi_(d.token, 0), vvf = String(d.emailVvf || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@vigilfuoco\.it$/.test(vvf)) throw new Error('Serve un indirizzo @vigilfuoco.it');
  const vecchia = betaEmail_(a.nome, a.comando);
  if (!vecchia) throw new Error('Nessuna e-mail registrata in P.U.M.A. per te: aggiorna prima "I miei dati"');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const x = betaAssocRiga_(a.nome, a.comando);
    if (x.r && x.r[4] === 'CONFERMATA' && String(x.r[3]).toLowerCase() === vvf) throw new Error('Associazione già confermata con questo indirizzo');
    if (x.r && x.r[9] instanceof Date && Date.now() - x.r[9].getTime() < 60000) throw new Error('Codici appena inviati: attendi un minuto');
    const cA = String(Math.floor(100000 + Math.random() * 900000)), cB = String(Math.floor(100000 + Math.random() * 900000)), ora = new Date();
    const riga = [a.nome, a.comando, vecchia, vvf, 'IN ATTESA', betaImpronta_('assocA', cA), betaImpronta_('assocB', cB), new Date(Date.now() + 30 * 60000), 0, ora, '', ''];
    if (x.riga) x.sh.getRange(x.riga, 1, 1, riga.length).setValues([riga]); else x.sh.appendRow(riga);
    const testo = (c, dove) => 'Ciao ' + a.nome + ',\n\nè stata chiesta l\'associazione del tuo utente P.U.M.A. (' + a.comando + ') all\'indirizzo ' + vvf +
      ', per portare i tuoi dati nella futura P.U.M.A. DIPVVF.\n\nIl codice da inserire nel campo "' + dove + '" è:\n\n    ' + c +
      '\n\nVale 30 minuti e serve insieme al codice inviato all\'altro indirizzo. Se non l\'hai chiesto tu, ignora questo messaggio: senza entrambi i codici non succede nulla.\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti';
    MailApp.sendEmail(vecchia, 'P.U.M.A. - associazione: codice 1 di 2', testo(cA, 'Codice dall\'e-mail P.U.M.A.'), { name: BETA_MITTENTE });
    MailApp.sendEmail(vvf, 'P.U.M.A. - associazione: codice 2 di 2', testo(cB, 'Codice dall\'e-mail @vigilfuoco.it'), { name: BETA_MITTENTE });
    return { emailPuma: betaMaschera_(vecchia), emailVvf: vvf };
  } finally { lock.releaseLock(); }
}
function betaAssociaConferma_(d) {
  const a = betaRichiedi_(d.token, 0), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const x = betaAssocRiga_(a.nome, a.comando);
    if (!x.r || x.r[4] !== 'IN ATTESA') throw new Error('Nessuna associazione in attesa: invia prima i codici');
    if (!(x.r[7] instanceof Date) || x.r[7].getTime() < Date.now()) throw new Error('Codici scaduti: inviane di nuovi');
    if (Number(x.r[8]) >= 5) throw new Error('Troppi tentativi: invia nuovi codici');
    const okA = betaImpronta_('assocA', String(d.codicePuma || '').trim()) === x.r[5], okB = betaImpronta_('assocB', String(d.codiceVvf || '').trim()) === x.r[6];
    if (!okA || !okB) { x.sh.getRange(x.riga, 9).setValue(Number(x.r[8] || 0) + 1); throw new Error(!okA && !okB ? 'Entrambi i codici sono errati' : !okA ? 'Codice dell\'e-mail P.U.M.A. errato' : 'Codice dell\'e-mail @vigilfuoco.it errato'); }
    x.sh.getRange(x.riga, 5, 1, 8).setValues([['CONFERMATA', '', '', '', 0, x.r[9], new Date(), Utilities.getUuid()]]);
    return { stato: 'CONFERMATA', emailVvf: x.r[3] };
  } finally { lock.releaseLock(); }
}



// ================= QUIESCENZA =================
// Chi va in quiescenza diventa come un utente esterno: tiene storico e libretto, può solo partecipare e chiedere attestati.
// La imposta il Referente di Comando, un amministratore, il ROP o il Funzionario di Settore del Comando;
// la persona può chiederla da sé (Area personale): resta RICHIESTA finché uno di loro non la conferma.
const BETA_FOGLIO_QUIESC = 'BETA_Quiescenza';
const BETA_QUIESC_COL = ['Nominativo', 'Comando', 'Chiave persona', 'Stato', 'Dal', 'Richiesta da', 'Data richiesta', 'Deciso da', 'Data decisione'];
function betaFoglioQuiesc_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID); let sh = ss.getSheetByName(BETA_FOGLIO_QUIESC);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_QUIESC); sh.getRange(1, 1, 1, BETA_QUIESC_COL.length).setValues([BETA_QUIESC_COL]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
let BETA_QUIESC_MEM = null;   // letta una volta per richiesta (l'elenco del personale la usa per migliaia di persone)
function betaQuiescRighe_() {   // ultima riga per persona (nome|comando), con cache breve
  if (BETA_QUIESC_MEM) return BETA_QUIESC_MEM;
  const c = CacheService.getScriptCache(), x = c.get('quiesc1'); if (x) return (BETA_QUIESC_MEM = JSON.parse(x));
  const v = betaFoglioQuiesc_().getDataRange().getDisplayValues(), m = {};
  for (let r = 1; r < v.length; r++) m[v[r][0].trim() + '|' + v[r][1].trim()] = { riga: r + 1, nome: v[r][0], comando: v[r][1], stato: v[r][3], dal: v[r][4], da: v[r][5], il: v[r][6], deciso: v[r][7], decisoIl: v[r][8] };
  try { c.put('quiesc1', JSON.stringify(m), 300); } catch (e) {}
  return (BETA_QUIESC_MEM = m);
}
function betaQuiescStato_(nome, comando) { return betaQuiescRighe_()[String(nome).trim() + '|' + String(comando).trim()] || null; }
// in quiescenza (come un utente non VVF) dal giorno DOPO la data indicata: fino a quel giorno resta personale VVF
function betaQuiescDalISO_(dal) {
  const t = String(dal || '').trim(); let m;
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function betaQuiescente_(nome, comando) {
  const q = betaQuiescStato_(nome, comando); if (!(q && q.stato === 'ATTIVA')) return false;
  const dal = betaQuiescDalISO_(q.dal); if (!dal) return true;
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') > dal;
}
function betaQuiescProgrammata_(nome, comando) {   // confermata ma non ancora iniziata: { dal }
  const q = betaQuiescStato_(nome, comando); if (!(q && q.stato === 'ATTIVA') || betaQuiescente_(nome, comando)) return null;
  return { dal: q.dal };
}
function betaQuiescenzaRichiesta_(nome, comando) { const q = betaQuiescStato_(nome, comando); return q && q.stato === 'RICHIESTA' ? { dal: q.dal, il: q.il } : null; }
function betaPuoQuiescenza_(a, comando) {
  if (betaPuoRuoli_(a, comando)) return true;   // Referente di Comando / Direzione, amministratori
  return (betaRuoliUtente_(a) || []).some(r => /funzionario di settore|responsabile operativo provinciale/i.test(r.ruolo) && !r.regionale && String(r.ambito || a.comando).trim() === String(comando).trim());
}
function betaQuiescScrivi_(riga, valori) {
  const sh = betaFoglioQuiesc_();
  if (riga) sh.getRange(riga, 1, 1, valori.length).setValues([valori]); else sh.appendRow(valori);
  CacheService.getScriptCache().remove('quiesc1'); BETA_QUIESC_MEM = null;
  betaPersoneSvuota_();
}
function betaQuiescenze_(d) {   // richieste e personale in quiescenza del Comando
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || a.comando).trim();
  if (!betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Non puoi gestire la quiescenza di ' + comando);
  const l = Object.values(betaQuiescRighe_()).filter(q => q.comando.trim() === comando && q.stato !== 'ANNULLATA');
  return { comando, richieste: l.filter(q => q.stato === 'RICHIESTA'), attive: l.filter(q => q.stato === 'ATTIVA') };
}
function betaQuiescenzaImposta_(d) {   // { nome, comando, dal, rientro? }
  const a = betaRichiedi_(d.token, 0), nome = String(d.nome || '').trim(), comando = String(d.comando || '').trim();
  if (!nome || !comando) throw new Error('Nominativo e Comando obbligatori');
  if (betaEsterno_(comando)) throw new Error('Solo per il personale VVF');
  const se = nome === String(a.nome).trim() && comando === String(a.comando).trim(), puo = betaPuoQuiescenza_(a, comando);
  if (!se && !puo) throw new Error('🔒 Non puoi gestire la quiescenza di ' + comando);
  const dal = /^\d{4}-\d{2}-\d{2}$/.test(String(d.dal || '')) ? d.dal : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const q = betaQuiescStato_(nome, comando), ora = new Date();
    if (d.rientro) {   // rientro in servizio (errore o richiesta ritirata)
      if (!q || q.stato === 'ANNULLATA') throw new Error('Nessuna quiescenza da annullare');
      if (!puo && !(se && q.stato === 'RICHIESTA')) throw new Error('Solo il Referente, il ROP o il Funzionario di Settore possono annullarla');
      betaQuiescScrivi_(q.riga, [nome, comando, se ? (BETA_K_REQ || '') : '', 'ANNULLATA', q.dal, q.da, q.il, a.nome, ora]);
      try { betaRegistro_(a, 'QUIESCENZA ANNULLATA', '', 'quiescenza', nome + ' · ' + comando); } catch (e) {}
      return { stato: 'ANNULLATA' };
    }
    if (q && q.stato === 'ATTIVA') throw new Error(nome + ' è già in quiescenza');
    const stato = puo ? 'ATTIVA' : 'RICHIESTA';
    betaQuiescScrivi_(q && q.stato === 'RICHIESTA' ? q.riga : 0, [nome, comando, se ? (BETA_K_REQ || '') : '', stato, dal, a.nome, ora, puo ? a.nome : '', puo ? ora : '']);
    try { betaRegistro_(a, 'QUIESCENZA ' + stato, '', 'quiescenza', nome + ' · ' + comando + ' · dal ' + dal); } catch (e) {}
    return { stato };
  } finally { lock.releaseLock(); }
}
function betaQuiescenzaDecidi_(d) {   // { nome, comando, ok }
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || '').trim(), nome = String(d.nome || '').trim();
  if (!betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Non puoi gestire la quiescenza di ' + comando);
  const q = betaQuiescStato_(nome, comando); if (!q || q.stato !== 'RICHIESTA') throw new Error('Nessuna richiesta in attesa');
  betaQuiescScrivi_(q.riga, [nome, comando, '', d.ok ? 'ATTIVA' : 'ANNULLATA', q.dal, q.da, q.il, a.nome, new Date()]);
  try { betaRegistro_(a, 'QUIESCENZA ' + (d.ok ? 'CONFERMATA' : 'RIFIUTATA'), '', 'quiescenza', nome + ' · ' + comando); } catch (e) {}
  return { stato: d.ok ? 'ATTIVA' : 'ANNULLATA' };
}

function betaPersoneSvuota_() { BETA_PERSONE_MEM = null; BETA_ELENCHI_MEM = null;
  try { const c = CacheService.getScriptCache(); c.put('persone7_gen', Utilities.getUuid(), 21600); c.removeAll(['persone7_n', 'anagr1']); } catch (e) {} }
// all'apertura della pagina, in sottofondo: se in Profilazione ci sono righe nuove arrivate da un'altra strada (es. il vecchio Modulo Google) l'elenco si rifà
function betaPersoneControlla_() {
  const c = CacheService.getScriptCache(), n = String(SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Profilazione').getLastRow());
  if (c.get('persone7_righe') !== n) { betaPersoneSvuota_(); c.put('persone7_righe', n, 21600); }
}

// ================= PERSONALE DEL COMANDO (aggiungere, togliere, sistemare) =================
// L'elenco viene da Elenco_Filtrato (le profilazioni); le modifiche del Comando stanno in BETA_Personale_Comando
// e si applicano sopra, senza toccare i fogli di produzione. Ultima azione per persona vince.
const BETA_PERSCOM_COL = ['Data', 'Azione', 'Nominativo', 'Codice fiscale', 'Comando', 'Qualifica', 'Nuovo nominativo', 'Nuovo Comando', 'Motivo', 'Da'];
function betaFoglioPersCom_() { return betaFoglio_('BETA_Personale_Comando', BETA_PERSCOM_COL); }
function betaPersComApplica_(ss, per, ord, alias) {
  const sh = ss.getSheetByName('BETA_Personale_Comando'); if (!sh || sh.getLastRow() < 2) return {};
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, BETA_PERSCOM_COL.length).getDisplayValues();
  const trova = (com, nome, cf) => Object.keys(per[com] || {}).filter(key => per[com][key].nome === nome && (!cf || !key.split('|')[1] || key.split('|')[1].trim().toUpperCase() === cf));
  const via = {};   // persone tolte, per poterle ripristinare uguali
  v.forEach(r => {
    const az = r[1], nome = String(r[2]).trim(), cf = String(r[3] || '').trim().toUpperCase(), com = String(r[4]).trim(); if (!nome || !com) return;
    if (az === 'RIPRISTINATO' && via[com + '|' + nome]) { const t = via[com + '|' + nome]; (per[com] = per[com] || {})[t.key] = t.p; delete via[com + '|' + nome]; }
    else if (az === 'AGGIUNTO' || az === 'RIPRISTINATO') {
      if (!trova(com, nome, cf).length) (per[com] = per[com] || {})[nome + '|' + cf] = { nome, qual: r[5] || '', o: ord[String(r[5]).trim()] || 99, alias: alias[cf] || '', k: cf ? betaChiavePersona_(cf) : '' };
    } else if (az === 'TOLTO') trova(com, nome, cf).forEach(key => { via[com + '|' + nome] = { key, p: per[com][key], motivo: r[8] }; delete per[com][key]; });
    else if (az === 'TRASFERITO' && via[com + '|' + nome]) {   // la persona tolta ha indicato il nuovo Comando al primo accesso
      const t = via[com + '|' + nome], nc = String(r[7] || '').trim(); delete via[com + '|' + nome];
      if (nc) (per[nc] = per[nc] || {})[t.key] = t.p;
    }
    else if (az === 'SISTEMATO') trova(com, nome, cf).forEach(key => {
      const p = per[com][key], nn = String(r[6] || '').trim(), nc = String(r[7] || '').trim();
      if (r[5]) { p.qual = r[5]; p.o = ord[String(r[5]).trim()] || 99; }
      if (nn) p.nome = nn;
      if (nc && nc !== com) { delete per[com][key]; (per[nc] = per[nc] || {})[p.nome + '|' + key.split('|')[1]] = p; }
    });
  });
  return via;
}
function betaPersonaleComando_(d) {
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || a.comando).trim();
  if (!betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Non puoi gestire il personale di ' + comando);
  betaPersoneSvuota_();   // qui si gestisce il personale: elenco riletto dal foglio, mai dalla copia in cache (fino a 6 ore), così ci sono anche gli ultimi registrati
  const g = (betaPersone_().comandi || []).find(x => x.comando === comando), q = betaQuiescenze_(d);
  let qual = []; try { qual = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Qualifiche').getDataRange().getDisplayValues().slice(1).map(r => String(r[0]).trim()).filter(Boolean); } catch (e) {}
  let tolti = [];
  try { const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Personale_Comando');
    if (sh && sh.getLastRow() > 1) { const ult = {}; sh.getRange(2, 1, sh.getLastRow() - 1, BETA_PERSCOM_COL.length).getDisplayValues().forEach(r => { if (String(r[4]).trim() === comando) ult[String(r[2]).trim() + '|' + String(r[3]).trim().toUpperCase()] = r; });
      tolti = Object.values(ult).filter(r => r[1] === 'TOLTO').map(r => ({ nome: r[2], cf: r[3] ? '*'.repeat(12) + String(r[3]).slice(-4) : '', qual: r[5], motivo: r[8], il: r[0], da: r[9] })); } } catch (e) {}
  const turni = {};   // turno e salto di ognuno (BETA_Profili)
  try { betaFoglioProfili_().getDataRange().getDisplayValues().slice(1).forEach(r => { if (String(r[1]).trim() === comando) turni[String(r[0]).trim()] = [r[2], r[3], String(r[8] || '').replace(/^V/, '')]; }); } catch (e) {}
  let nonIdonei = [], refTurno = {}, refTurnoTurni = {}; try { nonIdonei = betaNonIdonei_(comando); refTurno = betaRefTurniComando_(comando); refTurnoTurni = betaTurniRefComando_(comando); } catch (e) {}
  return { comando, persone: g ? g.persone : [], richieste: q.richieste, attive: q.attive, qualifiche: qual, tolti, turni, nonIdonei, refTurno, refTurnoTurni, puoRefTurno: betaPuoRuoli_(a, comando), puoTrasf: betaPuoTrasf_(a, comando), trasf: (() => { try { return betaTrasfElenco_(a, comando); } catch (e) { return { ricevute: [], fatte: [] }; } })() };
}
// ================= UNA PERSONA, UN SOLO COMANDO =================
// Il codice fiscale identifica la persona: può stare in un solo Comando o Direzione. Chi c'è già non si registra di nuovo;
// il cambio di sede lo fa il Referente (Personale del Comando → Sistema) e l'account con la password segue la persona.
function betaCercaCF_(cf) {   // dove risulta: [{ nome, comando, tipo: 'VVF' | 'ALTRO' | 'TOLTO', k }]
  cf = String(cf || '').trim().toUpperCase(); if (!cf) return [];
  const p = betaPersone_(), out = [];
  [['comandi', 'VVF'], ['nonvvf', 'ALTRO'], ['tolti', 'TOLTO']].forEach(([g, tipo]) => (p[g] || []).forEach(c => c.persone.forEach(x => { if (String(x[5] || '').trim().toUpperCase() === cf) out.push({ nome: x[0], comando: c.comando, tipo, k: x[3] || '' }); })));
  return out;
}
function betaControllaDoppia_(chi, x) {   // x = { cf, nome, comando, ente }; errore se la profilazione creerebbe un doppione
  const cf = String(x.cf || '').trim().toUpperCase(); if (!cf) return;
  const vvf = !x.ente || /vigili del fuoco/i.test(x.ente), es = betaCercaCF_(cf);
  if (!es.length) {
    if (!betaCfValido_(cf)) throw new Error('CODICE FISCALE: ' + cf + ' non è valido, controlla di averlo scritto bene');
    if (chi.nome && chi.nome.toLowerCase() === String(x.nome || '').trim().toLowerCase()) {   // la stessa persona con un altro codice fiscale
      const g = (betaPersone_().comandi || []).find(c => c.comando === chi.comando), io = g && g.persone.find(p => p[0] === chi.nome && (!chi.k || p[3] === chi.k));
      if (io && betaCfValido_(io[5])) throw new Error('CODICE FISCALE: è diverso da quello con cui sei registrato. Se quello registrato è sbagliato avvisa un amministratore');
    }
    return;
  }
  const e = es.find(p => p.tipo !== 'TOLTO') || es[0];
  const mio = !!chi.nome && es.some(p => p.nome === chi.nome && (p.comando === chi.comando || (chi.k && p.k === chi.k)));
  const gestisce = !!chi.nome && (chi.livello >= BETA_SUPER || es.some(p => p.tipo === 'VVF' && betaPuoQuiescenza_(chi, p.comando)));
  if (!mio && !gestisce) throw new Error('GIÀ PRESENTE: ' + e.nome + ' è già registrato in P.U.M.A. (' + e.comando + ')' + (e.tipo === 'TOLTO' ? ', che però lo ha tolto dal suo personale: accedi con il tuo nome e indica il nuovo Comando' : '. Non serve registrarsi di nuovo: accedi con il tuo nome'));
  if (vvf && x.comando && e.tipo === 'VVF' && !es.some(p => p.comando === x.comando))
    throw new Error('CAMBIO SEDE: ' + e.nome + ' risulta in ' + e.comando + ' e non può stare anche in ' + x.comando + '. Il cambio di Comando si chiede da Area personale → I miei dati e lo approva il Referente di ' + x.comando);
  if (chi.livello < BETA_SUPER && ((e.tipo === 'VVF' && !vvf && !/quiescenza/i.test(x.ente)) || (e.tipo === 'ALTRO' && vvf)))
    throw new Error('CAMBIO SEDE: ' + e.nome + ' è già registrato in ' + e.comando + '. Per passare da altro ente a Vigili del fuoco (o viceversa) avvisa un amministratore');
}
function betaSpostaAccount_(nome, da, a, k) {   // trasferimento: password e turno seguono la persona, il livello riparte da base
  const nuovo = betaTrovaUtente_(nome, a, false, k), u = betaTrovaUtente_(nome, da, false, k);
  if (u.riga && !nuovo.riga) u.sh.getRange(u.riga, 2, 1, 5).setValues([[a, 0, '', '', '']]);
  try { const p = betaLeggiProfilo_(nome, da); if (p && p.turno && !betaLeggiProfilo_(nome, a)) betaSalvaProfilo_({ nome, comando: a, turno: p.turno, salto: p.salto }); } catch (e) {}
}
// chi è stato trasferito e ha ancora l'accesso aperto con la vecchia sede: si passa a quella giusta
function betaSedeAttuale_(s) {
  if (!s || !s.k) return null;
  const com = (betaPersone_().comandi || []).filter(c => c.persone.some(p => p[3] === s.k && p[0] === s.nome)).map(c => c.comando);
  return com.length === 1 && com[0] !== s.comando ? com[0] : null;
}
function betaPersonaleModifica_(d, giaApprovato) {   // { azione: AGGIUNTO|TOLTO|SISTEMATO|RIPRISTINATO, nome, cf, comando, qual, nuovoNome, nuovoComando, motivo }
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || '').trim(), az = String(d.azione || '');
  if (!/^(AGGIUNTO|TOLTO|SISTEMATO|RIPRISTINATO)$/.test(az)) throw new Error('Azione non valida');
  if (giaApprovato !== true && !betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Non puoi gestire il personale di ' + comando);
  const pulisci = x => String(x || '').replace(/^[=+\-@]/, "'").trim().slice(0, 120);
  const nome = pulisci(d.nome).replace(/\s+/g, ' '), cf = String(d.cf || '').trim().toUpperCase();
  if (!nome) throw new Error('Nominativo obbligatorio');
  if (az === 'AGGIUNTO' && !betaCfValido_(cf)) throw new Error('Codice fiscale non valido');
  if (az === 'AGGIUNTO') { const gia = betaCercaCF_(cf).find(p => p.tipo === 'VVF'); if (gia) throw new Error(gia.nome + ' è già in ' + gia.comando + ': una persona sta in un solo Comando. Usa «Chiedi trasferimento»: lo approva il Referente di ' + gia.comando); }
  if (cf && az !== 'AGGIUNTO' && !/^[A-Z0-9]{16}$/.test(cf)) throw new Error('Codice fiscale non valido');
  const nc = String(d.nuovoComando || '').trim();
  if (nc && !/^(comando|direzione)/i.test(nc)) throw new Error('Nuovo Comando non valido');
  if (az === 'TOLTO' && !String(d.motivo || '').trim()) throw new Error('Indica il motivo (trasferito, cessato, doppione…)');
  let kSposta = '';
  if (az === 'SISTEMATO' && nc && nc !== comando) { const g = (betaPersone_().comandi || []).find(c => c.comando === comando), p = g && g.persone.find(x => x[0] === nome && (!cf || String(x[5]).toUpperCase() === cf)); kSposta = p ? p[3] || '' : ''; }
  betaFoglioPersCom_().appendRow([new Date(), az, nome, cf, comando, pulisci(d.qual), pulisci(d.nuovoNome), nc, pulisci(d.motivo), a.nome]);
  if (az === 'SISTEMATO' && nc && nc !== comando && !pulisci(d.nuovoNome)) try { betaSpostaAccount_(nome, comando, nc, kSposta); } catch (e) { Logger.log('Account non spostato: ' + e); }
  if (az === 'AGGIUNTO' && d.turno) betaSalvaProfilo_({ nome, comando, turno: d.turno, salto: /^[ABCD]$/.test(d.turno) ? d.salto : '' });
  try { betaRegistro_(a, 'PERSONALE ' + az, '', 'personale', nome + ' · ' + comando + (d.motivo ? ' · ' + d.motivo : '')); } catch (e) {}
  betaPersoneSvuota_();
  return { ok: true };
}

// ================= RICHIESTA DI TRASFERIMENTO DA UN ALTRO COMANDO =================
// La chiede la persona stessa → decide il Referente del Comando di ARRIVO (colonna Decide = A), e quello di partenza è avvisato;
// oppure la chiede il Referente del Comando di arrivo → decide quello del Comando dove la persona risulta (Decide = DA). Sempre anche un livello superiore.
// All'approvazione vale come un «Sistema»: password, turno e storico seguono la persona, il livello riparte da base.
const BETA_TRASF_COL = ['ID', 'Chiesto il', 'Nominativo', 'Codice fiscale', 'Da', 'A', 'Stato', 'Nota', 'Chiesto da', 'Comando di chi chiede', 'Deciso da', 'Deciso il', 'Motivo', 'Decide'];
function betaFoglioTrasf_() { return betaFoglio_('BETA_Trasferimenti', BETA_TRASF_COL); }
function betaPuoTrasf_(a, ente) { return betaPuoRuoli_(a, ente) && !(a.livello === 3 && !(a.base >= 2)); }   // Referenti e amministratori, non i soli ruoli regionali
function betaTrasfRighe_() {
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('BETA_Trasferimenti'); if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, BETA_TRASF_COL.length).getValues().map((r, i) => ({ r, riga: i + 2 }));
}
function betaInComando_(nome, cf, comando) {
  const g = (betaPersone_().comandi || []).find(c => c.comando === comando);
  return !!g && g.persone.some(p => p[0] === nome && (!cf || String(p[5] || '').trim().toUpperCase() === cf));
}
const betaTrasfEnte_ = r => r[13] === 'A' ? r[5] : r[4];   // Comando che decide
function betaTrasfOggetto_(x) { const r = x.r, iso = v => v instanceof Date ? v.toISOString() : ''; return { id: r[0], il: iso(r[1]), nome: r[2], da: r[4], a: r[5], stato: r[6], nota: r[7], chi: r[8], persona: r[13] === 'A', decide: betaTrasfEnte_(r), decisoDa: r[10], decisoIl: iso(r[11]), motivo: r[12] }; }
// per un Comando: richieste ricevute da decidere e richieste fatte (in attesa, o decise negli ultimi 30 giorni)
function betaTrasfElenco_(a, comando) {
  if (!betaPuoTrasf_(a, comando)) return { ricevute: [], fatte: [] };
  const v = betaTrasfRighe_(), lim = Date.now() - 30 * 864e5, viva = x => x.r[6] !== 'IN ATTESA' || betaInComando_(x.r[2], String(x.r[3]), x.r[4]);
  return { ricevute: v.filter(x => betaTrasfEnte_(x.r) === comando && x.r[6] === 'IN ATTESA' && viva(x)).map(betaTrasfOggetto_),
    fatte: v.filter(x => x.r[5] === comando && x.r[13] !== 'A' && viva(x) && (x.r[6] === 'IN ATTESA' || (x.r[6] !== 'ANNULLATA' && x.r[11] instanceof Date && x.r[11].getTime() > lim))).reverse().map(betaTrasfOggetto_) };
}
function betaTrasfReferenti_(comando) {   // e-mail dei Referenti con sede in quel Comando
  return betaFoglioUtenti_().getDataRange().getValues().slice(1).filter(r => String(r[1]).trim() === comando && Number(r[2]) >= 2).map(r => betaEmailDaNome_(String(r[0]).trim(), comando));
}
function betaTrasfMio_(a) {   // la richiesta che riguarda chi ha fatto l'accesso: quella in attesa, o l'ultima decisa negli ultimi 30 giorni
  const lim = Date.now() - 30 * 864e5, l = betaTrasfRighe_().filter(x => x.r[2] === a.nome && (x.r[4] === a.comando || x.r[5] === a.comando) && x.r[6] !== 'ANNULLATA');
  const x = l.find(x => x.r[6] === 'IN ATTESA' && betaInComando_(x.r[2], String(x.r[3]), x.r[4])) || l.filter(x => x.r[11] instanceof Date && x.r[11].getTime() > lim).pop();
  return { trasf: x ? betaTrasfOggetto_(x) : null };
}
function betaTrasfMail_(dest, oggetto, testo) {
  const u = dest.filter((x, i, l) => BETA_EMAIL_RE.test(String(x || '')) && l.indexOf(x) === i); if (!u.length) return 0;
  MailApp.sendEmail({ name: BETA_MITTENTE, to: u.join(','), subject: 'P.U.M.A. - ' + oggetto, body: testo + '\n\n' + BETA_URL_PAGINA + '\n(Area Comando → Personale del Comando)\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti' });
  return u.length;
}
function betaTrasfChiedi_(d) {   // { nome, kPersona, da, verso, nota } oppure { persona: 1, verso, nota }: la chiede l'interessato
  const persona = !!d.persona, a = betaRichiedi_(d.token, persona ? 0 : 2), nome = persona ? a.nome : String(d.nome || '').trim(), da = persona ? a.comando : String(d.da || '').trim(), verso = String(d.verso || '').trim();
  const nota = String(d.nota || '').replace(/^[=+\-@]/, "'").trim().slice(0, 300);
  if (!persona && !betaPuoTrasf_(a, verso)) throw new Error('🔒 Puoi chiedere trasferimenti solo verso il tuo Comando');
  if (da === verso) throw new Error(persona ? 'Sei già in ' + verso : nome + ' è già in ' + verso);
  const comandi = betaPersone_().comandi || []; if (!comandi.some(c => c.comando === verso)) throw new Error('Comando di arrivo non valido');
  const tutti = ((comandi.find(c => c.comando === da) || {}).persone || []).filter(p => p[0] === nome), kP = persona ? a.k : d.kPersona, p = tutti.find(x => kP && x[3] === kP) || (tutti.length === 1 ? tutti[0] : null);
  if (!p) throw new Error(nome + ' non risulta in ' + da + ': aggiorna l\'elenco e riprova');
  if (persona && p[4] === 'Q') throw new Error('Risulti in quiescenza: per il rientro avvisa il Referente');
  const cf = String(p[5] || '').trim().toUpperCase(), lock = LockService.getScriptLock(); lock.waitLock(20000);
  let id;
  try {
    const gia = betaTrasfRighe_().find(x => x.r[6] === 'IN ATTESA' && x.r[2] === nome && String(x.r[3]) === cf && x.r[4] === da);
    if (gia) throw new Error('C\'è già una richiesta in attesa per ' + nome + ' (verso ' + gia.r[5] + ')');
    id = 'TR-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    betaFoglioTrasf_().appendRow([id, new Date(), nome, cf, da, verso, 'IN ATTESA', nota, a.nome, a.comando, '', '', '', persona ? 'A' : 'DA']);
  } finally { lock.releaseLock(); }
  betaRegistro_(a, 'TRASFERIMENTO CHIESTO', id, 'personale', nome + ' · ' + da + ' → ' + verso + (nota ? ' · ' + nota : ''));
  let avvisati = 0;
  try {
    const decide = persona ? verso : da, testo = (persona ? nome + ' chiede di passare da ' + da + ' a ' + verso + '.' : a.nome + ' (' + a.comando + ') chiede il trasferimento di ' + nome + ' da ' + da + ' a ' + verso + '.') + (nota ? '\nNota: ' + nota : '') + '\n\nLa richiesta si approva o si rifiuta in P.U.M.A.';
    avvisati = betaTrasfMail_(betaTrasfReferenti_(decide), 'richiesta di trasferimento: ' + nome, testo) || betaAvvisaAdmin_(nome, decide, 'Richiesta di trasferimento', testo, false);
  } catch (e) { Logger.log('Mail trasferimento: ' + e); }
  return persona ? Object.assign({ ok: true, avvisati }, betaTrasfMio_(a)) : { ok: true, id, avvisati, trasf: betaTrasfElenco_(a, verso) };
}
function betaTrasfDecidi_(d) {   // { id, ok, motivo }
  const a = betaRichiedi_(d.token, 2), lock = LockService.getScriptLock(); let r;
  const motivo = String(d.motivo || '').replace(/^[=+\-@]/, "'").trim().slice(0, 300);
  lock.waitLock(20000);
  try {
    const x = betaTrasfRighe_().find(x => x.r[0] === d.id); if (!x) throw new Error('Richiesta non trovata');
    r = x.r; if (r[6] !== 'IN ATTESA') throw new Error('Richiesta già ' + String(r[6]).toLowerCase());
    if (!betaPuoTrasf_(a, betaTrasfEnte_(r))) throw new Error('🔒 Decide il Referente di ' + betaTrasfEnte_(r) + ' (o un livello superiore)');
    if (!d.ok && !motivo) throw new Error('Scrivi il motivo del rifiuto');
    if (d.ok && !betaInComando_(r[2], String(r[3]), r[4])) throw new Error(r[2] + ' non risulta più in ' + r[4]);
    betaFoglioTrasf_().getRange(x.riga, 7).setValue(d.ok ? 'APPROVATA' : 'RIFIUTATA');
    betaFoglioTrasf_().getRange(x.riga, 11, 1, 3).setValues([[a.nome, new Date(), motivo]]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (d.ok) {
    try { betaPersonaleModifica_({ token: d.token, azione: 'SISTEMATO', nome: r[2], cf: String(r[3]), comando: r[4], nuovoComando: r[5], motivo: 'Richiesta ' + r[0] + ' di ' + r[8] }, true); }
    catch (e) { const x = betaTrasfRighe_().find(x => x.r[0] === d.id); if (x) { betaFoglioTrasf_().getRange(x.riga, 7).setValue('IN ATTESA'); betaFoglioTrasf_().getRange(x.riga, 11, 1, 3).setValues([['', '', '']]); } throw e; }   // non riuscito: la richiesta resta aperta
  }
  betaRegistro_(a, d.ok ? 'TRASFERIMENTO APPROVATO' : 'TRASFERIMENTO RIFIUTATO', r[0], 'personale', r[2] + ' · ' + r[4] + ' → ' + r[5] + (motivo ? ' · ' + motivo : ''));
  if (r[13] === 'A') {   // chiesta dalla persona: mail con cosa fare dopo, e avviso al Comando di partenza
    try {
      const mio = betaEmailDaNome_(r[2], d.ok ? r[5] : r[4]) || betaEmailDaNome_(r[2], '');
      if (BETA_EMAIL_RE.test(String(mio || ''))) MailApp.sendEmail({ name: BETA_MITTENTE, to: mio, subject: 'P.U.M.A. - cambio Comando ' + (d.ok ? 'approvato' : 'non approvato'),
        body: 'Ciao ' + r[2] + ',\n\n' + (d.ok ? 'il tuo passaggio a ' + r[5] + ' è stato approvato da ' + a.nome + '. Password, turno e storico ti seguono.\n\nAncora un passo: rientra in P.U.M.A. e, in Home, conferma turno e corsi, così si aggiorna anche l\'elenco usato dai report.'
          : 'il passaggio a ' + r[5] + ' non è stato approvato da ' + a.nome + '.\nMotivo: ' + motivo) + '\n\n' + BETA_URL_PAGINA + '\n\nP.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti' });
      if (d.ok) betaTrasfMail_(betaTrasfReferenti_(r[4]), 'trasferimento in uscita: ' + r[2], r[2] + ' è passato da ' + r[4] + ' a ' + r[5] + ': l\'ha chiesto la persona e l\'ha approvato ' + a.nome + '. Se è un errore, avvisa il Referente di ' + r[5] + '.');
    } catch (e) { Logger.log('Mail cambio Comando: ' + e); }
  } else try { betaTrasfMail_([betaEmailDaNome_(r[8], r[9])], 'trasferimento ' + (d.ok ? 'approvato' : 'rifiutato') + ': ' + r[2], a.nome + ' (' + r[4] + ') ha ' + (d.ok ? 'approvato' : 'rifiutato') + ' il trasferimento di ' + r[2] + ' a ' + r[5] + '.' + (motivo ? '\nMotivo: ' + motivo : '')); } catch (e) { Logger.log('Mail trasferimento: ' + e); }
  return { ok: true };
}
function betaTrasfAnnulla_(d) {   // chi l'ha chiesta (la persona, o il Comando di arrivo) la ritira
  const a = betaRichiedi_(d.token, 0), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const x = betaTrasfRighe_().find(x => x.r[0] === d.id); if (!x || x.r[6] !== 'IN ATTESA') throw new Error('Richiesta non più in attesa');
    if (x.r[13] === 'A' ? !(x.r[2] === a.nome && x.r[4] === a.comando) : !(a.livello >= 2 && betaPuoTrasf_(a, x.r[5]))) throw new Error('🔒 La ritira solo chi l\'ha fatta');
    betaFoglioTrasf_().getRange(x.riga, 7).setValue('ANNULLATA'); betaFoglioTrasf_().getRange(x.riga, 11, 1, 2).setValues([[a.nome, new Date()]]);
    betaRegistro_(a, 'TRASFERIMENTO ANNULLATO', x.r[0], 'personale', x.r[2] + ' · ' + x.r[4] + ' → ' + x.r[5]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function betaPersonaleTurno_(d) {   // gestione rapida di turno e salto dal Personale del Comando
  const a = betaRichiedi_(d.token, 0), comando = String(d.comando || '').trim(), nome = String(d.nome || '').trim();
  if (!betaPuoQuiescenza_(a, comando)) throw new Error('🔒 Non puoi gestire il personale di ' + comando);
  const turno = String(d.turno || ''), salto = /^[ABCD]$/.test(turno) ? String(d.salto || '') : '';
  if (/^[ABCD]$/.test(turno) && !/^[1-8]$/.test(salto)) throw new Error('Scegli anche il salto (1-8)');
  const r = betaSalvaProfilo_({ nome, comando, turno, salto });
  try { betaRegistro_(a, 'TURNO', '', 'personale', nome + ' · ' + comando + ' · ' + (turno || '—') + (salto ? ' salto ' + salto : '')); } catch (e) {}
  return r;
}

// persona tolta dal suo Comando (trasferita, doppione…): { motivo } oppure null
function betaTolto_(nome, comando) {
  try { const g = (betaPersone_().tolti || []).find(x => x.comando === String(comando).trim()); const p = g && g.persone.find(x => x[0] === String(nome).trim()); return p ? { motivo: p[5] || '' } : null; }
  catch (e) { return null; }
}
// al primo accesso dopo essere stata tolta, la persona indica il nuovo Comando di appartenenza (e il turno)
function betaMioComando_(d) {
  const a = betaRichiedi_(d.token, 0), nc = String(d.nuovoComando || '').trim();
  if (!betaTolto_(a.nome, a.comando)) throw new Error('Il tuo Comando di appartenenza è già ' + a.comando);
  if (!/^(comando|direzione)/i.test(nc) || !(betaPersone_().comandi || []).some(x => x.comando === nc)) throw new Error('Scegli il Comando dall\'elenco');
  if (nc === a.comando) throw new Error('Il ' + nc + ' ti ha tolto dal suo personale: se è un errore avvisa il Referente di Comando');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    betaFoglioPersCom_().appendRow([new Date(), 'TRASFERITO', a.nome, '', a.comando, '', '', nc, 'Indicato dalla persona al primo accesso', a.nome]);
    const u = betaTrovaUtente_(a.nome, a.comando, false, a.k);   // l'account (password) segue la persona; il livello riparte da base
    if (u.riga) u.sh.getRange(u.riga, 2, 1, 5).setValues([[nc, 0, '', '', '']]);
  } finally { lock.releaseLock(); }
  if (d.turno) try { betaSalvaProfilo_({ nome: a.nome, comando: nc, turno: d.turno, salto: /^[ABCD]$/.test(d.turno) ? d.salto : '' }); } catch (e) {}
  try { betaRegistro_(a, 'PERSONALE TRASFERITO', '', 'personale', a.nome + ' · ' + a.comando + ' → ' + nc); } catch (e) {}
  betaPersoneSvuota_();
  return { comando: nc, token: betaFirma_(a.nome, nc, a.k), livello: 0 };
}

// ================= DOCUMENTO DELL'ADDESTRAMENTO (PDF preparato a parte per un piano) =================
// Descrive attività e sito o siti scelti per l'occasione (anche più siti in base al meteo). Si allega in Pianifica o Compila.
const BETA_CARTELLA_DOCPIANI = 'PUMA - Documenti degli addestramenti';
function betaCaricaDocPiano_(d) {
  const a = betaRichiedi_(d.token, 0), x = d.pdf || {};
  if (!x.dati) throw new Error('Manca il PDF');
  const byt = Utilities.base64Decode(String(x.dati).replace(/^data:[^,]*,/, ''));
  if (byt.length > 15 * 1024 * 1024) throw new Error('PDF troppo grande (massimo 15 MB)');
  if (String.fromCharCode.apply(null, byt.slice(0, 4).map(b => b & 255)) !== '%PDF') throw new Error('Il file non è un PDF');
  const it = DriveApp.getFoldersByName(BETA_CARTELLA_DOCPIANI), radice = it.hasNext() ? it.next() : DriveApp.createFolder(BETA_CARTELLA_DOCPIANI);
  const com = String(a.comando || 'Altri').trim(), ic = radice.getFoldersByName(com), cart = ic.hasNext() ? ic.next() : radice.createFolder(com);
  const nome = String(x.nome || 'documento.pdf').replace(/[^\w\-. àèéìòù]+/g, '_').slice(0, 100);
  const f = cart.createFile(Utilities.newBlob(byt, 'application/pdf', nome));
  f.setDescription('Caricato da ' + a.nome + ' (' + com + ') con P.U.M.A.');
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { Logger.log('Condivisione PDF: ' + e); }
  try { betaRegistro_(a, 'DOCUMENTO ADDESTRAMENTO', '', 'piano', nome); } catch (e) {}
  return { id: f.getId(), nome, url: 'https://drive.google.com/file/d/' + f.getId() + '/view' };
}

// ================= FIRME GRAFICHE DEL PIANO (anche dal telefono di ciascun responsabile) =================
// Il Responsabile Addestramento e il Responsabile Tecnico Manovre possono essere persone diverse e non essere insieme:
// ognuno firma dal suo telefono (link "Chiedi la firma"); Compila le ritrova. Tenute in un foglio a parte (le immagini sono grandi).
const BETA_FIRME_RUOLI = { x_firma_add: /responsabile addestramento/i, x_firma_man: /responsabile tecnico manovre|responsabile manovre/i };
function betaFoglioFirme_() { return betaFoglio_('BETA_Firme', ['Data', 'ID piano', 'Campo', 'Nominativo', 'Firma']); }
function betaFirmePiano_(d) {
  betaRichiedi_(d.token, 0);
  const id = String(d.id || ''), out = {}; if (!id) return { firme: out };
  const sh = betaFoglioFirme_(); if (sh.getLastRow() < 2) return { firme: out };
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(r => { if (String(r[1]) === id && BETA_FIRME_RUOLI[r[2]]) out[r[2]] = r[4] ? { firma: String(r[4]), chi: r[3], il: r[0] } : null; });
  Object.keys(out).forEach(k => { if (!out[k]) delete out[k]; });
  return { firme: out };
}
function betaFirmaPiano_(d) {   // { id, campo, firma (data URL png) | '' per cancellare }
  const a = betaRichiedi_(d.token, 0), id = String(d.id || ''), campo = String(d.campo || '');
  if (!BETA_FIRME_RUOLI[campo]) throw new Error('Firma non valida');
  const firma = String(d.firma || '');
  if (firma && (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(firma) || firma.length > 45000)) throw new Error('Immagine della firma non valida');
  const b = betaLeggiBozza_(id);
  const giorni = [String(b.inizio || '').slice(0, 10), Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')].filter(Boolean);
  const pers = (betaDatiPdf_(b.comando, b.squadra, giorni, b.tipologia).personale || []);
  const io = betaNomeDi_(a.nome), mio = pers.find(x => betaNomeDi_(x.nome) === io && BETA_FIRME_RUOLI[campo].test(x.funzione || ''));
  const ic = pers.find(x => betaNomeDi_(x.nome) === io && /responsabile addestramento/i.test(x.funzione || ''));
  if (!mio && !(ic && campo === 'x_firma_add') && !betaSuper_(a.nome)) throw new Error('Solo chi è registrato al piano come ' + (campo === 'x_firma_add' ? 'Responsabile Addestramento' : 'Responsabile Tecnico Manovre') + ' può firmare qui');
  betaFoglioFirme_().appendRow([new Date(), id, campo, a.nome, firma]);
  try { betaRegistro_(a, firma ? 'FIRMA PIANO' : 'FIRMA CANCELLATA', '', 'piano', id + ' · ' + campo); } catch (e) {}
  return { ok: true };
}

// "Nome Cognome - CF" come negli elenchi (Elenco_Filtrato / _NONVVF): per i nominativi delle registrazioni
function betaChiaveNominativo_(nome, comando, k) {
  nome = String(nome || '').trim(); comando = String(comando || '').trim(); if (!nome) return '';
  const ss = SpreadsheetApp.openById(BETA_DB_ID), trovati = [];
  ['Elenco_Filtrato', 'Elenco_Filtrato_NONVVF'].forEach(f => {
    betaElenco_(f).slice(1).map(x => [x[1], x[2]]).forEach(r => {
      if (String(r[0]).split(' - ')[0].trim() === nome && (f !== 'Elenco_Filtrato' || String(r[1]).trim() === comando)) trovati.push(String(r[0]).trim());
    });
  });
  if (!trovati.length) {   // trasferito in P.U.M.A.: nell'elenco ufficiale risulta ancora nel vecchio Comando finché non reinvia la Profilazione
    const g = (betaPersone_().comandi || []).find(c => c.comando === comando), l = g ? g.persone.filter(p => p[0] === nome) : [], p = l.find(x => k && x[3] === k) || (l.length === 1 ? l[0] : null);
    return p && p[5] ? nome + ' - ' + p[5] : nome;
  }
  if (trovati.length > 1 && k) { const x = trovati.find(t => { const cf = (t.split(' - ')[1] || '').trim(); return cf && betaChiavePersona_(cf) === k; }); if (x) return x; }
  return trovati[trovati.length - 1];
}

function betaVersioneElenco_(o) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify({ a: o.comandi, b: o.nonvvf, t: o.tolti }), Utilities.Charset.UTF_8);
  return d.map(b => ((b & 255) + 256).toString(16).slice(1)).join('').slice(0, 16);
}


// ================= INVIO DEI REPORT PER E-MAIL =================
// Sostituisce i due progetti separati «InvioLibretto» e «InvioReportCollettivo»: stesse regole sui destinatari e stessi
// fogli di registro, ma serve l'accesso con password e lo script si aggiorna da solo con il resto. Il PDF lo crea la pagina.
const BETA_REPORT_DOMINIO = '@vigilfuoco.it';   // indirizzi scritti a mano ammessi
const BETA_REPORT_CF = /\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/i;

function betaReportPdf_(b64) {
  const t = String(b64 || '');
  if (t.slice(0, 5) !== 'JVBER') throw new Error('Allegato non valido: serve un PDF');   // «%PDF» in base64
  if (t.length > 20 * 1024 * 1024 * 4 / 3) throw new Error('PDF troppo grande');
  return Utilities.base64Decode(t);
}
function betaReportAltro_(altro) {
  const m = String(altro || '').trim().toLowerCase();
  if (m && !(/^[a-z0-9._%+'-]+@[a-z0-9.-]+$/.test(m) && m.endsWith(BETA_REPORT_DOMINIO))) throw new Error('Indirizzo non ammesso: solo ' + BETA_REPORT_DOMINIO);
  return m;
}
function betaReportLimite_(chiave, max) {   // invii all'ora; restituisce la funzione che conta l'invio riuscito
  const c = CacheService.getScriptCache(), k = 'rep_' + b64u(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, chiave, Utilities.Charset.UTF_8)), n = Number(c.get(k)) || 0;
  if (n >= max) throw new Error('Troppi invii per questo report: riprova tra un\'ora');
  return () => c.put(k, String(n + 1), 3600);
}
// codice fiscale → { nome, email }: una lettura sola, con l'e-mail corretta dall'utente al posto di quella di Profilazione
function betaReportPersone_() {
  const corrette = {}, out = {};
  betaFoglioUtenti_().getDataRange().getValues().slice(1).forEach(r => { const m = String(r[13] || '').trim(); if (r[15] && BETA_EMAIL_RE.test(m)) corrette[String(r[15])] = m; });
  ['Elenco_Filtrato_NONVVF', 'Elenco_Filtrato'].forEach(f => betaElenco_(f).slice(1).forEach(r => {
    const x = String(r[1] || '').match(BETA_REPORT_CF); if (!x) return;
    const m = String(r[4] || '').trim();
    out[x[0].toUpperCase()] = { nome: String(r[1]).split(' - ')[0].trim(), email: BETA_EMAIL_RE.test(m) ? m : '' };
  }));
  return { di: cf => { const p = out[String(cf || '').toUpperCase()]; return p ? { nome: p.nome, email: corrette[betaChiavePersona_(cf)] || p.email } : null; } };
}
function betaReportRegistro_(foglio, colonne, riga) {   // il registro non blocca mai la risposta
  try { betaFoglio_(foglio, colonne).appendRow(riga); } catch (e) { Logger.log(foglio + ': ' + e); }
}

// Report Individuale: il proprio lo invia chiunque abbia l'accesso; quello di un altro da ROP / Funzionario in su o il Referente di turno
function betaInviaLibretto_(d) {
  const a = betaRichiedi_(d.token, 0), cf = String(d.cf || '').trim().toUpperCase(), anno = parseInt(d.anno, 10) || 0;
  let dest = [];
  const registro = esito => betaReportRegistro_('Log_Invio_Libretti', ['Data', 'Codice Fiscale', 'Anno', 'Destinatari', 'Esito'], [new Date(), cf, anno, dest.join(', '), esito]);
  try {
    if (!(anno >= 2000 && anno <= 2100)) throw new Error('Anno non valido');
    if (!BETA_REPORT_CF.test(cf)) throw new Error('Manca il codice fiscale del nominativo');
    const p = betaReportPersone_().di(cf);
    if (!p) throw new Error('Nominativo non trovato in P.U.M.A.');
    const mio = a.k ? betaChiavePersona_(cf) === a.k : p.nome === String(a.nome).trim();
    if (!mio && a.livello < 1 && !betaRefTurno_(a.nome, a.comando)) throw new Error('Puoi inviare solo il tuo Report Individuale');
    const conta = betaReportLimite_('libretto|' + cf, 5), altro = betaReportAltro_(d.altro);
    if (d.persona) { if (!p.email) throw new Error('Nessuna e-mail registrata in P.U.M.A. per questo nominativo'); dest.push(p.email); }
    if (altro && !dest.some(x => x.toLowerCase() === altro)) dest.push(altro);
    if (!dest.length) throw new Error('Scegli almeno un destinatario');
    const nomeFile = 'Libretto_Formazione_' + anno + '_' + p.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_') + '.pdf';
    MailApp.sendEmail({ name: BETA_MITTENTE, to: dest.join(','), subject: 'Libretto di Formazione Individuale ' + anno + ' – ' + p.nome,
      body: 'In allegato il Libretto di Formazione Individuale ' + anno + ' di ' + p.nome + ', generato da P.U.M.A. (Piattaforma Unificata Monitoraggio Addestramenti).\n\nMessaggio inviato automaticamente: non rispondere a questa e-mail.',
      attachments: [Utilities.newBlob(betaReportPdf_(d.pdf), MimeType.PDF, nomeFile)] });
    conta(); registro('INVIATO');
    return { destinatari: dest.map(betaMaschera_) };
  } catch (e) { registro('ERRORE: ' + (e && e.message || e)); throw e; }
}

// ROP e ROR del report, dalla stessa tabella che la pagina mostra a video:
//   Comando   → ROP del Comando; ROR del Comando, altrimenti quello della sua Direzione
//   Direzione → ROR della Direzione, altrimenti quelli dei suoi Comandi; ROP = quelli dei suoi Comandi
function betaReportChiave_(s) {
  let t = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/vigili del fuoco|v\.?v\.?f\.?|\bcomando\b|\bprovinciale\b|\bdi\b|\bdel\b|\bdella\b|\bdei\b/g, ' ').replace(/[^a-z0-9]/g, '');
  return t.indexOf('direzione') >= 0 ? 'direzione' + t.replace(/direzione|interregionale|regionale/g, '') : t;
}
function betaReportResponsabili_(tipo, ente, settore) {
  const v = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('RESPONSABILI_COMANDO').getRange('A30:DW88').getDisplayValues();
  const h = v.findIndex(r => /^ruolo$/i.test(String(r[0]).trim()));
  if (h < 0) throw new Error('Riga "Ruolo" non trovata in RESPONSABILI_COMANDO');
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const enti = v[h].map(betaReportChiave_), dirs = h >= 2 ? v[h - 2].map(betaReportChiave_) : [], k = betaReportChiave_(ente), st = norm(settore);
  const righe = v.slice(h + 1).filter(r => norm(r[1]) === st), rop = righe.find(r => /provinciale/i.test(r[0])), ror = righe.find(r => /regionale/i.test(r[0]) && !/funzionario/i.test(r[0]));
  const nomi = (riga, chiave) => { const j = enti.indexOf(chiave); return riga && j >= 2 ? String(riga[j]).split(/\n|;/).map(x => x.trim()).filter(Boolean) : []; };
  const tutti = (riga, l) => [...new Set([].concat(...l.map(c => nomi(riga, c))))];
  if (tipo === 'comando') { const dir = dirs[enti.indexOf(k)], r = nomi(ror, k); return { rop: nomi(rop, k), ror: r.length || !dir ? r : nomi(ror, dir) }; }
  const comandi = enti.filter((x, j) => j >= 2 && x && x !== k && dirs[j] === k), r = nomi(ror, k);
  return { rop: tutti(rop, [k].concat(comandi)), ror: r.length ? r : tutti(ror, comandi) };
}

// Report Collettivo: da ROP / Funzionario di Settore in su
function betaInviaCollettivo_(d) {
  betaRichiedi_(d.token, 1);
  const tipo = d.tipo === 'direzione' ? 'direzione' : 'comando', ente = String(d.ente || '').trim(), settore = String(d.settore || '').trim(),
        tipologia = String(d.tipologia || '').trim() || settore, anno = parseInt(d.anno, 10) || 0;
  const registro = (esito, testo) => betaReportRegistro_('Log_Invio_Report_Collettivi', ['Data', 'Tipo', 'Ente', 'Settore', 'Anno', 'ROP', 'ROR', 'Altro', 'Esito', 'Destinatari / errore'],
    [new Date(), tipo, ente, settore, anno || '', d.rop ? 'SI' : '', d.ror ? 'SI' : '', String(d.altro || ''), esito, testo]);
  try {
    if (!ente || !settore || !anno) throw new Error('Dati del report incompleti');
    const conta = betaReportLimite_('collettivo|' + betaReportChiave_(ente) + '|' + settore, 10), altro = betaReportAltro_(d.altro), dest = [], senza = [];
    const metti = (email, chi) => { if (!dest.some(x => x.email.toLowerCase() === email.toLowerCase())) dest.push({ email, chi }); };
    if (d.rop || d.ror) {
      const R = betaReportResponsabili_(tipo, ente, settore), persone = betaReportPersone_();
      const aggiungi = (nomi, ruolo) => nomi.forEach(n => { const x = n.match(BETA_REPORT_CF), p = x && persone.di(x[0]), chi = n.split(' - ')[0].trim() + ' (' + ruolo + ')';
        if (p && p.email) metti(p.email, chi + ' ' + betaMaschera_(p.email)); else senza.push(chi); });
      if (d.ror) aggiungi(R.ror, 'ROR');
      if (d.rop) aggiungi(R.rop, tipo === 'direzione' ? 'ROP Comando' : 'ROP');
    }
    if (altro) metti(altro, altro);
    if (!dest.length) throw new Error(senza.length ? 'Nessuna e-mail registrata in P.U.M.A. per: ' + senza.join(', ') : 'Nessun ROP o ROR indicato per questo settore');
    MailApp.sendEmail({ name: BETA_MITTENTE, to: dest.map(x => x.email).join(','), subject: 'P.U.M.A. - Report collettivo ' + anno + ' - ' + tipologia + ' - ' + ente,
      body: 'Si trasmette in allegato il report collettivo del personale ' + (tipo === 'direzione' ? 'della ' + ente + ', Comando per Comando' : 'del ' + ente) + ', anno ' + anno + ' - ' + tipologia + '.\n\n' +
        'Il report riporta, per ogni nominativo, le ore di addestramento collettivo e individuale, gli interventi, le ore richieste dai corsi in possesso, le manovre previste svolte e lo stato dei requisiti.\n\n' +
        'P.U.M.A. - Piattaforma Unificata Monitoraggio Addestramenti\n\nMessaggio inviato automaticamente: non rispondere a questa e-mail.',
      attachments: [Utilities.newBlob(betaReportPdf_(d.pdf), MimeType.PDF, /^[\w\-. ]{1,120}\.pdf$/i.test(d.nomeFile || '') ? d.nomeFile : 'Report_Collettivo_' + anno + '.pdf')] });
    conta();
    const visti = dest.map(x => x.chi).concat(senza.length ? ['(senza e-mail: ' + senza.join(', ') + ')'] : []);
    registro('INVIATO', visti.join(', '));
    return { destinatari: visti };
  } catch (e) { registro('RIFIUTATO', String(e && e.message || e)); throw e; }
}
