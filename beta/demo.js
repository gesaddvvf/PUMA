/* P.U.M.A. BETA — modalità esempio: modulo simulato e bozze salvate solo sul telefono.
   Le domande ricalcano le colonne di Piano_Di_Sicurezza; opzioni e salti sono indicativi:
   con la beta collegata arrivano quelli veri, letti dal Modulo Google. */
(function () {
  const C = v => ({ v, nav: 'CONTINUE', goto: null });
  const G = (v, goto) => ({ v, nav: 'GO_TO_PAGE', goto });
  const MC = (id, titolo, scelte, obbl = true, extra = {}) => Object.assign({ id, tipo: 'MULTIPLE_CHOICE', titolo, obbl, scelte: scelte.map(s => typeof s === 'string' ? C(s) : s) }, extra);
  const LI = (id, titolo, scelte, obbl = true) => ({ id, tipo: 'LIST', titolo, obbl, scelte: scelte.map(s => typeof s === 'string' ? C(s) : s) });
  const TX = (id, titolo, obbl = false, aiuto = '') => ({ id, tipo: 'TEXT', titolo, obbl, aiuto });
  const PRE = ['Effettuata prima delle 24 h dall\'addestramento', 'Effettuata nelle 24 h precedenti', 'Non effettuata'];
  const COMANDI = ['Comando Bologna', 'Comando Ferrara', 'Comando Forlì-Cesena', 'Comando Modena', 'Comando Padova', 'Comando Parma', 'Comando Piacenza',
                   'Comando Pordenone', 'Comando Ravenna', 'Comando Reggio Emilia', 'Comando Rimini', 'Comando Firenze', 'Comando Udine', 'Direzione Emilia-Romagna'];
  const TIPI = ['SAF (Speleo Alpino Fluviale) BASICO', 'SAF (Speleo Alpino Fluviale) AVANZATO', 'SFA (Soccorso Fluviale Alluvionale)', 'TPSS', 'LIFM', 'Cinofili', 'Corso di Formazione'];

  const SCHEMA_PIANO = {
    modulo: 'piano', titoloModulo: 'Piano di Sicurezza', titolo: 'P.U.M.A. VVF - MODULO PIANIFICAZIONE ADDESTRAMENTO (ESEMPIO)', bozze: true, soloTest: true,
    pagine: [
      { id: 'p0', titolo: 'P.U.M.A. VVF - MODULO PIANIFICAZIONE ADDESTRAMENTO', descr: 'Da compilare a cura del responsabile dell\'addestramento o suo delegato.', dopo: null,
        items: [MC('1', 'Compilazione', [G('Reale', 'pg2'), G('Test', 'pgT')])] },
      { id: 'pgT', titolo: 'Prova', descr: 'Il PDF viene inviato solo all\'indirizzo indicato.', dopo: { nav: 'CONTINUE', goto: null },
        items: [TX('56', 'Destinatario Piano di Sicurezza - TEST', true)] },
      { id: 'pg2', titolo: 'Dati dell\'addestramento', descr: '', dopo: { nav: 'CONTINUE', goto: null },
        items: [
          LI('2', 'Comando Organizzatore', COMANDI),
          MC('3', 'Gestione Pasti', ['Non Considerato', 'Richiesta Buono Pasto', 'Pasto in sede']),
          LI('4', 'Squadra', ['ALFA', 'BRAVO', 'CHARLIE', 'DELTA', 'Giornaliero']),
          TX('5', 'Disposizione di Riferimento', true),
          { id: '6', tipo: 'PARAGRAPH_TEXT', titolo: 'Descrizione Manovre/Attività', obbl: true },
          LI('7', 'Tipologia addestramento', TIPI),
          MC('8', 'Si vuole compilare la matrice di rischio per Addestramenti?', [G('SI - Ambiente terrestre / ipogeo', 'pgA'), G('SI - Ambiente fluviale', 'pgB'), G('NO', 'pgC')])
        ] },
      { id: 'pgA', titolo: 'Matrice di rischio - Addestramenti', descr: 'Valutazione del rischio dell\'addestramento.', dopo: { nav: 'GO_TO_PAGE', goto: 'pgC' },
        items: [
          MC('9', 'A01 - Programmazione attività', PRE), MC('10', 'A02 - Pianificazione e analisi ambientale', PRE),
          MC('11', 'A03 - Operatori', ['Della stessa sede di servizio', 'Di sedi diverse dello stesso Comando', 'Di Comandi diversi']),
          MC('12', 'A04 - Omogeneità delle competenze', ['Operatori con lo stesso livello operativo', 'Operatori con diversi livelli operativi']),
          MC('13', 'A05 - Allenamento leader: ultima operazione effettuata dal leader', ['<1 mese', '1-6 mesi', '>6 mesi']),
          MC('14', 'A06 - Allenamento squadra: ultima operazione effettuata dal componente che si è addestrato meno recentemente', ['<1 mese', '1-6 mesi', '>6 mesi']),
          MC('15', 'A07 - Meteo', ['Condizioni stabili', 'Condizioni variabili', 'Adozione allerta meteo']),
          MC('16', 'A08 - Temperatura dell\'aria', ['inferiore a 5 °C', 'tra 5 °C e 20 °C', 'tra 20 °C e 30 °C', 'superiore a 30 °C']),
          MC('17', 'A09 - Attrezzature', ['Già impiegate dagli operatori', 'Nuove o poco conosciute']),
          MC('18', 'A10 - Conoscenza del sito', ['Conosciuto da tutti', 'Conosciuto solo dal leader', 'Sconosciuto']),
          MC('19', 'A11 - Sicurezza', ['Comunicazioni efficienti lungo tutto il percorso', 'Comunicazioni parziali', 'Assenza di comunicazioni']),
          MC('20', 'A12 - Soccorso alla squadra', ['Autosoccorso', 'Squadra di supporto presente', 'Soccorso esterno'])
        ] },
      { id: 'pgB', titolo: 'Matrice di rischio - Fluviale', descr: '', dopo: { nav: 'CONTINUE', goto: null },
        items: [
          MC('21', 'B01 - Programmazione attività', PRE),
          MC('25', 'B05 - Meteo', ['Condizioni stabili', 'Condizioni variabili', 'Adozione allerta meteo']),
          MC('26', 'B06 - Temperatura dell\'aria', ['inferiore a 5 °C', 'tra 5 °C e 20 °C', 'superiore a 20 °C']),
          MC('29', 'B09 - Regime idrico', ['Magra', 'Normale', 'Piena'])
        ] },
      { id: 'pgC', titolo: 'Informativa', descr: '', dopo: { nav: 'CONTINUE', goto: null },
        items: [{ id: '41', tipo: 'CHECKBOX', titolo: 'C01 - Informativa', obbl: false, scelte: [C('Per presa visione.'), C('Per conoscenza.')] }] },
      { id: 'pgD', titolo: 'Luogo, orari e mezzi', descr: '', dopo: { nav: 'CONTINUE', goto: null },
        items: [
          TX('42', 'Coordinate', true, 'Formato: 44.222600, 12.040700'),
          { id: 'x_ambulanza', tipo: 'TEXT', titolo: 'Punto di ritrovo Ambulanza', aiuto: 'Coordinate del punto di ritrovo con il 118 (tocca 🗺️ per sceglierlo sulla mappa).', obbl: false, coord: true, extra: true },
          { id: 'x_elicottero', tipo: 'TEXT', titolo: 'Punto di ritrovo Elicottero', aiuto: 'Coordinate dell\'area di atterraggio / ritrovo elisoccorso (tocca 🗺️ per sceglierla sulla mappa).', obbl: false, coord: true, extra: true },
          TX('43', 'Area di Addestramento', true),
          { id: '44', tipo: 'DATETIME', titolo: 'Giorno ed Ora Inizio', obbl: true },
          { id: '45', tipo: 'DATETIME', titolo: 'Giorno ed Ora Fine', obbl: true },
          TX('46', 'Targhe, sigle o tipologia'), TX('47', 'Canale Radio (VHF)'), TX('48', 'Canale Radio di Squadra (UHF)'),
          { id: '49', tipo: 'CHECKBOX', titolo: 'Attrezzatura di primo soccorso sanitario', obbl: false, altro: true, scelte: [C('Zaino Sanitario'), C('DAE'), C('Presidi'), C('Barella')] },
          MC('55', 'Suddivisione automatica in sottosquadre', ['SI', 'NO'], false)
        ] }
    ]
  };
  const SCHEMA_REG = {
    modulo: 'registrazione', titoloModulo: 'Registrazione attività', titolo: 'Registrazione attività (ESEMPIO)', bozze: false, soloTest: false,
    pagine: [{ id: 'r0', titolo: 'Registrazione attività', descr: 'Esempio semplificato.', dopo: null, items: [
      LI('r1', 'Comando/Direzione APPARTENENZA', COMANDI), TX('r2', 'Personale partecipante', true),
      MC('r3', 'Che cosa vuoi fare?', ['2a - REGISTRAZIONE addestramento COLLETTIVO', '2b - REGISTRAZIONE addestramenti e interventi INDIVIDUALI']),
      { id: 'r4', tipo: 'DATETIME', titolo: 'Giorno ed Ora Inizio', obbl: true }, { id: 'r5', tipo: 'DATETIME', titolo: 'Giorno ed Ora Fine', obbl: true }
    ] }]
  };
  const SCHEMA_PROF = {
    modulo: 'profilazione', titoloModulo: 'Profilazione individuale', titolo: 'Profilazione (ESEMPIO)', bozze: false, soloTest: false,
    pagine: [{ id: 'f0', titolo: 'Profilazione individuale', descr: 'Esempio semplificato.', dopo: null, items: [
      TX('f1', 'Cognome e Nome', true), LI('f2', 'Comando/Direzione APPARTENENZA', COMANDI), TX('f3', 'Numero di telefono', false), TX('f4', 'Indirizzo e-mail', true)
    ] }]
  };
  const SCHEMI = { piano: SCHEMA_PIANO, registrazione: SCHEMA_REG, profilazione: SCHEMA_PROF };
  const K = 'puma_beta_demo_bozze';
  const leggi = () => { try { return JSON.parse(localStorage.getItem(K) || '[]'); } catch (e) { return []; } };
  const scrivi = b => localStorage.setItem(K, JSON.stringify(b));
  const pausa = ms => new Promise(r => setTimeout(r, ms));

  window.DemoAPI = {
    async get(p) {
      await pausa(150);
      if (p.a === 'schema') return { ok: true, schema: JSON.parse(JSON.stringify(SCHEMI[p.m])) };
      if (p.a === 'bozze') return { ok: true, bozze: leggi().filter(b => b.stato === 'PIANIFICATO').map(b => Object.assign({}, b, { risposte: undefined })) };
      if (p.a === 'bozza') { const b = leggi().find(b => b.id === p.id); if (!b) throw new Error('non trovata'); return { ok: true, bozza: b }; }
      return { ok: true };
    },
    async post(d) {
      await pausa(300);
      const el = leggi();
      if (d.a === 'salvaBozza') {
        let b = d.id && el.find(b => b.id === d.id);
        if (!b) { b = { id: Math.random().toString(36).slice(2, 10).toUpperCase(), creata: new Date().toISOString(), modulo: d.m }; el.push(b); }
        Object.assign(b, d.meta || {}, { stato: 'PIANIFICATO', aggiornata: new Date().toISOString(), risposte: d.risposte, pagina: d.pagina });
        scrivi(el); return { ok: true, id: b.id };
      }
      if (d.a === 'eliminaBozza') { scrivi(el.filter(b => b.id !== d.id)); return { ok: true }; }
      if (d.a === 'invia') {
        const b = d.bozzaId && el.find(b => b.id === d.bozzaId);
        if (b) { b.stato = 'CONCLUSO'; b.risposte = d.risposte; scrivi(el); }
        window.__ultimoInvio = d;
        return { ok: true, inviata: new Date().toISOString(), foglio: '(esempio: nessun dato inviato)', test: d.m === 'piano' };
      }
      throw new Error('azione sconosciuta');
    }
  };
})();
