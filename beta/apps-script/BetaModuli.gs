/**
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
 *  - a=invia    invia la risposta AL MODULO GOOGLE con FormApp:
 *               Google scrive la riga nella scheda come oggi e parte
 *               il trigger "All'invio del modulo" (alInvioModulo) già esistente.
 *
 * Distribuzione (dall'account proprietario dei moduli, gestionaleaddestramentivvf):
 *   Esegui come: Me · Chi ha accesso: Chiunque
 * Poi incolla l'URL /exec nella pagina beta (la chiede al primo avvio).
 */

const BETA_DB_ID        = '1WHGKaawomU_jMuO6FnwzYidou-fmpc0ndeE0aiEMYP4';
const BETA_FOGLIO_BOZZE = 'BETA_Pianificazioni';

// COLLAUDO: true = il Piano di Sicurezza parte SEMPRE come "Test"
// (mail solo all'indirizzo di test). A collaudo finito: false.
const BETA_SOLO_TEST    = true;

// Moduli gestiti: la chiave è quella usata dalla pagina, "foglio" è la scheda
// risposte del DB a cui è collegato il Modulo Google.
const BETA_MODULI = {
  piano:         { foglio: 'Piano_Di_Sicurezza',                  titolo: 'Piano di Sicurezza',     bozze: true  },
  registrazione: { foglio: 'Registrazione_Attivita_Semplificata', titolo: 'Registrazione attività', bozze: false },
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

const BETA_CACHE_SEC    = 1800;   // lo schema resta in cache 30 minuti (?nocache=1 per rileggerlo)
const BETA_COL_BOZZE    = ['ID', 'Creata', 'Aggiornata', 'Stato', 'Modulo', 'Comando', 'Squadra',
                           'Tipologia', 'Inizio', 'Descrizione', 'Pagina', 'Risposte', 'Inviata', 'Note', 'Extra'];


// ================= INGRESSI WEB =================
function doGet(e) {
  const p = (e && e.parameter) || {};
  return betaRisposta_(() => {
    switch (p.a) {
      case 'schema': return betaSchema_(p.m, p.nocache === '1');
      case 'bozze':  return { bozze: betaElencoBozze_(p.stato || 'PIANIFICATO') };
      case 'bozza':  return { bozza: betaLeggiBozza_(p.id) };
      case 'persone': return betaPersone_();
      case 'profilo': return { profilo: betaLeggiProfilo_(p.nome, p.comando) };
      case 'pianiGiorno': return { piani: betaPianiGiorno_(p.giorno) };
      case 'datiPdf': return betaDatiPdf_(p.comando, p.squadra, String(p.giorni || '').split(',').filter(String));
      case 'ping':   return { ok: true, soloTest: BETA_SOLO_TEST, ora: new Date().toISOString() };
      default:       throw new Error('Azione non valida: ' + p.a);
    }
  });
}

function doPost(e) {
  return betaRisposta_(() => {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (d.a) {
      case 'salvaBozza':   return betaSalvaBozza_(d);
      case 'eliminaBozza': return betaEliminaBozza_(d.id);
      case 'invia':        return betaInvia_(d);
      case 'cambiaFunzione': return betaCambiaFunzione_(d);
      case 'salvaProfilo': return betaSalvaProfilo_(d);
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

function betaSchema_(m, nocache) {
  const chiave = 'schema_' + m;
  if (!nocache) {
    const c = betaCacheLeggi_(chiave);
    if (c) return { schema: JSON.parse(c), cache: true };
  }
  const { cfg, form } = betaModulo_(m);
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

  // campi in più della beta
  (BETA_EXTRA[m] || []).slice().reverse().forEach(x => {
    for (const pg of pagine) {
      const i = pg.items.findIndex(it => x.dopo.test(it.titolo));
      if (i >= 0) { pg.items.splice(i + 1, 0, { id: x.id, tipo: x.tipo, titolo: x.titolo, aiuto: x.aiuto, obbl: !!x.obbl, coord: !!x.coord, extra: true }); return; }
    }
    pagine[pagine.length - 1].items.push({ id: x.id, tipo: x.tipo, titolo: x.titolo, aiuto: x.aiuto, obbl: !!x.obbl, coord: !!x.coord, extra: true });
  });

  const schema = {
    modulo: m, titoloModulo: cfg.titolo, titolo: form.getTitle(),
    pagine, bozze: !!cfg.bozze,
    soloTest: m === 'piano' && BETA_SOLO_TEST,
    letto: new Date().toISOString()
  };
  betaCacheScrivi_(chiave, JSON.stringify(schema));
  return { schema, cache: false };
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
  const v = sh.getRange(2, 1, n - 1, BETA_COL_BOZZE.length).getValues();
  return { sh, righe: v.map((r, i) => ({ riga: i + 2, r })) };
}

function betaOggettoBozza_(r, conRisposte) {
  const o = {};
  BETA_COL_BOZZE.forEach((c, i) => o[c] = r[i] instanceof Date ? r[i].toISOString() : r[i]);
  const b = {
    id: o.ID, creata: o.Creata, aggiornata: o.Aggiornata, stato: o.Stato, modulo: o.Modulo,
    comando: o.Comando, squadra: o.Squadra, tipologia: o.Tipologia, inizio: o.Inizio,
    descrizione: o.Descrizione, pagina: o.Pagina, inviata: o.Inviata, note: o.Note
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

function betaSalvaBozza_(d) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return { id: betaSalvaBozzaSenzaLock_(d, d.stato || 'PIANIFICATO') }; }
  finally { lock.releaseLock(); }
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
function betaPianiGiorno_(giorno) {
  const tz = Session.getScriptTimeZone();
  giorno = giorno || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const out = [], chiavi = {};
  const k = (c, s, i) => [String(c).trim(), String(s).trim(), String(i).slice(0, 16)].join('|');
  betaRigheBozze_().righe.forEach(x => {
    const b = betaOggettoBozza_(x.r, true);
    if (!['PIANIFICATO', 'CONCLUSO'].includes(b.stato) || String(b.inizio).slice(0, 10) !== giorno) return;
    // le risposte servono alla pagina per ricavare orario di fine e area (le legge con lo schema del modulo)
    out.push({ codice: b.id, fonte: 'beta', stato: b.stato, comando: b.comando, squadra: b.squadra, tipologia: b.tipologia, inizio: b.inizio, descrizione: b.descrizione, autore: b.note, risposte: b.risposte });
    chiavi[k(b.comando, b.squadra, b.inizio)] = 1;
  });
  const sh = SpreadsheetApp.openById(BETA_DB_ID).getSheetByName('Piano_Di_Sicurezza');
  const v = sh.getDataRange().getValues(), h = v[0].map(String);
  const c = n => h.indexOf(n);
  const iC = c('Comando Organizzatore'), iS = c('Squadra'), iT = c('Tipologia addestramento'), iI = c('Giorno ed Ora Inizio'), iF = c('Giorno ed Ora Fine'),
        iD = c('Descrizione Manovre/Attività'), iA = c('Area di Addestramento'), iComp = c('Compilazione');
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
               fine: x[iF] instanceof Date ? Utilities.formatDate(x[iF], tz, "yyyy-MM-dd'T'HH:mm") : '', descrizione: x[iD], area: x[iA] });
  }
  return out.sort((a, b) => String(a.inizio).localeCompare(String(b.inizio)));
}

function betaSoloExtra_(r) {
  const o = {}; Object.keys(r || {}).filter(k => /^x_/.test(k)).forEach(k => o[k] = r[k]); return o;
}

function betaSalvaBozzaSenzaLock_(d, stato) {
  {
    const { sh, righe } = betaRigheBozze_();
    const ora = new Date(), m = d.meta || {};
    let x = d.id ? righe.find(x => x.r[0] === d.id) : null;
    if (x && x.r[3] === 'CONCLUSO') throw new Error('Questa pianificazione è già stata conclusa e inviata');
    // il codice segue i dati: se cambiano data, squadra o tipologia prima dell'invio, si aggiorna
    const id = (x && x.r[3] === 'CONCLUSO') ? x.r[0] : betaCodiceAddestramento_(m, righe, x ? x.r[0] : null);
    const riga = [id, x ? x.r[1] : ora, ora, stato, d.m || 'piano',
                  m.comando || '', m.squadra || '', m.tipologia || '', m.inizio || '', m.descrizione || '',
                  d.pagina || '', JSON.stringify(d.risposte || {}), x ? x.r[12] : '', m.note || '',
                  JSON.stringify(betaSoloExtra_(d.risposte))];
    if (x) sh.getRange(x.riga, 1, 1, riga.length).setValues([riga]);
    else sh.appendRow(riga);
    return id;
  }
}

function betaEliminaBozza_(id) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { sh, righe } = betaRigheBozze_();
    const x = righe.find(x => x.r[0] === id);
    if (!x) throw new Error('Pianificazione non trovata');
    if (x.r[3] === 'CONCLUSO') throw new Error('Una pianificazione già inviata non si elimina');
    sh.getRange(x.riga, 4).setValue('ELIMINATO');
    sh.getRange(x.riga, 3).setValue(new Date());
    return { id };
  } finally { lock.releaseLock(); }
}


// ================= INVIO AL MODULO GOOGLE =================
function betaInvia_(d) {
  const { cfg, form } = betaModulo_(d.m);
  const risposte = d.risposte || {};
  const T = FormApp.ItemType;
  const resp = form.createResponse();
  const errori = [];
  const titoli = {};

  // COLLAUDO: Piano di Sicurezza sempre "Test"
  if (d.m === 'piano' && BETA_SOLO_TEST) {
    const comp = form.getItems().find(i => /^\s*compilazione\s*$/i.test(i.getTitle()));
    if (comp) risposte[String(comp.getId())] = 'Test';
    const mailTest = form.getItems().find(i => /destinatario.*test/i.test(i.getTitle()));
    if (mailTest && !String(risposte[String(mailTest.getId())] || '').includes('@'))
      throw new Error('Beta in collaudo: serve l\'indirizzo e-mail di test ("' + mailTest.getTitle() + '")');
  }

  Object.keys(risposte).forEach(id => {
    const v = risposte[id];
    if (/^x_/.test(id)) return;            // campi in più: non vanno al Modulo Google
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
    let it;
    try { it = form.getItemById(Number(id)); } catch (e) { it = null; }
    if (!it) { errori.push('domanda ' + id + ' non più presente nel modulo'); return; }
    titoli[id] = it.getTitle();
    try {
      let r = null;
      switch (it.getType()) {
        case T.MULTIPLE_CHOICE: r = it.asMultipleChoiceItem().createResponse(String(v)); break;
        case T.LIST:            r = it.asListItem().createResponse(String(v)); break;
        case T.CHECKBOX:        r = it.asCheckboxItem().createResponse([].concat(v).map(String)); break;
        case T.TEXT:            r = it.asTextItem().createResponse(String(v)); break;
        case T.PARAGRAPH_TEXT:  r = it.asParagraphTextItem().createResponse(String(v)); break;
        case T.DATE:            r = it.asDateItem().createResponse(betaData_(v)); break;
        case T.DATETIME:        r = it.asDateTimeItem().createResponse(betaData_(v)); break;
        case T.TIME: { const [h, mi] = String(v).split(':').map(Number); r = it.asTimeItem().createResponse(h, mi); break; }
        case T.DURATION: { const [h, mi, s] = String(v).split(':').map(Number); r = it.asDurationItem().createResponse(h || 0, mi || 0, s || 0); break; }
        case T.SCALE:           r = it.asScaleItem().createResponse(Number(v)); break;
        case T.GRID:            r = it.asGridItem().createResponse([].concat(v).map(x => x || null)); break;
        case T.CHECKBOX_GRID:   r = it.asCheckboxGridItem().createResponse([].concat(v).map(x => (x && x.length) ? x : null)); break;
        default: return;
      }
      resp.withItemResponse(r);
    } catch (err) {
      errori.push('"' + it.getTitle() + '": ' + (err && err.message || err));
    }
  });
  if (errori.length) throw new Error('Risposte non valide → ' + errori.join(' · '));

  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const inviata = resp.submit();
    const ts = inviata.getTimestamp();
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
    Logger.log('Inviato modulo ' + d.m + (d.bozzaId ? ' (bozza ' + d.bozzaId + ')' : '') + ' alle ' + ts);
    return { inviata: ts.toISOString(), id, foglio: cfg.foglio, test: d.m === 'piano' && BETA_SOLO_TEST };
  } finally { lock.releaseLock(); }
}

// "2026-12-03T08:00" o "2026-12-03" → Date nel fuso del progetto (Europe/Rome)
function betaData_(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) throw new Error('data non valida: ' + s);
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}


// ================= ACCESSO: Comando di appartenenza e nominativo =================
// Da Elenco_Filtrato: per ogni Comando i nominativi con qualifica (niente CF, e-mail, cellulare).
function betaPersone_() {
  const c = betaCacheLeggi_('persone');
  if (c) return JSON.parse(c);
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  const el = ss.getSheetByName('Elenco_Filtrato').getDataRange().getDisplayValues();
  const ord = {}; ss.getSheetByName('Qualifiche').getDataRange().getDisplayValues().forEach(r => ord[String(r[0]).trim()] = Number(r[1]) || 99);
  const per = {};
  el.slice(1).forEach(r => {
    const nome = String(r[1] || '').split(' - ')[0].trim(), com = String(r[2] || '').trim();
    if (!nome || !com) return;
    (per[com] = per[com] || {})[nome] = { nome, qual: r[3] || '', o: ord[String(r[3]).trim()] || 99 };
  });
  const gruppi = m => Object.keys(m).sort((a, b) => a.localeCompare(b, 'it'))
    .map(cm => ({ comando: cm, persone: Object.values(m[cm]).sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map(p => [p.nome, p.qual]) }));
  // Personale non VVF: raggruppato per ente (ultima colonna), altrimenti per appartenenza
  const nv = {};
  const shN = ss.getSheetByName('Elenco_Filtrato_NONVVF');
  if (shN) shN.getDataRange().getDisplayValues().slice(1).forEach(r => {
    const nome = String(r[1] || '').split(' - ')[0].trim(); if (!nome) return;
    const ente = String(r[7] || '').trim() || String(r[2] || '').trim() || 'Altri enti';
    (nv[ente] = nv[ente] || {})[nome] = { nome, qual: /^-+$/.test(r[3]) ? '' : (r[3] || '') };
  });
  const out = { comandi: gruppi(per), nonvvf: gruppi(nv) };
  betaCacheScrivi_('persone', JSON.stringify(out));
  return out;
}


// ================= PROFILO PERSONALE: turno e salto (solo personale VVF) =================
// Scheda BETA_Profili (creata da sola): Nome | Comando | Turno | Salto | Aggiornato
const BETA_FOGLIO_PROFILI = 'BETA_Profili';
function betaFoglioProfili_() {
  const ss = SpreadsheetApp.openById(BETA_DB_ID);
  let sh = ss.getSheetByName(BETA_FOGLIO_PROFILI);
  if (!sh) { sh = ss.insertSheet(BETA_FOGLIO_PROFILI); sh.getRange(1, 1, 1, 5).setValues([['Nome', 'Comando', 'Turno', 'Salto', 'Aggiornato']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function betaLeggiProfilo_(nome, comando) {
  const v = betaFoglioProfili_().getDataRange().getDisplayValues();
  for (let r = v.length - 1; r >= 1; r--) if (v[r][0] === String(nome).trim() && v[r][1] === String(comando).trim()) return { turno: v[r][2], salto: v[r][3], aggiornato: v[r][4] };
  return null;
}
function betaSalvaProfilo_(d) {
  if (!d.nome || !d.comando) throw new Error('Nome e Comando obbligatori');
  if (d.turno && !/^(A|B|C|D|Giornaliero.*)$/i.test(d.turno)) throw new Error('Turno non valido');
  if (d.salto && !/^[1-8]$/.test(String(d.salto))) throw new Error('Salto non valido');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = betaFoglioProfili_(), v = sh.getDataRange().getValues();
    const riga = [String(d.nome).trim(), String(d.comando).trim(), d.turno || '', d.salto || '', new Date()];
    for (let r = 1; r < v.length; r++) if (v[r][0] === riga[0] && v[r][1] === riga[1]) { sh.getRange(r + 1, 1, 1, 5).setValues([riga]); return { aggiornato: true }; }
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
function betaDatiPdf_(comando, squadra, giorni) {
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
    const iTs = 0, iNom = c('Personale partecipante'), iOrg = c('Comando/Direzione ORGANIZZATORE'), iTeam = c('Team'), iIcs = c('Incident Command System'), iApp = c('Comando/Direzione APPARTENENZA');
    const visti = {};
    for (let r = reg.length - 1; r >= 1; r--) {   // dal più recente: in caso di doppioni vale l'ultima registrazione
      const x = reg[r];
      if (!x[iNom] || String(x[iOrg]).trim() !== String(comando).trim()) continue;
      if (squadra && String(x[iTeam]).trim() !== String(squadra).trim()) continue;
      if (!(x[iTs] instanceof Date) || giorni.indexOf(Utilities.formatDate(x[iTs], tz, 'yyyy-MM-dd')) < 0) continue;
      const chiave = String(x[iNom]).trim();
      if (visti[chiave]) continue;
      visti[chiave] = { chiave, funzione: String(x[iIcs] || ''), appartenenza: String(x[iApp] || '') };
    }
    const el = ss.getSheetByName('Elenco_Filtrato').getDataRange().getDisplayValues();
    const per = {}; el.slice(1).forEach(r => per[String(r[1]).trim()] = { comando: r[2], qual: r[3], cell: r[5] });
    const ord = {}; ss.getSheetByName('Qualifiche').getDataRange().getDisplayValues().forEach(r => ord[String(r[0]).trim()] = Number(r[1]) || 99);
    out.personale = Object.values(visti).map(v => {
      const e = per[v.chiave] || {};
      const nome = v.chiave.split(' - ')[0].trim();
      const resp = /responsabile/i.test(v.funzione);
      const com = e.comando || v.appartenenza;
      const cf = (v.chiave.split(' - ')[1] || '').trim();
      return { nome, cf, qual: e.qual || '', ordine: ord[e.qual] || 99, comando: com, sigla: (out.sigle || {})[com] || '', funzione: v.funzione, cell: resp ? (e.cell || '') : '' };
    }).sort((a, b) => a.ordine - b.ordine || a.nome.localeCompare(b.nome));
  }
  return out;
}


// Cambia la funzione ICS di un partecipante già registrato a un piano (corregge la sua ultima registrazione,
// senza crearne un'altra: niente doppioni nel libretto).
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
      if (!(x[0] instanceof Date) || giorni.indexOf(Utilities.formatDate(x[0], tz, 'yyyy-MM-dd')) < 0) continue;
      sh.getRange(r + 1, iIcs + 1).setValue(d.funzione || '');
      Logger.log('Funzione ICS di ' + d.nome + ' (riga ' + (r + 1) + '): ' + d.funzione);
      return { riga: r + 1 };
    }
    throw new Error('Registrazione di ' + d.nome + ' non trovata per questo addestramento');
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
