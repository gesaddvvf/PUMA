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

function betaSoloExtra_(r) {
  const o = {}; Object.keys(r || {}).filter(k => /^x_/.test(k)).forEach(k => o[k] = r[k]); return o;
}

function betaSalvaBozzaSenzaLock_(d, stato) {
  {
    const { sh, righe } = betaRigheBozze_();
    const ora = new Date(), m = d.meta || {};
    let x = d.id ? righe.find(x => x.r[0] === d.id) : null;
    if (x && x.r[3] === 'CONCLUSO') throw new Error('Questa pianificazione è già stata conclusa e inviata');
    const id = x ? x.r[0] : Utilities.getUuid().slice(0, 8).toUpperCase();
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
