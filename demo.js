/* P.U.M.A. BETA — modalità esempio: modulo simulato e bozze salvate solo sul telefono.
   Le domande ricalcano le colonne di Piano_Di_Sicurezza; opzioni e salti sono indicativi:
   con la beta collegata arrivano quelli veri, letti dal Modulo Google. */
(function () {
  const C = v => ({ v, nav: 'CONTINUE', goto: null });
  const G = (v, goto) => ({ v, nav: 'GO_TO_PAGE', goto });
  const MC = (id, titolo, scelte, obbl = true, extra = {}) => Object.assign({ id, tipo: 'MULTIPLE_CHOICE', titolo, obbl, scelte: scelte.map(s => typeof s === 'string' ? C(s) : s) }, extra);
  const LI = (id, titolo, scelte, obbl = true) => ({ id, tipo: 'LIST', titolo, obbl, scelte: scelte.map(s => typeof s === 'string' ? C(s) : s) });
  const TX = (id, titolo, obbl = false, aiuto = '') => ({ id, tipo: 'TEXT', titolo, obbl, aiuto });
  const PRE = ['Effettuata prima delle 24 h dall\'addestramento', 'Effettuata entro le 24 h dall\'addestramento'];
  const COMANDI = ['Comando Bologna', 'Comando Ferrara', 'Comando Forlì-Cesena', 'Comando Modena', 'Comando Padova', 'Comando Parma', 'Comando Piacenza',
                   'Comando Pordenone', 'Comando Ravenna', 'Comando Reggio Emilia', 'Comando Rimini', 'Comando Firenze', 'Comando Udine', 'Direzione Emilia-Romagna'];
  const TIPI = ['SAF (Speleo Alpino Fluviale) BASICO', 'SAF (Speleo Alpino Fluviale) AVANZATO', 'SFA (Soccorso Fluviale Alluvionale)', 'TPSS', 'LIFM', 'Cinofili', 'Corso di Formazione'];

  const SCHEMA_PIANO = {
    modulo: 'piano', titoloModulo: 'Piano delle Operazioni', titolo: 'P.U.M.A. VVF - MODULO PIANIFICAZIONE ADDESTRAMENTO (ESEMPIO)', bozze: true, soloTest: true,
    pagine: [
      { id: 'p0', titolo: 'P.U.M.A. VVF - MODULO PIANIFICAZIONE ADDESTRAMENTO', descr: 'Da compilare a cura del responsabile dell\'addestramento o suo delegato.', dopo: null,
        items: [MC('1', 'Compilazione', [G('Reale', 'pg2'), G('Test', 'pgT')])] },
      { id: 'pgT', titolo: 'Prova', descr: 'Il PDF viene inviato solo all\'indirizzo indicato.', dopo: { nav: 'CONTINUE', goto: null },
        items: [TX('56', 'Destinatario Piano delle Operazioni - TEST', true)] },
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
          MC('11', 'A03 - Operatori', ['Della stessa sede di servizio', 'Da sedi di servizio diverse']),
          MC('12', 'A04 - Omogeneità delle competenze', ['Operatori con stesso livello operativo', 'Operatori con diversi livelli operativi']),
          MC('13', 'A05 - Allenamento leader: ultima operazione effettuata dal leader', ['< 3 mesi', '<6 mesi', '>6 mesi']),
          MC('14', 'A06 - Allenamento squadra: ultima operazione effettuata dal componente che si è addestrato meno recentemente', ['< 3 mesi', '<6 mesi', '>6 mesi']),
          MC('15', 'A07 - Meteo', ['sole/sereno', 'coperto/pioggia/vento', 'neve', 'adozione allerta meteo']),
          MC('16', 'A08 - Temperatura dell\'aria', ['> 20 °C', 'tra 5 °C e 20 °C', '< 5 °C']),
          MC('17', 'A09 - Attrezzature', ['Già impiegate dagli operatori', 'Di nuova assegnazione/primo utilizzo']),
          MC('18', 'A10 - Conoscenza del sito', ['Conosciuto solo dal leader', 'Conosciuto da tutti gli operatori', 'Sconosciuto']),
          MC('19', 'A11 - Sicurezza', ['Comunicazioni efficienti lungo tutto il percorso', 'Comunicazioni difficoltose']),
          MC('20', 'A12 - Soccorso alla squadra', ['Autosoccorso', 'Struttura dedicata'])
        ] },
      { id: 'pgB', titolo: 'Matrice di rischio - Fluviale', descr: '', dopo: { nav: 'GO_TO_PAGE', goto: 'pgC' },
        items: [
          MC('21', 'B01 - Programmazione attività', PRE),
          MC('25', 'B05 - Meteo', ['Sole/sereno', 'Coperto/pioggia/vento', 'Neve', 'Adozione allerta meteo']),
          MC('26', 'B06 - Temperatura dell\'aria', ['> 20 °C', 'tra 10 °C e 20 °C', '< 10 °C']),
          MC('29', 'B09 - Regime idrico', ['Magra', 'Morbida, ordinario', 'Piena'])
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
          { id: '50', tipo: 'CHECKBOX', titolo: 'Manovre SAF Avanzato previste', obbl: false, scelte: [
            'I Ciclo - 1 - Calata e recupero (A)', 'I Ciclo - 2 - Esecuzione di nodi e ancoraggi (A)', 'I Ciclo - 3 - Movimentazione su corda singola (A)',
            'II Ciclo - 1 - Teleferica (B)', 'II Ciclo - 2 - Recupero con barella (B)', 'III Ciclo - 1 - Paranco (C)', 'III Ciclo - 2 - Svincolo (C)'].map(C) },
          MC('55', 'Suddivisione automatica in sottosquadre', ['SI', 'NO'], false)
        ] }
    ]
  };
  const SCHEMA_REG = {
    modulo: 'registrazione', titoloModulo: 'Registrazione attività', titolo: 'Registrazione attività (ESEMPIO)', bozze: false, soloTest: false,
    pagine: [{ id: 'r0', titolo: 'Registrazione attività', descr: 'Esempio semplificato.', dopo: null, items: [
      LI('r1', 'Comando/Direzione APPARTENENZA', COMANDI), TX('r2', 'Personale partecipante', true),
      MC('r3', 'Che cosa vuoi fare?', ['2a - REGISTRAZIONE addestramento COLLETTIVO', '2b - REGISTRAZIONE addestramenti e interventi INDIVIDUALI']),
      LI('r6', 'Comando/Direzione ORGANIZZATORE', COMANDI, false), LI('r7', 'Team', ['ALFA', 'BRAVO', 'CHARLIE', 'DELTA', 'Giornaliero'], false),
      LI('r8', 'Incident Command System', ['⚪Funzione Comando (Responsabile Addestramento - IC)', '⚪Funzione Comando (Responsabile Tecnico Manovre)', '🔴Funzione Operazioni (per la maggioranza del personale presente agli  addestramenti)', '🟡Funzione Logistica'], false),
      { id: 'r9', tipo: 'DATE', titolo: 'Data Addestramento Collettivo', obbl: false },
      LI('r10', 'Attività', ['Addestramento', 'Intervento'], false),
      { id: 'r4', tipo: 'DATETIME', titolo: 'Giorno ed Ora Inizio', obbl: true }, { id: 'r5', tipo: 'DATETIME', titolo: 'Giorno ed Ora Fine', obbl: true }
    ] }]
  };
  const SCHEMA_PROF = {
    modulo: 'profilazione', titoloModulo: 'Profilazione individuale', titolo: 'Profilazione (ESEMPIO)', bozze: false, soloTest: false,
    pagine: [{ id: 'f0', titolo: 'Profilazione individuale', descr: 'Esempio semplificato.', dopo: null, items: [
      TX('f1', 'Nome', true), TX('f1b', 'Cognome', true), TX('f1c', 'Codice Fiscale', true), TX('f4', 'e-mail', true), TX('f3', 'Cellulare', false),
      LI('f6', 'Amministrazione/Ente/Associazione di appartenenza', ['Corpo Nazionale dei Vigili del Fuoco', 'Volontariato Croce Rossa Italiana', 'In Quiescenza', 'Altro']),
      LI('f5', 'Qualifica', ['VF', 'VE', 'VC', 'CS', 'CSE', 'CR', 'DVD']), LI('f2', 'Direzione/Comando Appartenenza', COMANDI),
      { id: 'f7', tipo: 'CHECKBOX', titolo: 'Corsi in possesso', obbl: false, scelte: ['SAF (Speleo Alpino Fluviale) BASICO', 'TPSS (Tecniche di Primo Soccorso Sanitario)', 'NBCR 0 (Nucleare Biologico Chimico Radiologico)', 'ATP (Autoprotezione in ambiente acquatico)'].map(v => ({ v })) }
    ] }]
  };
  const SCHEMI = { piano: SCHEMA_PIANO, registrazione: SCHEMA_REG, profilazione: SCHEMA_PROF };
  const K = 'puma_beta_demo_bozze';
  const leggi = () => { try { return JSON.parse(localStorage.getItem(K) || '[]'); } catch (e) { return []; } };
  const scrivi = b => localStorage.setItem(K, JSON.stringify(b));
  const impDemo = () => JSON.parse(localStorage.getItem('puma_beta_demo_imp') || 'null') || [{
  id: 'IMP_DEMO_RONCO', creato: '2026-11-20T10:00:00Z', aggiornato: '2026-11-20T10:00:00Z', livello: 'comando', ambito: 'Comando Forlì-Cesena',
  titolo: 'Fiume Ronco – siti SAF/SFA', descrizione: 'Siti di addestramento sul fiume Ronco. Accesso dalla strada arginale; con regime di piena si usa solo il sito in quota.',
  siti: [{ nome: 'Ponte di San Martino', meteo: 'Regime idrico ordinario', coord: '44.222600, 12.040700', note: 'Parcheggio mezzi sull\'argine destro', rischi: 'Sponde franose dopo le piene; linea elettrica sopra il ponte' },
         { nome: 'Briglia di Meldola', meteo: 'Regime idrico di magra', coord: '44.127900, 12.059300', note: '' },
         { nome: 'Parete di Predappio Alta', meteo: 'Regime idrico di piena', coord: '44.093900, 11.968100', note: 'Solo manovre in parete' }],
  pdfNome: 'Documento_impianto_Ronco.pdf', pdfUrl: '#pdf-di-prova', autore: 'Pelizza Andrea', stato: 'ATTIVO' }];
const pausa = ms => new Promise(r => setTimeout(r, ms));

  // ---- accessi simulati (solo in modalità esempio) ----
  const KU = 'puma_beta_demo_utenti', SUPER = ['Pelizza Andrea', 'Franz Francesco'];
  const U = () => JSON.parse(localStorage.getItem(KU) || '{}'), salvaU = x => localStorage.setItem(KU, JSON.stringify(x));
  const kk = (n, c) => n + '|' + c;
  const liv = (n, c) => SUPER.includes(n) ? 6 : ((U()[kk(n, c)] || {}).livello || 0);
  const stato = (n, c) => { const u = U()[kk(n, c)] || {}; return { livello: liv(n, c), haPassword: !!u.pw, email: n[0].toLowerCase() + '*****@vigilfuoco.it', richiesta: u.richiesta ? { livello: u.richiesta } : null }; };
  const sess = t => { const m = /^demo\|(.+)\|(.+)$/.exec(t || ''); return m ? { nome: m[1], comando: m[2], livello: liv(m[1], m[2]) } : null; };
  const serve = (t, min) => { const x = sess(t); if (!x) throw new Error('🔒 questa azione richiede l\'accesso con password'); if (x.livello < min) throw new Error('🔒 livello insufficiente'); return x; };
  const ok = (n, c) => Object.assign({ ok: true, token: 'demo|' + n + '|' + c }, stato(n, c));

  window.DemoAPI = {
    async get(p) {
      await pausa(150);
      if (p.a === 'impianti') {
        const dir = /forl|ravenna|rimini|emilia/i.test(p.comando) ? 'Direzione Emilia-Romagna' : '';
        return { ok: true, impianti: impDemo().filter(d => d.stato !== 'ARCHIVIATO' && (d.livello === 'direzione' ? d.ambito === dir : d.ambito === p.comando)) };
      }
      if (p.a === 'schema') return { ok: true, schema: JSON.parse(JSON.stringify(SCHEMI[p.m])) };
      if (p.a === 'bozze') return { ok: true, bozze: leggi().filter(b => b.stato === 'PIANIFICATO').map(b => Object.assign({}, b, { risposte: undefined })) };
      if (p.a === 'pianiPeriodo') {
        const pi = leggi().filter(b => ['PIANIFICATO', 'CONCLUSO'].includes(b.stato) && String(b.inizio).slice(0, 10) >= p.da && String(b.inizio).slice(0, 10) <= p.al)
          .map(b => ({ codice: b.id, fonte: 'beta', stato: b.stato, comando: b.comando, squadra: b.squadra, tipologia: b.tipologia, inizio: b.inizio, giorni: [String(b.inizio).slice(0, 10)], descrizione: b.descrizione, risposte: b.risposte }));
        const d = new Date(); d.setDate(d.getDate() + 3); const g = d.toISOString().slice(0, 10);
        if (g >= p.da && g <= p.al) pi.push({ codice: g.replace(/-/g, '') + '_EMIFC_BRA_SFA', fonte: 'beta', stato: 'PIANIFICATO', comando: 'Comando Forlì-Cesena', squadra: 'BRAVO', tipologia: 'SFA (Soccorritore Fluviale Alluvionale)', inizio: g + 'T09:00', giorni: [g], descrizione: 'Esercitazione regionale fiume Ronco', risposte: { x_impianto: 'IMP_DEMO_RONCO', x_impianto_titolo: 'Fiume Ronco', x_sito_previsto: 0 } });
        return { ok: true, piani: pi };
      }
      if (p.a === 'pianiGiorno') {
        const pi = leggi().filter(b => ['PIANIFICATO', 'CONCLUSO'].includes(b.stato) && String(b.inizio).slice(0, 10) === p.giorno)
          .map(b => ({ codice: b.id, fonte: 'beta', stato: b.stato, comando: b.comando, squadra: b.squadra, tipologia: b.tipologia, inizio: b.inizio, descrizione: b.descrizione, risposte: b.risposte }));
        pi.push({ codice: 'PDS-512', fonte: 'modulo', stato: 'INVIATO', comando: 'Comando Ravenna', squadra: 'ALFA', tipologia: 'SFA (Soccorso Fluviale Alluvionale)', inizio: p.giorno + 'T09:00', fine: p.giorno + 'T13:00', descrizione: 'Esempio da Modulo Google' });
        pi.forEach(x => { if (x.codice === 'PDS-512') x.iscritto = !!p.nome; });
        return { ok: true, piani: pi };
      }
      if (p.a === 'profilo') { const pr = JSON.parse(localStorage.getItem('puma_beta_demo_prof') || '{}'); return { ok: true, profilo: pr[p.nome + '|' + p.comando] || null, accesso: stato(p.nome, p.comando) }; }
      if (p.a === 'canali') return { ok: true, vhfComando: { 'Comando Forlì-Cesena': '34', 'Comando Ravenna': '28', 'Comando Rimini': '76' }[p.comando] || '', vhfUsati: ['34', '76', '28', '102', '116'], uhfUsati: ['Dir 15 aST', 'Dir 1 aST', 'Dir 7 aST', 'Rip 24'] };
      if (p.a === 'invito') { const m = /^inv\|(.+)\|(.+)$/.exec(p.t || ''); if (!m) throw new Error('link non valido'); return Object.assign({ ok: true, nome: m[1], comando: m[2] }, stato(m[1], m[2])); }
      if (p.a === 'persone') return { ok: true, comandi: [
        { comando: 'Comando Forlì-Cesena', direzione: 'Direzione Emilia-Romagna', persone: [['Bianchi Marco', 'CS', '', '', '', 'BNCMRC75B12D704Z'], ['Pelizza Andrea', 'VE', '', '', '', 'PLZNDR80A01A001X'], ['Rossi Luca', 'VC', '', '', '', 'RSSLCU82C15D704K'], ['Verdi Paolo', 'CSE', '', '', '', 'VRDPLA70D20H199T']] },
        { comando: 'Comando Ravenna', direzione: 'Direzione Emilia-Romagna', persone: [['Neri Giulia', 'VF', '', '', '', 'NREGLI90E45H199W'], ['Gialli Sara', 'CS', '', '', '', 'GLLSRA88H50H294Q']] },
        { comando: 'Comando Rimini', direzione: 'Direzione Emilia-Romagna', persone: [['Blu Franco', 'CR']] } ],
        nonvvf: [{ comando: 'Volontariato Croce Rossa Italiana', persone: [['Sarti Gianmarco', '']] }, { comando: 'In Quiescenza', persone: [['Ceccagnoli Francesco', '']] }] };
      if (p.a === 'datiPdf') return { ok: true,
        comando: { 'Indirizzo': 'Via Guido Martin, 2, 47121, Forlì, FC', 'Telefono SO': '0543 000000', 'PEC Comando': 'com.forlicesena@cert.vigilfuoco.it', 'PEC SO': 'com.salaop.forlicesena@cert.vigilfuoco.it' },
        tipologie: [{ t: 'TPSS', sigla: 'TPSS', soloRegistro: true }, { t: 'SAF (Speleo Alpino Fluviale) BASICO', sigla: 'BAS', soloRegistro: false }, { t: 'Corso di Formazione', sigla: 'COR', soloRegistro: false }],
        sigle: { 'Comando Forlì-Cesena': 'ComFC', 'Comando Ravenna': 'ComRA', 'Comando Rimini': 'ComRN' },
        soglie: [{ m: 'B', da: 22, a: 45, esito: 'RISCHIO BASSO' }, { m: 'B', da: 45, a: 72, esito: 'RISCHIO MEDIO' }, { m: 'B', da: 72, a: 416, esito: 'RISCHIO ALTO' },
          { m: 'A', da: 22, a: 40, esito: 'RISCHIO BASSO' }, { m: 'A', da: 40, a: 52, esito: 'RISCHIO MEDIO' }, { m: 'A', da: 52, a: 90, esito: 'RISCHIO ALTO' }],
        matrici: [['A01', "Effettuata prima delle 24 h dall'addestramento", 3], ['A01', "Effettuata entro le 24 h dall'addestramento", 9], ['A02', "Effettuata prima delle 24 h dall'addestramento", 9], ['A02', "Effettuata entro le 24 h dall'addestramento", 3],
          ['A03', 'Della stessa sede di servizio', 3], ['A03', 'Da sedi di servizio diverse', 6], ['A04', 'Operatori con stesso livello operativo', 1], ['A04', 'Operatori con diversi livelli operativi', 6],
          ['A05', '< 3 mesi', 3], ['A05', '<6 mesi', 6], ['A05', '>6 mesi', 9], ['A06', '< 3 mesi', 3], ['A06', '<6 mesi', 6], ['A06', '>6 mesi', 9],
          ['A07', 'sole/sereno', 1], ['A07', 'coperto/pioggia/vento', 3], ['A07', 'neve', 6], ['A07', 'adozione allerta meteo', 9], ['A08', '> 20 °C', 3], ['A08', 'tra 5 °C e 20 °C', 1], ['A08', '< 5 °C', 6],
          ['A09', 'Già impiegate dagli operatori', 1], ['A09', 'Di nuova assegnazione/primo utilizzo', 6], ['A10', 'Conosciuto solo dal leader', 6], ['A10', 'Conosciuto da tutti gli operatori', 1], ['A10', 'Sconosciuto', 9],
          ['A11', 'Comunicazioni efficienti lungo tutto il percorso', 1], ['A11', 'Comunicazioni difficoltose', 6], ['A12', 'Autosoccorso', 6], ['A12', 'Struttura dedicata', 1],
          ['B01', "Effettuata prima delle 24 h dall'addestramento", 3], ['B01', "Effettuata entro le 24 h dall'addestramento", 9], ['B05', 'Sole/sereno', 1], ['B05', 'Coperto/pioggia/vento', 3], ['B05', 'Neve', 6], ['B05', 'Adozione allerta meteo', 9],
          ['B06', '> 20 °C', 3], ['B06', 'tra 10 °C e 20 °C', 1], ['B06', '< 10 °C', 6], ['B09', 'Magra', 4], ['B09', 'Morbida, ordinario', 2], ['B09', 'Piena', 9]].map(([cod, risposta, punti]) => ({ m: cod[0], cod, risposta, punti, max: cod === 'B01' || cod === 'B05' || cod === 'B09' || /^A0[1256]|A07|A10/.test(cod) ? 9 : 6 })),
        personale: [
          { nome: 'Verdi Paolo', cf: 'VRDPLA70A01D704X', qual: 'CSE', comando: 'Comando Forlì-Cesena', funzione: '⚪Funzione Comando (Responsabile Addestramento - IC)', cell: '333 0000000' },
          { nome: 'Bianchi Marco', qual: 'CS', comando: 'Comando Forlì-Cesena', funzione: '⚪Funzione Comando (Responsabile Tecnico Manovre)', cell: '333 1111111' },
          { nome: 'Rossi Luca', qual: 'VC', comando: 'Comando Forlì-Cesena', funzione: '🔴Funzione Operazioni (per la maggioranza del personale presente agli addestramenti)', cell: '' },
          { nome: 'Pelizza Andrea', cf: 'PLZNDR80A01A001X', qual: 'VE', comando: 'Comando Forlì-Cesena', funzione: '🔴Funzione Operazioni (per la maggioranza del personale presente agli addestramenti)', cell: '' },
          { nome: 'Neri Giulia', qual: 'VF', comando: 'Comando Ravenna', funzione: '🟡Funzione Logistica', cell: '' }]
          .filter(x => !JSON.parse(localStorage.getItem('puma_beta_demo_reg') || '[]').some(y => y.nome === x.nome))
          .concat(JSON.parse(localStorage.getItem('puma_beta_demo_reg') || '[]'))
          .filter(x => !JSON.parse(localStorage.getItem('puma_beta_demo_tolti') || '[]').includes(x.nome)) };
      if (p.a === 'bozza') { const b = leggi().find(b => b.id === p.id); if (!b) throw new Error('non trovata'); return { ok: true, bozza: b }; }
      return { ok: true };
    },
    async post(d) {
      if (d.a === 'salvaImpianto') {
        await pausa(300); const x = d.impianto, l = impDemo(), ora = new Date().toISOString();
        const o = { id: x.id || 'IMP_' + Date.now(), creato: ora, aggiornato: ora, livello: x.livello, ambito: x.ambito, titolo: x.titolo, settore: x.settore, descrizione: x.descrizione, tipologia: x.tipologia, data: x.data, siti: x.siti.map(z => { const y = Object.assign({}, z, { immagini: (z.immagini || []).concat((z.nuove || []).map((f, i) => ({ id: 'demo' + Date.now() + i, nome: f.nome, dati: f.dati }))) }); delete y.nuove; return y; }),
                    pdfNome: x.pdf ? x.pdf.nome : (x.togliPdf ? '' : ((l.find(y => y.id === x.id) || {}).pdfNome || '')), autore: 'demo', stato: 'ATTIVO' };
        o.pdfUrl = o.pdfNome ? '#pdf-di-prova' : '';
        const i = l.findIndex(y => y.id === o.id); if (i >= 0) l[i] = o; else l.push(o); localStorage.setItem('puma_beta_demo_imp', JSON.stringify(l));
        return { ok: true, impianto: o };
      }
      if (d.a === 'archiviaImpianto') { const l = impDemo(); const y = l.find(y => y.id === d.id); if (y) y.stato = 'ARCHIVIATO'; localStorage.setItem('puma_beta_demo_imp', JSON.stringify(l)); return { ok: true }; }
      if (d.a === 'associaStato') { serve(d.token, 0); return Object.assign({ ok: true }, JSON.parse(localStorage.getItem('puma_beta_demo_asso') || '{"stato":""}')); }
      if (d.a === 'associaRichiedi') { serve(d.token, 0); if (!/@vigilfuoco\.it$/i.test(d.emailVvf || '')) throw new Error('Serve un indirizzo @vigilfuoco.it');
        localStorage.setItem('puma_beta_demo_asso', JSON.stringify({ stato: 'IN ATTESA', emailVvf: d.emailVvf, emailPuma: 'a***@gmail.com' })); return { ok: true, emailPuma: 'a***@gmail.com', emailVvf: d.emailVvf }; }
      if (d.a === 'associaConferma') { serve(d.token, 0); if (d.codicePuma !== '111111' || d.codiceVvf !== '222222') throw new Error('Codici di prova: 111111 e 222222');
        const x = JSON.parse(localStorage.getItem('puma_beta_demo_asso') || '{}'); x.stato = 'CONFERMATA'; x.confermata = new Date().toISOString(); localStorage.setItem('puma_beta_demo_asso', JSON.stringify(x)); return { ok: true, stato: 'CONFERMATA' }; }
      if (d.a === 'mieiEventi') { serve(d.token, 0); const l = JSON.parse(localStorage.getItem('puma_beta_demo_ev') || '[]');
        return { ok: true, eventi: l.filter(x => x.stato !== 'CANCELLATO').map(x => Object.assign({}, x, { modificabile: x.stato === 'DA CONFERMARE' })) }; }
      if (d.a === 'evento' && d.id === 'EV-20261206-K7Q2PX') { serve(d.token, 1); return { ok: true, id: d.id, stato: 'DA CONFERMARE', tipo: 'individuale', modificabile: true, risposte: window.DEMO_EV_RISPOSTE || {} }; }
      if (d.a === 'evento') { const x = JSON.parse(localStorage.getItem('puma_beta_demo_ev') || '[]').find(x => x.id === d.id); if (!x) throw new Error('Evento non trovato'); return { ok: true, id: x.id, stato: x.stato, risposte: x.risposte || {}, modificabile: x.stato === 'DA CONFERMARE' }; }
      if (d.a === 'modificaEvento' || d.a === 'cancellaEvento') { const l = JSON.parse(localStorage.getItem('puma_beta_demo_ev') || '[]'), x = l.find(x => x.id === d.id); if (!x) throw new Error('Evento non trovato');
        if (x.stato !== 'DA CONFERMARE') throw new Error('Già confermato'); if (d.a === 'cancellaEvento') x.stato = 'CANCELLATO'; else { x.risposte = d.risposte; x.modificato = new Date().toISOString(); }
        localStorage.setItem('puma_beta_demo_ev', JSON.stringify(l)); return { ok: true }; }
      if (d.a === 'daConfermare') { serve(d.token, 1); return { ok: true, eventi: [{ id: 'EV-20261206-K7Q2PX', tipo: 'individuale', nominativi: ['Rossi Mario - RSSMRA80A01D704X'], appartenenza: 'Comando Forlì-Cesena', tipologia: 'SAF (Speleo Alpino Fluviale) BASICO', settore: 'SAF (Speleo Alpino Fluviale)', giorno: '2026-12-05', inseritoDa: 'Rossi Mario' }] }; }
      if (d.a === 'attestatiPiani') { serve(d.token, 1); return { ok: true, piani: [{ codice: 'EMIFC-20261205-ALF-SAF', comando: 'Comando Forlì-Cesena', squadra: 'ALFA', tipologia: 'SAF (Speleo Alpino Fluviale) BASICO', inizio: '2026-12-05T08:30', daScaricare: 2 }] }; }
      if (d.a === 'attestatiScaricati') return { ok: true };
      if (d.a === 'mieiAttestati') return { ok: true, eventi: [{ id: 'EV-20261205-R4TQ8M', stato: 'CONFERMATO', organizzatore: 'Comando Forlì-Cesena', squadra: 'ALFA', tipologia: 'SAF (Speleo Alpino Fluviale) BASICO', giorno: '2026-12-05', attestato: localStorage.getItem('puma_beta_demo_attric') || '', richiesto: localStorage.getItem('puma_beta_demo_attric') ? new Date().toISOString() : '' }, { id: 'EV-20261207-H2KD9W', stato: 'DA CONFERMARE', organizzatore: 'Comando Forlì-Cesena', squadra: 'BRAVO', tipologia: 'SFA', giorno: '2026-12-07', attestato: '' }] };
      if (d.a === 'personaleComando') { const q = JSON.parse(localStorage.getItem('puma_beta_demo_quiesc') || '{}');
        const tu = JSON.parse(localStorage.getItem('puma_beta_demo_turni') || '{"Bianchi Marco":["B","3"],"Pelizza Andrea":["C","3"]}');
        return { ok: true, comando: d.comando, turni: tu, qualifiche: ['CS', 'CR', 'VE', 'VC', 'VV'], tolti: [{ nome: 'Neri Paolo', motivo: 'Trasferito a Comando Bologna', qual: 'VE', da: 'Rossi Mario' }],
          richieste: [{ nome: 'Verdi Luigi', dal: '2026-12-31' }], attive: Object.keys(q).map(n => ({ nome: n, dal: q[n] })),
          persone: [['Bianchi Marco', 'CS', '', ''], ['Pelizza Andrea', 'VE', '', ''], ['Rossi Mario', 'CR', 'Rossi Mario 76', ''], ['Verdi Luigi', 'VC', '', '']].map(p => q[p[0]] ? p.concat('Q') : p) }; }
      if (d.a === 'quiescenzaImposta' || d.a === 'quiescenzaDecidi') { const q = JSON.parse(localStorage.getItem('puma_beta_demo_quiesc') || '{}');
        if (d.rientro || d.ok === false) delete q[d.nome]; else q[d.nome] = d.dal || '2026-12-31'; localStorage.setItem('puma_beta_demo_quiesc', JSON.stringify(q)); return { ok: true, stato: d.rientro ? 'ANNULLATA' : 'ATTIVA' }; }
      if (d.a === 'personaleModifica') return { ok: true };
      if (d.a === 'firmePiano') return { ok: true, firme: {} };
      if (d.a === 'firmaPiano') return { ok: true };
      if (d.a === 'caricaDocPiano') return { ok: true, id: 'demo1', nome: (d.pdf && d.pdf.nome) || 'documento.pdf', url: 'https://example.org/documento.pdf' };
      if (d.a === 'personaleTurno') { const tu = JSON.parse(localStorage.getItem('puma_beta_demo_turni') || '{"Bianchi Marco":["B","3"],"Pelizza Andrea":["C","3"]}'); tu[d.nome] = [d.turno, d.salto]; localStorage.setItem('puma_beta_demo_turni', JSON.stringify(tu)); return { ok: true }; }
      if (d.a === 'richiediAttestato') { localStorage.setItem('puma_beta_demo_attric', 'RICHIESTO'); return { ok: true }; }
      if (d.a === 'attestatiPersone') return { ok: true, persone: [{ nome: 'Bianchi Laura', qual: 'Volontaria', ente: 'Soccorso Alpino e Speleologico Emilia-Romagna', funzione: '🔴Funzione Operazioni (per la maggioranza del personale presente agli  addestramenti)', id: 'EV-20261205-R4TQ8M', stato: 'CONFERMATO' }, { nome: 'Neri Paolo', qual: '', ente: 'Croce Rossa Italiana', funzione: '🟡Funzione Logistica', id: '', stato: '' }] };
      if (d.a === 'confermaEventi') return { ok: true, confermati: (d.ids || []).length };
      if (d.a === 'confermaPresenti') return { ok: true, confermati: 3 };
      if (d.a === 'destinatari') { serve(d.token, 2); const dir = /^direzione/i.test(d.ente);
        const c = JSON.parse(localStorage.getItem('puma_beta_demo_dest_' + d.ente) || 'null') || (dir ? { uffici: [], ror: true, funzionario: true } : { uffici: [{ nome: 'Sala Operativa', email: 'so.forlicesena@vigilfuoco.it' }], rop: true, funzionario: true, altriEnti: [], testoAltriEnti: '' });
        return { ok: true, ente: d.ente, direzione: dir, config: c, ruoli: [{ settore: 'SAF (Speleo Alpino Fluviale)', rop: ['Rossi Mario'], ror: ['Bianchi Luca'], funzionario: ['Verdi Anna'] }] }; }
      if (d.a === 'salvaDestinatari') { serve(d.token, 2); if ((d.config.uffici || []).concat(d.config.altriEnti || []).some(u => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email))) throw new Error('E-mail non valida');
        localStorage.setItem('puma_beta_demo_dest_' + d.ente, JSON.stringify(d.config)); return { ok: true, config: d.config }; }
      if (d.a === 'mieiRuoli') { serve(d.token, 0); return { ok: true, istruttore: [{ ruolo: 'Istruttore', corso: 'SAF (Speleo Alpino Fluviale) BASICO' }], tipologie: { 'SAF (Speleo Alpino Fluviale)': ['SAF (Speleo Alpino Fluviale) BASICO', 'SAF (Speleo Alpino Fluviale) AVANZATO'], 'SSA (Soccorso Subacqueo e Acquatico)': ['SFA (Soccorritore Fluviale Alluvionale)'] }, ruoli: [{ ruolo: 'Funzionario di Settore', settore: 'SAF (Speleo Alpino Fluviale)' }], settori: ['SAF (Speleo Alpino Fluviale)', 'SSA (Soccorso Subacqueo e Acquatico)', 'TPSS (Tecniche di Primo Soccorso Sanitario)'] }; }
      if (d.a === 'organigramma') { serve(d.token, 2); const r = [{ ruolo: 'Funzionario di Settore', settore: 'SAF (Speleo Alpino Fluviale)', nomi: ['Verdi Paolo'] }, { ruolo: 'Responsabile Operativo Provinciale', settore: 'SAF (Speleo Alpino Fluviale)', nomi: ['Pelizza Andrea'] }, { ruolo: 'Staff', settore: 'TPSS (Tecniche di Primo Soccorso Sanitario)', nomi: ['Rossi Luca', 'Bianchi Marco'] }];
        if (/^direzione/i.test(d.comando)) return { ok: true, ente: d.comando, direzione: true, referenti: ['Camporesi Enrico'], ruoli: [{ ruolo: 'Responsabile Operativo Regionale', settore: 'SAF (Speleo Alpino Fluviale)', nomi: ['Camporesi Enrico'] }], comandi: ['Comando Forlì-Cesena', 'Comando Ravenna', 'Comando Rimini'].map(c => ({ comando: c, referenti: c.includes('Forl') ? ['Pelizza Andrea'] : [], ruoli: c.includes('Forl') ? r : [] })) };
        return { ok: true, ente: d.comando, direzione: false, referenti: ['Pelizza Andrea'], ruoli: r }; }
      if (d.a === 'ruoli') { serve(d.token, 2); const ST = ['SAF (Speleo Alpino Fluviale)', 'SSA (Soccorso Subacqueo e Acquatico)', 'TPSS (Tecniche di Primo Soccorso Sanitario)'], R = ['Funzionario di Settore', 'Responsabile Operativo Provinciale', 'Responsabile Operativo Regionale', 'Staff'];
        const x = JSON.parse(localStorage.getItem('puma_beta_demo_ruoli2') || '{}'), dir = /^direzione/i.test(d.comando);
        return { ok: true, corsi: [['SAF (Speleo Alpino Fluviale)', 'SAF (Speleo Alpino Fluviale) BASICO'], ['SAF (Speleo Alpino Fluviale)', 'SAF (Speleo Alpino Fluviale) AVANZATO'], ['SSA (Soccorso Subacqueo e Acquatico)', 'SFA (Soccorritore Fluviale Alluvionale)'], ['TPSS (Tecniche di Primo Soccorso Sanitario)', 'TPSS (Tecniche di Primo Soccorso Sanitario)']].map(x => ({ settore: x[0], corso: x[1] })), istruttori: JSON.parse(localStorage.getItem('puma_beta_demo_istr') || '[]').filter(x => x.ente === d.comando), comando: d.comando, direzione: dir, qual: { 'Verdi Paolo - VRDPLA70A01D704X': 'CSE' }, ruoli: ST.flatMap(st => R.map(r => ({ ruolo: r, settore: st, nomi: x[d.comando + '|' + st + '|' + r] || (st.startsWith('SAF') && r === 'Funzionario di Settore' ? ['Verdi Paolo - VRDPLA70A01D704X'] : []), max: r === 'Staff' ? 3 : 1, modificabile: r === 'Responsabile Operativo Regionale' ? dir : true }))).flatMap(o => o.settore.startsWith('SAF') && o.ruolo === 'Staff' ? [o, ...R.slice(0, 3).map(r => ({ ruolo: r, settore: 'NEGH (Neve Ghiaccio)', nomi: x[d.comando + '|NEGH (Neve Ghiaccio)|' + r] || [], max: 1, facoltativo: true, modificabile: r === 'Responsabile Operativo Regionale' ? dir : true }))] : [o]) }; }
      if (d.a === 'nominaIstruttore') { serve(d.token, 2); let l = JSON.parse(localStorage.getItem('puma_beta_demo_istr') || '[]');
        d.ruoli.forEach(ru => { l = l.filter(x => !(x.ente === d.comando && x.corso === d.corso && x.ruolo === ru && x.nome.split(' - ')[0] === d.nome)); if (d.azione !== 'rimuovi') l.push({ ente: d.comando, corso: d.corso, ruolo: ru, nome: d.nome + ' - XX', comando: d.comando }); });
        localStorage.setItem('puma_beta_demo_istr', JSON.stringify(l)); return { ok: true, istruttori: l.filter(x => x.ente === d.comando), qual: {} }; }
      if (d.a === 'nominaRuolo') { serve(d.token, 2); const x = JSON.parse(localStorage.getItem('puma_beta_demo_ruoli2') || '{}'), k = d.comando + '|' + d.settore + '|' + d.ruolo, l = x[k] || [];
        x[k] = d.azione === 'rimuovi' ? l.filter(n => n.split(' - ')[0] !== d.nome) : (d.ruolo === 'Staff' ? [...l, d.nome + ' - XX'].slice(-3) : [d.nome + ' - XX']);
        localStorage.setItem('puma_beta_demo_ruoli2', JSON.stringify(x)); return { ok: true }; }
      if (d.a === 'presaVisione') { const l = JSON.parse(localStorage.getItem('puma_beta_demo_visioni') || '[]'); l.push(d); localStorage.setItem('puma_beta_demo_visioni', JSON.stringify(l)); return { ok: true, registrata: true }; }
      if (d.a === 'mieiDati') {
        await pausa(150); const x = sess(d.token), pc = !!(d.perConto && x && x.nome !== d.nome), tutto = !!(x && x.nome === d.nome && x.comando === d.comando) || pc;
        const nv = /Sarti|Ceccagnoli/.test(d.nome), p = d.nome.split(' ');
        return { ok: true, trovato: true, completo: tutto, nonvvf: nv, cognome: p[0], nome: p.slice(1).join(' '), nominativo: d.nome,
          cf: tutto ? 'PLZNDR80A01A001X' : 'PLZ***********1X', email: tutto ? p[1].toLowerCase() + '.' + p[0].toLowerCase() + '@vigilfuoco.it' : p[1][0].toLowerCase() + '******@vigilfuoco.it',
          cellulare: tutto ? '3331234567' : '*******567', comando: d.comando, qualifica: nv ? '' : 'VE', ente: nv ? 'Volontariato Croce Rossa Italiana' : 'Corpo Nazionale dei Vigili del Fuoco',
          corsi: ['SAF (Speleo Alpino Fluviale) BASICO', 'TPSS (Tecniche di Primo Soccorso Sanitario)', 'NBCR 0 (Nucleare Biologico Chimico Radiologico)', 'USAR M (Urban Search And Rescue)', 'Cinofilo - K9'], categoria: nv ? '' : 'BAS', aggiornato: '02/11/2026 13.44.51',
          extra: tutto && !pc ? JSON.parse(localStorage.getItem('puma_beta_demo_extra') || '{}') : null, perConto: pc };
      }
      if (d.a === 'leggiExtra') { serve(d.token, 0); return { ok: true, extra: JSON.parse(localStorage.getItem('puma_beta_demo_extra') || '{}'), corsi: ['SAF (Speleo Alpino Fluviale) BASICO', 'USAR M (Urban Search And Rescue)', 'Cinofilo - K9'] }; }
      if (d.a === 'salvaExtra') { serve(d.token, 0); localStorage.setItem('puma_beta_demo_extra', JSON.stringify(d.extra)); return { ok: true, extra: d.extra };
      }
      await pausa(300);
      if (['salvaBozza', 'eliminaBozza', 'cambiaFunzione'].includes(d.a) || (d.a === 'invia' && (d.m === 'piano' || d.perAltri))) serve(d.token, 0);
      const el = leggi();
      if (d.a === 'salvaBozza') {
        let b = d.id && el.find(b => b.id === d.id);
        const mt = d.meta || {}, SIG = { 'SAF (Speleo Alpino Fluviale) BASICO': 'BAS', 'SAF (Speleo Alpino Fluviale) AVANZATO': 'AVA', 'SFA (Soccorso Fluviale Alluvionale)': 'SFA', 'TPSS': 'TPSS', 'LIFM': 'LIFM', 'Cinofili': 'CIN', 'Corso di Formazione': 'COR' };
        const PRV = { 'Comando Forlì-Cesena': 'EMIFC', 'Comando Ravenna': 'EMIRA', 'Comando Rimini': 'EMIRN', 'Direzione Emilia-Romagna': 'EMIDR' };
        const codice = (mt.test ? 'TEST_' : '') + String(mt.inizio || '').slice(0, 10).replace(/-/g, '') + '_' + (PRV[mt.comando] || 'XXX') + '_' + String(mt.squadra || '').slice(0, 3) + '_' + (SIG[mt.tipologia] || '');
        if (b && b.id !== codice && !el.some(x => x.id === codice)) b.id = codice;
        if (!b) { b = { id: el.some(x => x.id === codice) ? codice + '_2' : codice, creata: new Date().toISOString(), modulo: d.m }; el.push(b); }
        Object.assign(b, d.meta || {}, { stato: 'PIANIFICATO', aggiornata: new Date().toISOString(), risposte: d.risposte, pagina: d.pagina });
        scrivi(el);
        const pm = !d.fine ? null : String(mt.inizio || '').slice(0, 10) === new Date().toISOString().slice(0, 10) ? { stato: 'inviato', a: ['p*****@esempio.it', 'b*****@esempio.it'] } : { stato: 'programmato', quando: mt.inizio };
        return { ok: true, id: b.id, promemoria: pm };
      }
      if (d.a === 'eliminaBozza') { scrivi(el.filter(b => b.id !== d.id)); return { ok: true }; }
      if (d.a === 'verificaIdentita') { if (!/1234567$/.test(String(d.cellulare).replace(/\D/g, ''))) throw new Error('I dati non coincidono con quelli registrati in P.U.M.A. (in esempio: cellulare che finisce con 1234567)'); return { ok: true, email: d.nuovaEmail.replace(/^(.)[^@]*/, '$1*****'), demo: '123456' }; }
      if (d.a === 'assistenza') { if (String(d.messaggio || '').trim().length < 5) throw new Error('Descrivi il problema'); const as = JSON.parse(localStorage.getItem('puma_beta_demo_ass') || '[]'); as.push({ riga: as.length + 2, data: new Date().toISOString(), nome: d.nome, comando: d.comando, messaggio: d.messaggio, contatto: d.contatto }); localStorage.setItem('puma_beta_demo_ass', JSON.stringify(as)); return { ok: true, avvisati: 2 }; }
      if (d.a === 'chiudiAssistenza') { serve(d.token, 2); localStorage.setItem('puma_beta_demo_ass', JSON.stringify(JSON.parse(localStorage.getItem('puma_beta_demo_ass') || '[]').filter(x => x.riga !== d.riga))); return { ok: true }; }
      if (d.a === 'accediVVF') {
        if (d.password !== 'vvf12345') throw new Error('Credenziali errate (in esempio la password è vvf12345)');
        const [n, c] = d.utente.split('.'), cap = x => x ? x[0].toUpperCase() + x.slice(1) : '';
        return Object.assign(ok(cap(c) + ' ' + cap(n), 'Comando Forlì-Cesena'), { nome: cap(c) + ' ' + cap(n), comando: 'Comando Forlì-Cesena', qual: 'VE', email: d.utente + '@vigilfuoco.it' });
      }
      if (d.a === 'codice') return { ok: true, email: d.nome[0].toLowerCase() + '*****@vigilfuoco.it', demo: '123456' };
      if (d.a === 'impostaPassword') {
        let n = d.nome, c = d.comando;
        if (d.invito) { const m = /^inv\|(.+)\|(.+)$/.exec(d.invito); if (!m) throw new Error('link non valido'); n = m[1]; c = m[2]; }
        else if (d.codice !== '123456') throw new Error('Codice errato (in esempio è 123456)');
        if (String(d.password).length < 8) throw new Error('La password deve avere almeno 8 caratteri');
        const x = U(); x[kk(n, c)] = Object.assign(x[kk(n, c)] || {}, { pw: d.password }); salvaU(x); return ok(n, c);
      }
      if (d.a === 'accedi') { const u = U()[kk(d.nome, d.comando)] || {}; if (!u.pw) throw new Error('Password non ancora impostata'); if (u.pw !== d.password) throw new Error('Password errata'); return ok(d.nome, d.comando); }
      if (d.a === 'richiediLivello') { const x = U(); x[kk(d.nome, d.comando)] = Object.assign(x[kk(d.nome, d.comando)] || {}, { richiesta: d.livello, motivo: d.motivo, nome: d.nome, comando: d.comando }); salvaU(x); return { ok: true }; }
      if (d.a === 'utenti') { const a = serve(d.token, 2); const x = U();
        SUPER.forEach(n => { if (!Object.values(x).some(u => u.nome === n)) x[kk(n, 'Comando Forlì-Cesena')] = Object.assign({ nome: n, comando: 'Comando Forlì-Cesena' }, x[kk(n, 'Comando Forlì-Cesena')]); });
        return { ok: true, assistenza: JSON.parse(localStorage.getItem('puma_beta_demo_ass') || '[]'), utenti: Object.entries(x).map(([k, u]) => { const [n, c] = k.split('|'); return { nome: n, comando: c, livello: liv(n, c), richiesta: u.richiesta ?? null, motivo: u.motivo || '', haPassword: !!u.pw, qual: 'VF', cf: n.replace(/[^A-Za-z]/g, '').slice(0, 6).toUpperCase() + '80A01D704X' }; })
          .filter(u => a.livello >= 5 || u.comando === a.comando) }; }
      if (d.a === 'decidi') { const a = serve(d.token, 2); const x = U(), k = kk(d.nome, d.comando); x[k] = Object.assign(x[k] || {}, { nome: d.nome, comando: d.comando });
        { if (!d.rifiuta && (d.livello === 1 || d.livello === 3)) throw new Error('I ruoli si nominano da Gestione ruoli'); const alto = Math.max(liv(d.nome, d.comando), Number(x[k].richiesta) || 0, Number(d.livello) || 0), max = a.livello >= 4 ? a.livello - 1 : 1; if (alto > max) throw new Error('🔒 Serve un livello superiore a ' + alto); }
        if (!d.rifiuta) x[k].livello = d.livello; delete x[k].richiesta; salvaU(x); return { ok: true, livello: x[k].livello || 0, invito: !d.rifiuta && d.livello > 0 && !x[k].pw ? d.nome[0].toLowerCase() + '*****@vigilfuoco.it' : '' }; }
      if (d.a === 'invita') { serve(d.token, 2); return { ok: true, email: d.nome[0].toLowerCase() + '*****@vigilfuoco.it', demo: location.pathname + '?demo=1&invito=' + encodeURIComponent('inv|' + d.nome + '|' + d.comando) }; }
      if (d.a === 'passwordTemporanea') { serve(d.token, 2); const x = U(), k = kk(d.nome, d.comando), pw = 'temp' + Math.random().toString(36).slice(2, 8); x[k] = Object.assign(x[k] || {}, { pw, nome: d.nome, comando: d.comando }); salvaU(x); return { ok: true, password: pw }; }
      if (d.a === 'salvaProfilo') { const pr = JSON.parse(localStorage.getItem('puma_beta_demo_prof') || '{}'); pr[d.nome + '|' + d.comando] = { turno: d.turno, salto: d.salto }; localStorage.setItem('puma_beta_demo_prof', JSON.stringify(pr)); return { ok: true }; }
      if (d.a === 'avvisiIC') { serve(d.token, 0); const fatti = JSON.parse(localStorage.getItem('puma_beta_demo_tard') || '[]');
        return { ok: true, tardive: [{ id: 'EV-DEMO-TARD1', nomi: ['Gialli Sara'], quando: new Date(Date.now() - 36e5).toISOString(), piano: { codice: 'PDS-512', comando: 'Comando Ravenna', squadra: 'ALFA', giorno: new Date().toISOString().slice(0, 10), tipologia: 'SFA (Soccorso Fluviale Alluvionale)' } }].filter(t => !fatti.includes(t.id)) }; }
      if (d.a === 'decidiTardivo') { const f = JSON.parse(localStorage.getItem('puma_beta_demo_tard') || '[]'); f.push(d.id); localStorage.setItem('puma_beta_demo_tard', JSON.stringify(f)); return { ok: true }; }
      if (d.a === 'togliPartecipante') { serve(d.token, 0); if (!d.motivo) throw new Error('Scrivi il motivo');
        const t = JSON.parse(localStorage.getItem('puma_beta_demo_tolti') || '[]'); t.push(d.nome); localStorage.setItem('puma_beta_demo_tolti', JSON.stringify(t)); return { ok: true }; }
      if (d.a === 'cambiaFunzione') {
        const ag = JSON.parse(localStorage.getItem('puma_beta_demo_reg') || '[]'), x = ag.find(y => y.nome === d.nome);
        if (x) x.funzione = d.funzione; else ag.push({ nome: d.nome, cf: '', qual: '', comando: 'Comando Forlì-Cesena', funzione: d.funzione });
        localStorage.setItem('puma_beta_demo_reg', JSON.stringify(ag)); return { ok: true };
      }
      if (d.a === 'confermaPresenza') { serve(d.token, 0); return { ok: true, confermato: true }; }
      if (d.a === 'invia') {
        const b = d.bozzaId && el.find(b => b.id === d.bozzaId);
        if (b) { b.stato = 'CONCLUSO'; b.risposte = d.risposte; scrivi(el); }
        window.__ultimoInvio = d;
        if (d.m === 'registrazione') {   // in esempio: il registrato compare tra i nominativi del piano
          const sch = SCHEMI.registrazione.pagine[0].items, val = re => { const it = sch.find(i => re.test(i.titolo)); return it ? d.risposte[it.id] : ''; };
          const nome = String([].concat(val(/personale partecipante/i))[0] || '').split(' - ')[0];
          const gia = JSON.parse(localStorage.getItem('puma_beta_demo_reg') || '[]');
          if (d.piano && gia.some(x => x.nome === nome)) throw new Error(d.perAltri ? 'GIÀ REGISTRATO: ' + nome + ' è già registrato a questo addestramento' : 'GIÀ REGISTRATO: Sei già registrato a questo addestramento (forse ti ha aggiunto chi l\'ha pianificato). Non serve registrarti di nuovo.');
          const ag = gia.filter(x => x.nome !== nome);
          ag.push({ nome, cf: '', qual: '', comando: val(/appartenenza/i), funzione: val(/incident command/i) || '' });
          localStorage.setItem('puma_beta_demo_reg', JSON.stringify(ag));
        }
        let idEvento = '';
        if (d.m === 'registrazione') { idEvento = 'EV-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
          const l = JSON.parse(localStorage.getItem('puma_beta_demo_ev') || '[]'); l.unshift({ id: idEvento, tipo: d.piano ? 'collettivo' : 'individuale', stato: 'DA CONFERMARE', nominativi: ['Pelizza Andrea'], organizzatore: d.piano ? d.piano.comando : '', squadra: d.piano ? d.piano.squadra : '', giorno: new Date().toISOString().slice(0, 10), tipologia: d.piano ? d.piano.tipologia : '', inserito: new Date().toISOString(), risposte: d.risposte });
          localStorage.setItem('puma_beta_demo_ev', JSON.stringify(l)); }
        const invio = d.m === 'piano' ? { pdf: !!(d.pdf && d.pdf.dati), test: true, inviataA: ['test@esempio.it'], destinatari: [{ chi: 'Responsabile Addestramento - IC: Pelizza Andrea', email: 'andrea.pelizza@vigilfuoco.it', a: true }, { chi: 'Sala Operativa', email: 'so.forlicesena@vigilfuoco.it' }] } : null;
        return { ok: true, inviata: new Date().toISOString(), foglio: '(esempio: nessun dato inviato)', test: d.m === 'piano', invio, idEvento, pdfKb: d.pdf && d.pdf.dati ? Math.round(d.pdf.dati.length / 1365) : 0 };
      }
      throw new Error('azione sconosciuta');
    }
  };
})();
