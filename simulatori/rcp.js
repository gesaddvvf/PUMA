/* P.U.M.A. – Simulatore virtuale TPSS: RCP / BLS-D in tre schemi (adulto, bambino, lattante).
 * Lo schema si sceglie dall'indirizzo (calcoli-saf.html?m=rcp-adulto | rcp-bambino | rcp-lattante) e si può cambiare in pagina.
 * Sequenza, parametri e metronomo con fasi (ventilazioni iniziali, compressioni, ventilazioni), conteggio dei cicli e avviso ogni 2 minuti.
 * Procedura guidata passo passo e parametri secondo il Manuale Esecutore TPSS VVF (ed. 2012, rev. 1.1), con a parte
 * le differenze introdotte dalle linee guida ERC 2025. Per l'addestramento: non sostituisce il corso né l'istruttore.
 */
(function () {
  const SCHEMI = {
    adulto: {
      nome: "Adulto", sotto: "BLS-D adulto · due soccorritori (operatore RCP e operatore DAE)",
      rapporto: 30, iniziali: 0, soloComp: false,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "≥ 5", "cm"], ["Rapporto", "30 : 2", "5 cicli ≈ 2 minuti"],
        ["Mani", "Due mani", "centro del torace, metà inferiore dello sterno"], ["Ventilazioni", "≤ 1 s", "quanto basta a sollevare il torace"], ["Solo respiro assente", "10", "insufflazioni/min, 1 ogni 6 s"]],
      erc: ["Profondità 5–6 cm, senza superare i 6 cm.", "Chi non è sanitario non cerca il polso: se la vittima non risponde e non respira normalmente si inizia subito la RCP.", "Chi non sa o non può ventilare fa solo compressioni continue."]
    },
    bambino: {
      nome: "Bambino", sotto: "PBLS-D · da 1 anno alla pubertà",
      rapporto: 15, iniziali: 5, soloComp: false,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "⅓", "del diametro del torace"], ["Rapporto", "15 : 2", "dopo 5 ventilazioni di soccorso"],
        ["Mani", "Una mano", "metà inferiore dello sterno"], ["Ventilazioni", "1–1,5 s", "lente e progressive"], ["Solo respiro assente", "20", "ventilazioni/min, 1 ogni 3 s"]],
      erc: ["Compressioni con una o due mani, profonde almeno un terzo del torace (circa 5 cm).", "Chi non è addestrato alla RCP pediatrica può usare 30 : 2.", "DAE con piastre o modalità pediatriche se disponibili, altrimenti quelle per adulti."]
    },
    lattante: {
      nome: "Lattante", sotto: "PBLS · sotto 1 anno",
      rapporto: 15, iniziali: 5, soloComp: false,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "⅓", "del diametro del torace"], ["Rapporto", "15 : 2", "dopo 5 ventilazioni di soccorso"],
        ["Mani", "Due dita", "perpendicolari, sotto l'incrocio delle arcate costali"], ["Ventilazioni", "1–1,5 s", "bocca su bocca e naso"], ["Solo respiro assente", "20", "ventilazioni/min, 1 ogni 3 s"]],
      erc: ["Compressioni con la tecnica dei due pollici e le mani che circondano il torace: la tecnica a due dita non è più raccomandata.", "Profondità almeno un terzo del torace (circa 4 cm).", "Il DAE si può usare anche sotto 1 anno, con piastre pediatriche, di solito una davanti e una sulla schiena. Il manuale VVF 2012 lo prevede solo da 1 anno."]
    }
  };
  const ORDINE = ["adulto", "bambino", "lattante"];
  const daUrl = (new URLSearchParams(location.search).get("m") || "").replace(/^rcp-/, "");
  let schema = SCHEMI[daUrl] ? daUrl : "adulto";

  // ---- metronomo a fasi ----
  const S = { on: false, freq: 110, solo: false, suono: true, audio: null, timer: 0, prossimo: 0,
    fase: "", n: 0, tot: 0, cicli: 0, t0: 0, ultimi2: 0, el: null };
  const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  function suona(freq, dur, vol) {
    if (!S.suono || !S.audio) return;
    const a = S.audio, o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const VENT_MS = 1500;   // una ventilazione: ~1 s di insufflazione più il tempo di far uscire l'aria
  function mostra() {
    const q = id => S.el && S.el.querySelector("#" + id);
    const sc = SCHEMI[schema];
    const cer = q("rcp-cerchio"), fase = q("rcp-fase");
    if (!cer) return;
    cer.className = "rcp-cerchio" + (S.fase === "comp" ? " comp" : S.fase ? " vent" : "");
    if (!S.on) { cer.textContent = "♥"; fase.textContent = "Pronto"; }
    else if (S.fase === "comp") { cer.textContent = S.solo ? ((S.tot % 30) || 30) : S.n; fase.textContent = S.solo ? "COMPRIMI · solo compressioni" : `COMPRIMI · ${S.n} / ${sc.rapporto}`; }
    else if (S.fase === "ini") { cer.textContent = "💨"; fase.textContent = `VENTILAZIONI INIZIALI · ${S.n} / ${sc.iniziali}`; }
    else { cer.textContent = "💨"; fase.textContent = `VENTILA · ${S.n} / 2`; }
    q("rcp-tot").textContent = S.tot;
    q("rcp-cicli").textContent = S.solo ? "—" : S.cicli;
    q("rcp-tempo").textContent = fmt(S.on ? Date.now() - S.t0 : 0);
    q("rcp-vai").textContent = S.on ? "■ Ferma" : "▶ Avvia simulazione";
    q("rcp-vai").classList.toggle("on", S.on);
    // evidenzia nello schema il passo in corso
    S.el.querySelectorAll(".rcp-passo").forEach(li => li.classList.toggle("ora", S.on && li.dataset.f === (S.fase === "comp" ? "comp" : S.fase === "ini" ? "ini" : "vent")));
  }
  function batti(c) { const cer = S.el.querySelector("#rcp-cerchio"); if (!cer) return; cer.classList.remove("batte"); void cer.offsetWidth; cer.classList.add("batte"); }
  function avviso2min() {
    const m = Math.floor((Date.now() - S.t0) / 120000);
    if (m > S.ultimi2) {
      S.ultimi2 = m;
      const a = S.el.querySelector("#rcp-avviso");
      if (a) a.textContent = `⏱ ${m * 2} minuti: cambio di chi comprime; se c'è il DAE, segui la sua analisi.`;
      suona(520, 0.5, 0.35);
      return true;
    }
    return false;
  }
  function passo() {
    if (!S.on) return;
    const sc = SCHEMI[schema];
    let attesa;
    if (S.fase === "comp") {
      S.n++; S.tot++;
      if (!avviso2min()) suona(1100, 0.05, 0.25);
      batti();
      attesa = 60000 / S.freq;
      if (!S.solo && S.n >= sc.rapporto) { mostra(); S.fase = "vent"; S.n = 0; S.prossimo += attesa; return programma(); }
    } else {
      S.n++;
      suona(330, 0.9, 0.22);
      batti();
      attesa = VENT_MS;
      const fine = S.fase === "ini" ? sc.iniziali : 2;
      if (S.n >= fine) { mostra(); if (S.fase === "vent") S.cicli++; S.fase = "comp"; S.n = 0; S.prossimo += attesa; return programma(); }
    }
    mostra();
    S.prossimo += attesa;
    programma();
  }
  // passo fisso dall'avvio: il ritmo non deriva se il browser ritarda un colpo
  function programma() { S.timer = setTimeout(passo, Math.max(0, S.prossimo - performance.now())); }
  function avvia(guidata) {
    if (S.on) { ferma(); mostra(); aggiornaGuida(); return; }
    audio(); G.avvisato = false;
    const sc = SCHEMI[schema];
    Object.assign(S, { on: true, n: 0, tot: 0, cicli: 0, t0: Date.now(), ultimi2: 0, fase: (!S.solo && sc.iniziali && guidata !== true) ? "ini" : "comp" });
    const a = S.el.querySelector("#rcp-avviso"); if (a) a.textContent = "";
    S.prossimo = performance.now();
    mostra();
    passo();
    if (guidata !== true) aggiornaGuida();
    tick();
  }
  function ferma() { S.on = false; S.fase = ""; clearTimeout(S.timer); G.rcpFine = 0; }

  // ---- procedura guidata passo passo: Manuale Esecutore TPSS VVF (ed. 2012, rev. 1.1) ----
  // Ogni nodo: fase (S, A, B, C, D), tipo (val = valutazione, az = azione, fine), testi, eventuale timer in secondi,
  // eventuale RCP con metronomo (rapporto, durata), scelte [etichetta, nodo seguente, stile].
  const MANUALE = "Manuale Esecutore TPSS VVF · ed. 2012 rev. 1.1";
  function proceduraAdulto() {
    return {
      inizio: "sicurezza",
      sicurezza: { fase: "S", tipo: "val", tit: "Sicurezza dello scenario", testo: ["Prima di intervenire valuta i pericoli in atto o in evoluzione per te, per la squadra e per la vittima.", "Indossa i DPI (guanti; maschera o pallone per ventilare)."], scelte: [["Scena sicura", "coscienza", "ok"], ["Ci sono pericoli", "sposta", "no"]] },
      sposta: { fase: "S", tipo: "az", tit: "Metti in sicurezza", testo: ["Elimina il pericolo o porta la vittima in un luogo sicuro, con le dovute attenzioni. In caso di trauma mantieni l'asse testa-collo-tronco.", "Vittima bagnata o vicino all'acqua: spostala su una superficie asciutta e asciuga il torace."], scelte: [["Fatto", "coscienza"]] },
      coscienza: { fase: "A", tipo: "val", tit: "Stato di coscienza · chiama e scuoti", testo: ["Mettiti accanto alla vittima.", "Chiamala ad alta voce avvicinandoti ai due lati della testa. Scuotila leggermente per le spalle, come per svegliare chi dorme profondamente, senza sollevarle la testa da terra."], voce: "Signore, mi sente?", scelte: [["Risponde", "cosciente", "ok"], ["Non risponde", "allarme", "no"]] },
      cosciente: { fase: "A", tipo: "fine", tit: "Vittima cosciente", testo: ["La procedura BLSD non serve.", "Tienila sotto controllo, rassicurala, capisci cosa è successo e informa la CO 118 se serve.", "Se perde coscienza riparti dalla fase A."], scelte: [["Perde coscienza", "coscienza", "no"]] },
      allarme: { fase: "A", tipo: "az", tit: "Primo allarme: 118 e DAE", testo: ["L'operatore DAE, o chiunque presente in grado di collaborare, avvisa la CO 118 che c'è una vittima non cosciente e porta il DAE.", "Se sei solo: chiama aiuto ad alta voce, senza lasciare la vittima."], scelte: [["Fatto", "posizione"]] },
      posizione: { fase: "A", tipo: "az", tit: "Posiziona la vittima", testo: ["Supina, su un piano rigido, con capo, tronco e arti allineati.", "Scopri il torace."], scelte: [["Fatto", "cavo"]] },
      cavo: { fase: "A", tipo: "az", tit: "Ispeziona il cavo orale", testo: ["Cerca corpi estranei visibili: cibo, vomito, terra, liquidi.", "Toglili con pinze o aspiratore. Con le dita solo se non hai questi presidi, e solo se sei sicuro di riuscire a toglierli.", "Togli le protesi dentarie mobili."], scelte: [["Fatto", "vie"]] },
      vie: { fase: "A", tipo: "az", tit: "Apri le vie aeree", testo: ["Iperestendi il capo: una mano sulla fronte spinge la testa all'indietro.", "Solleva il mento con indice e medio dell'altra mano.", "Se disponibile, posiziona la cannula orofaringea (solo se è incosciente e senza riflessi faringei). Non sostituisce l'iperestensione."], scelte: [["Fatto", "bc"]] },
      bc: { fase: "B-C", tipo: "val", timer: 10, tit: "Respiro e circolo · GAS e polso, 10 secondi", testo: ["Mantieni l'iperestensione e avvicina il viso a quello della vittima, guardando il torace.", "Guardo se il torace si espande, Ascolto i rumori respiratori, Sento l'aria sulla guancia (GAS).", "Nello stesso tempo cerca il polso carotideo con due dita e osserva i segni di circolo MO.TO.RE: MOvimento, TOsse, REspiro.", "Il gasping non è respiro: si ventila."], scelte: [["Respira, polso presente", "respira", "ok"], ["Non respira, polso presente", "ventila"], ["Polso assente", "@acc", "no"]] },
      respira: { fase: "B", tipo: "az", tit: "Respiro presente", testo: ["Non ventilare.", "Mantieni la pervietà delle vie aeree e controlla il respiro fino all'arrivo dell'équipe.", "Posizione laterale di sicurezza solo se non c'è trauma e se devi allontanarti.", "Rivaluta il respiro di continuo."], scelte: [["Smette di respirare", "bc", "no"], ["Arriva l'équipe 118", "equipe"]] },
      ventila: { fase: "B", tipo: "az", vent: { periodo: 6, dentro: 2 }, tit: "Sostieni il respiro · 10 al minuto", testo: ["Una insufflazione ogni 6 secondi. Conta da 1001 a 1006: a 1001 e 1002 insuffli (circa 2 secondi); da 1003 a 1006 (4 secondi) il torace si svuota e il pallone ha il tempo di rigonfiarsi.", "Insufflazione lenta, quanto basta a sollevare il torace.", "Meglio con pallone-maschera, reservoir e ossigeno. Riposiziona la testa dopo ogni ventilazione.", "Ricontrolla polso e respiro ogni minuto."], scelte: [["Polso assente", "@acc", "no"], ["Riprende a respirare", "ritrosoA", "ok"]] },
      acc: { fase: "C", tipo: "az", rcp: { rapporto: 30 }, tit: "Arresto cardiocircolatorio · RCP 30:2", testo: ["Operatore DAE: secondo allarme alla CO 118, conferma che è un arresto cardiocircolatorio e che si sta per usare il DAE.", "Operatore RCP: inizia subito le compressioni. Parte prossimale del palmo al centro del torace, sulla metà inferiore dello sterno, l'altra mano sopra, dita intrecciate. Braccia tese e perpendicolari, fulcro sull'anca.", "Abbassa lo sterno di almeno 5 cm, 100–120 al minuto, rilascio completo, compressione e rilascio di uguale durata. Conta ad alta voce: «1, 2, 3… 15… 30».", "Poi 2 ventilazioni. Un ciclo è 30 compressioni e 2 ventilazioni; 5 cicli sono circa 2 minuti."], scelte: [["Arriva il DAE", "accendi"], ["Segni di vita (MO.TO.RE)", "ritroso", "ok"], ["Arriva l'équipe 118", "equipe"]] },
      accendi: { fase: "D", tipo: "az", continua: true, tit: "DAE · accensione", testo: ["L'operatore DAE torna alla vittima e, senza aspettare la fine del ciclo, accende il DAE (tasto o apertura del coperchio).", "L'operatore RCP continua le compressioni.", "Da qui segui fedelmente la voce del DAE."], scelte: [["Fatto", "piastre"]] },
      piastre: { fase: "D", tipo: "az", continua: true, tit: "DAE · piastre", testo: ["Asciuga il torace, rasalo se serve, togli i cerotti.", "Prima piastra sotto la clavicola destra; seconda sulla linea ascellare media sinistra, all'altezza del capezzolo, in senso testa-piedi.", "Se non si può: antero-posteriore (davanti e dietro l'emitorace sinistro) o biascellare.", "I cavi non devono intralciare le compressioni."], scelte: [["Piastre collegate", "analisi"]] },
      analisi: { fase: "D", tipo: "val", tit: "Analisi del ritmo", testo: ["Avvia l'analisi: automatica o con il tasto, secondo il modello.", "Nessuno tocca la vittima. Su un veicolo: fermalo e spegnilo."], voce: "Io via, voi via, tutti via!", scelte: [["Scarica consigliata", "scarica", "no"], ["Scarica non consigliata", "rcp2"]] },
      scarica: { fase: "D", tipo: "az", tit: "Scarica", testo: ["«Scarica consigliata, carica in corso»: controlla che nessuno tocchi la vittima e che non sia a contatto con oggetti metallici.", "Premi il pulsante di scarica senza esitare: una scarica."], voce: "Io via, voi via, tutti via!", scelte: [["Scarica erogata", "rcp2"]] },
      rcp2: { fase: "C", tipo: "az", rcp: { rapporto: 30, durata: 120 }, tit: "RCP per 2 minuti", testo: ["Riprendi subito la RCP dalle compressioni: 30:2 per 2 minuti (5 cicli), mentre il DAE è in pausa.", "Il cambio fra operatori si fa quando il DAE va in pausa.", "Non spegnere il DAE e non staccare le piastre."], scelte: [["2 minuti: nuova analisi", "analisi"], ["Segni di vita (MO.TO.RE)", "ritroso", "ok"], ["Arriva l'équipe 118", "equipe"]] },
      ritroso: { fase: "C", tipo: "val", timer: 10, tit: "Segni di vita: si procede a ritroso · polso", testo: ["Ripresa di una funzione vitale: si torna indietro nelle valutazioni, dalla C.", "Polso carotideo e segni di circolo MO.TO.RE per 10 secondi.", "Non spegnere il DAE e non staccare le piastre: il cuore può rifibrillare."], scelte: [["Polso assente", "@acc", "no"], ["Polso presente, non respira", "ventila"], ["Polso presente, respira", "ritrosoA", "ok"]] },
      ritrosoA: { fase: "A", tipo: "val", tit: "Respira: rivaluta la coscienza", testo: ["Chiama e scuoti, come all'inizio."], voce: "Signore, mi sente?", scelte: [["Cosciente", "cosciente2", "ok"], ["Incosciente", "respira"]] },
      cosciente2: { fase: "A", tipo: "fine", tit: "Ripresa della coscienza", testo: ["Rassicura la vittima e tienila sdraiata.", "DAE acceso e piastre attaccate. Ossigeno, controllo continuo di respiro e polso.", "Il trasporto lo decide la CO 118."], scelte: [["Perde coscienza", "coscienza", "no"], ["Arriva l'équipe 118", "equipe"]] },
      equipe: { fase: "", tipo: "fine", tit: "Arrivo dell'équipe 118", testo: ["L'équipe avanzata prende il controllo e la responsabilità del trattamento.", "L'operatore DAE fa un resoconto sintetico: cosa è successo, manovre fatte, scariche erogate."], scelte: [] }
    };
  }
  function proceduraPediatrica(L) {
    const chi = L ? "il lattante" : "il bambino";
    return {
      inizio: "sicurezza",
      sicurezza: { fase: "S", tipo: "val", tit: "Rischio ambientale", testo: ["Prima di intervenire verifica che non ci siano pericoli in atto o in evoluzione per te e per " + chi + ".", "Se serve, sposta la vittima con le dovute attenzioni prima di qualunque manovra."], scelte: [["Scena sicura", "coscienza", "ok"], ["Ci sono pericoli", "sposta", "no"]] },
      sposta: { fase: "S", tipo: "az", tit: "Metti in sicurezza", testo: ["Elimina il pericolo o porta " + chi + " in un luogo sicuro. In caso di trauma mantieni l'asse testa-collo-tronco."], scelte: [["Fatto", "coscienza"]] },
      coscienza: { fase: "A", tipo: "val", tit: "Stato di coscienza", testo: ["Stimolo verbale: chiamalo ad alta voce.", "Stimolo doloroso: pizzica il bordo del muscolo trapezio, di lato alla base del collo, senza movimenti bruschi."], scelte: [["Risponde", "cosciente", "ok"], ["Non risponde", "aiuto", "no"]] },
      cosciente: { fase: "A", tipo: "fine", tit: "Risponde", testo: ["Il PBLS non serve, oppure non serve più.", "Tienilo sotto controllo, al caldo, e informa la CO 118." + (L ? "" : " Se il DAE è collegato non staccarlo."), "Se perde coscienza riparti dalla fase A."], scelte: [["Perde coscienza", "coscienza", "no"], ["Arriva l'équipe 118", "equipe"]] },
      aiuto: { fase: "A", tipo: "az", tit: "Chiedi aiuto", testo: ["Se non sei solo: manda subito il collega a chiamare il 118 (o l'emergenza interna)" + (L ? "." : " e a far portare il DAE."), "Se sei solo: urla chiedendo aiuto. Se nessuno risponde non lasciare la vittima: fai 1 minuto di RCP e poi chiama personalmente il 118.", "Se ha un problema al cuore noto: attiva subito il 118" + (L ? "." : " e fai portare il DAE.")], scelte: [["Fatto", "posizione"]] },
      posizione: { fase: "A", tipo: "az", tit: "Posiziona " + chi, testo: ["Su un piano rigido, spogliato, con capo, tronco e arti allineati.", "Sospetto trauma: spostalo mantenendo l'asse testa-collo-tronco."], scelte: [["Fatto", "cavo"]] },
      cavo: { fase: "A", tipo: "az", tit: "Controlla il cavo orale", testo: ["Cerca corpi estranei visibili: cibo, vomito, terra, liquidi.", "Toglili con le dita solo se sei sicuro di riuscirci, per non spingerli più in fondo.", "Se ci sono liquidi gira la testa di lato."], scelte: [["Fatto", "vie"]] },
      vie: { fase: "A", tipo: "az", tit: "Pervietà delle vie aeree", testo: L
        ? ["Testa in posizione neutra, NON iperestesa: la trachea del lattante è morbida e si schiaccerebbe.", "Una mano sulla fronte, un dito dell'altra solleva il mento."]
        : ["Leggera estensione della testa: una mano sulla fronte.", "Solleva il mento con due dita sulla mandibola, senza premere sulle parti molli del collo."], scelte: [["Fatto", "gas"]] },
      gas: { fase: "B", tipo: "val", timer: 10, tit: "Respiro · GAS, 10 secondi", testo: ["Mantenendo la pervietà: Guardo se torace e addome si sollevano (respira soprattutto con il diaframma: guarda la pancia), Ascolto i rumori respiratori, Sento l'aria sulla guancia.", "Il gasping non è respiro: si ventila."], scelte: [["Respira", "respira", "ok"], ["Non respira", "vent5", "no"]] },
      respira: { fase: "B", tipo: "az", tit: "Respiro presente", testo: ["Mantieni la pervietà delle vie aeree." + (L ? "" : " Se il DAE è collegato non staccarlo."), L ? "Senza trauma: posizione laterale di sicurezza, sostenuta con un cuscino dietro la schiena." : "Senza trauma: posizione laterale di sicurezza, poi ricontrolla l'estensione della testa.", "Continua a controllare il respiro fino all'arrivo dei soccorsi."], scelte: [["Smette di respirare", "gas", "no"], ["Arriva l'équipe 118", "equipe"]] },
      vent5: { fase: "B", tipo: "az", tit: "5 ventilazioni di soccorso", testo: ["5 ventilazioni lente e progressive, di 1–1,5 secondi ciascuna, con insufflazione ed espirazione di uguale durata.", L ? "Bocca su bocca e naso: il naso del lattante deve stare dentro la tua bocca." : "Bocca a bocca, o con la maschera.", "Guarda torace e addome alzarsi a ogni insufflazione e abbassarsi fra una e l'altra. Se non si alzano, riposiziona il capo e riprova, fino a 5.", "Insuffla piano: i soffi bruschi mandano aria nello stomaco."], scelte: [["Almeno 2 efficaci", "polso", "ok"], ["Meno di 2 efficaci", "ostruzione", "no"]] },
      ostruzione: { fase: "C", tipo: "az", rcp: { rapporto: 15 }, tit: "Sospetta ostruzione da corpo estraneo", testo: ["Meno di 2 ventilazioni efficaci su 5: si sospetta un'ostruzione completa.", "Fai 15 compressioni alternate a 2 insufflazioni" + (L ? "." : ", con il massaggio a una mano."), "Prima di ogni ventilazione controlla il cavo orale e togli il corpo estraneo se lo vedi.", "Dopo il primo minuto riallerta personalmente la CO 118."], scelte: [["Ora si ventila", "polso", "ok"], ["Arriva l'équipe 118", "equipe"]] },
      polso: { fase: "C", tipo: "val", timer: 10, tit: (L ? "Polso brachiale" : "Polso carotideo") + " · 10 secondi", testo: [L
        ? "Abduci il braccio e ruota l'avambraccio verso l'esterno: il polso brachiale è sulla faccia interna del braccio, fra gomito e spalla."
        : "Cerca il polso carotideo con due dita sul collo.", "Osserva anche gli altri segni vitali: movimenti, respiro, deglutizione.", "Sotto i 60 battiti al minuto, senza altri segni vitali, si comporta come polso assente."], scelte: [["Polso presente, non respira", "sostieni"], ["Polso assente o sotto 60", "rcp", "no"]] },
      sostieni: { fase: "B", tipo: "az", vent: { periodo: 3, dentro: 1.5 }, tit: "Sostieni il respiro · 20 al minuto", testo: ["Una insufflazione ogni 3 secondi, espirazione compresa: conta da 1001 a 1003, insufflazione ed espirazione di uguale durata (circa 1,5 secondi ciascuna).", "Rivaluta il polso ogni minuto."], scelte: [["Polso assente o sotto 60", "@prcp", "no"], ["Riprende a respirare", "rivA", "ok"]] },
      rcp: { fase: "C", tipo: "az", rcp: { rapporto: 15, durata: 60 }, tit: "RCP 15:2 per 1 minuto", testo: [L
        ? "Repere, solo la prima volta: segui l'arcata dell'ultima costa fino all'incrocio delle arcate costali. Comprimi con due dita a monte del dito che ha trovato il punto, perpendicolari al torace."
        : "Massaggio a una mano: spalle perpendicolari allo sterno, braccio rigido, sulla metà inferiore dello sterno.", "Abbassa il torace di circa un terzo del suo diametro, 100–120 al minuto, rilascio completo, compressione e rilascio di uguale durata.", "15 compressioni e 2 ventilazioni" + (L ? "" : ", mantenendo la leggera estensione del capo; rimetti la mano senza cercare di nuovo il repere") + ". Dopo 1 minuto (5 cicli) si rivaluta."], scelte: L
        ? [["1 minuto: rivaluta", "rivaluta"], ["Segni vitali", "rivaluta", "ok"], ["Arriva l'équipe 118", "equipe"]]
        : [["1 minuto: rivaluta", "rivaluta"], ["Segni vitali", "rivaluta", "ok"], ["Arriva il DAE", "dae"], ["Arriva l'équipe 118", "equipe"]] },
      rivaluta: { fase: "C", tipo: "val", timer: 10, tit: "Rivalutazione · si riparte dalla C", testo: ["Dopo 1 minuto di RCP o alla ripresa di segni vitali si riparte dalla C: polso e segni vitali per 10 secondi." + (L ? "" : " Se il DAE è collegato non staccarlo."), "Se sei solo e la prima richiesta di aiuto è fallita: al primo parametro negativo chiama ora personalmente il 118" + (L ? ". Se il lattante pesa poco puoi portarlo con te continuando la RCP." : ".")], scelte: [["Polso assente o sotto 60", "@prcp", "no"], ["Polso presente, non respira", "sostieni"], ["Polso presente, respira", "rivA", "ok"]] },
      rivA: { fase: "A", tipo: "val", tit: "Respira: rivaluta la coscienza", testo: ["Stimolo verbale e doloroso, come all'inizio."], scelte: [["Cosciente", "cosciente", "ok"], ["Incosciente", "respira"]] },
      dae: { fase: "D", tipo: "az", continua: true, tit: "DAE nel bambino", testo: ["Dopo 1 minuto di RCP 15:2 senza segni vitali collega il DAE.", "Da 1 anno alla pubertà usa le piastre pediatriche (energia ridotta a 50–75 J), se le hai.", "Prepara il torace e applica le piastre; la RCP continua fino all'avvio dell'analisi."], scelte: [["Piastre collegate", "analisi"]] },
      analisi: { fase: "D", tipo: "val", tit: "Analisi del ritmo", testo: ["Avvia l'analisi.", "Nessuno tocca il bambino."], voce: "Io via, voi via, tutti via!", scelte: [["Scarica consigliata", "scarica", "no"], ["Scarica non consigliata", "rcp2"]] },
      scarica: { fase: "D", tipo: "az", tit: "Scarica", testo: ["Controlla che nessuno tocchi il bambino e premi il pulsante di scarica: una scarica."], voce: "Io via, voi via, tutti via!", scelte: [["Scarica erogata", "rcp2"]] },
      rcp2: { fase: "C", tipo: "az", rcp: { rapporto: 15, durata: 120 }, tit: "RCP 15:2 per 2 minuti", testo: ["Riprendi subito la RCP dalle compressioni, 15:2 per 2 minuti, poi nuova analisi.", "Continua fino alla ricomparsa dei segni vitali, all'arrivo del 118 o all'esaurimento dei soccorritori."], scelte: [["2 minuti: nuova analisi", "analisi"], ["Segni vitali", "rivaluta", "ok"], ["Arriva l'équipe 118", "equipe"]] },
      equipe: { fase: "", tipo: "fine", tit: "Arrivo dell'équipe 118", testo: ["L'équipe avanzata prende il controllo del trattamento.", "Fai un resoconto sintetico: cosa è successo, manovre fatte" + (L ? "." : ", scariche erogate.")], scelte: [] }
    };
  }
  const PROC = { adulto: proceduraAdulto(), bambino: proceduraPediatrica(false), lattante: proceduraPediatrica(true) };

  // ---- casi simulati: il reperto di ogni valutazione è dato dal caso; si sceglie il ramo giusto ----
  // passi: [nodo, inizio dell'etichetta della scelta corretta, reperto mostrato]
  const INIZIO_A = [["sicurezza", "Scena sicura", "Nessun pericolo in vista: la vittima è a terra, il locale è sicuro."], ["coscienza", "Non risponde", "Chiamata e scossa, non reagisce in alcun modo."]];
  const INIZIO_P = [["sicurezza", "Scena sicura", "Nessun pericolo in vista."], ["coscienza", "Non risponde", "Allo stimolo verbale e al pizzico del trapezio non reagisce."]];
  const ACC = "Torace fermo, nessun rumore né flusso d'aria. Polso carotideo assente, nessun movimento né tosse.";
  const CASI = {
    adulto: [
      { nome: "FV: circolo di ritorno dopo la prima scarica", passi: [...INIZIO_A,
        ["bc", "Polso assente", ACC], ["acc", "Arriva il DAE", "Dopo circa un minuto di RCP arriva il collega con il DAE."],
        ["analisi", "Scarica consigliata", "Il DAE dice: «Scarica consigliata»."],
        ["rcp2", "Segni di vita", "Durante la RCP la vittima tossisce e muove un braccio."],
        ["ritroso", "Polso presente, respira", "Polso carotideo presente, torace che si espande regolarmente."],
        ["ritrosoA", "Incosciente", "Non risponde alla chiamata."], ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Ritmo non defibrillabile", passi: [...INIZIO_A,
        ["bc", "Polso assente", ACC], ["acc", "Arriva il DAE", "Arriva il collega con il DAE."],
        ["analisi", "Scarica non consigliata", "Il DAE dice: «Scarica non consigliata»."],
        ["rcp2", "2 minuti", "Passano 2 minuti di RCP senza segni di vita."],
        ["analisi", "Scarica non consigliata", "Il DAE dice di nuovo: «Scarica non consigliata»."],
        ["rcp2", "Arriva l'équipe", "Durante la RCP arriva l'équipe del 118."]] },
      { nome: "Ripresa del circolo e nuova perdita del polso", passi: [...INIZIO_A,
        ["bc", "Polso assente", ACC], ["acc", "Arriva il DAE", "Arriva il collega con il DAE."],
        ["analisi", "Scarica consigliata", "«Scarica consigliata»."],
        ["rcp2", "Segni di vita", "Dopo un minuto la vittima ha un movimento spontaneo."],
        ["ritroso", "Polso presente, non respira", "Polso carotideo presente, ma il torace non si muove."],
        ["ventila", "Polso assente", "Al controllo del minuto il polso non c'è più."],
        ["analisi", "Scarica consigliata", "Il DAE, ancora collegato, dice: «Scarica consigliata»."],
        ["rcp2", "Segni di vita", "Dopo la RCP la vittima tossisce."],
        ["ritroso", "Polso presente, respira", "Polso presente e respiro regolare."],
        ["ritrosoA", "Cosciente", "Apre gli occhi e risponde a fatica."], ["cosciente2", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Arresto respiratorio con polso", passi: [...INIZIO_A,
        ["bc", "Non respira, polso presente", "Torace fermo, nessun flusso d'aria; polso carotideo presente."],
        ["ventila", "Riprende a respirare", "Dopo qualche ventilazione riprende a respirare da sola."],
        ["ritrosoA", "Incosciente", "Respira ma non risponde."], ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Arresto respiratorio che diventa cardiaco", passi: [...INIZIO_A,
        ["bc", "Non respira, polso presente", "Nessun respiro; polso carotideo debole ma presente."],
        ["ventila", "Polso assente", "Al controllo del minuto il polso non c'è più."],
        ["acc", "Arriva il DAE", "Arriva il collega con il DAE."],
        ["analisi", "Scarica consigliata", "«Scarica consigliata»."], ["rcp2", "2 minuti", "Passano 2 minuti senza segni di vita."],
        ["analisi", "Scarica non consigliata", "«Scarica non consigliata»."],
        ["rcp2", "Segni di vita", "La vittima muove la testa e tossisce."],
        ["ritroso", "Polso presente, respira", "Polso presente e respiro."], ["ritrosoA", "Incosciente", "Non risponde."],
        ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] }
    ],
    bambino: [
      { nome: "Arresto respiratorio: ripresa dopo le ventilazioni", passi: [...INIZIO_P,
        ["gas", "Non respira", "Torace e addome fermi, nessun flusso d'aria."],
        ["vent5", "Almeno 2", "Il torace si alza a 4 ventilazioni su 5."],
        ["polso", "Polso presente, non respira", "Polso carotideo presente a 90 al minuto, nessun respiro."],
        ["sostieni", "Riprende a respirare", "Dopo un minuto respira da solo."],
        ["rivA", "Incosciente", "Non reagisce agli stimoli."], ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Arresto cardiaco con DAE, ripresa e ricaduta", passi: [...INIZIO_P,
        ["gas", "Non respira", "Nessun respiro."], ["vent5", "Almeno 2", "Il torace si alza a 3 ventilazioni su 5."],
        ["polso", "Polso assente", "Polso carotideo assente, nessun segno vitale."],
        ["rcp", "Arriva il DAE", "Il collega arriva con il DAE e le piastre pediatriche."],
        ["analisi", "Scarica consigliata", "«Scarica consigliata»."],
        ["rcp2", "Segni vitali", "Durante la RCP il bambino muove le gambe."],
        ["rivaluta", "Polso presente, non respira", "Polso presente, nessun respiro."],
        ["sostieni", "Polso assente", "Al controllo del minuto il polso è sotto 60, senza segni vitali."],
        ["analisi", "Scarica non consigliata", "Il DAE collegato dice: «Scarica non consigliata»."],
        ["rcp2", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Ostruzione da corpo estraneo", passi: [...INIZIO_P,
        ["gas", "Non respira", "Nessun respiro."],
        ["vent5", "Meno di 2", "Anche riposizionando il capo il torace non si alza: nessuna ventilazione efficace."],
        ["ostruzione", "Ora si ventila", "Al controllo della bocca vedi un pezzo di cibo e lo togli: ora il torace si alza."],
        ["polso", "Polso assente", "Polso carotideo assente."],
        ["rcp", "1 minuto", "Passa 1 minuto di RCP."],
        ["rivaluta", "Polso presente, respira", "Polso presente e respiro spontaneo."],
        ["rivA", "Incosciente", "Non reagisce."], ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] }
    ],
    lattante: [
      { nome: "Bradicardia sotto 60", passi: [...INIZIO_P,
        ["gas", "Non respira", "Addome fermo, nessun flusso d'aria."], ["vent5", "Almeno 2", "Torace e addome si alzano a 4 ventilazioni su 5."],
        ["polso", "Polso assente o sotto 60", "Polso brachiale a 50 al minuto, nessun movimento."],
        ["rcp", "1 minuto", "Passa 1 minuto di RCP 15:2."],
        ["rivaluta", "Polso presente, non respira", "Polso brachiale a 110 al minuto, nessun respiro."],
        ["sostieni", "Riprende a respirare", "Dopo un minuto respira da solo."],
        ["rivA", "Incosciente", "Non reagisce agli stimoli."], ["respira", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Ripresa e nuova perdita del polso", passi: [...INIZIO_P,
        ["gas", "Non respira", "Nessun respiro."], ["vent5", "Almeno 2", "Ventilazioni efficaci."],
        ["polso", "Polso assente o sotto 60", "Polso brachiale assente."], ["rcp", "Segni vitali", "Durante la RCP il lattante muove un braccio."],
        ["rivaluta", "Polso presente, non respira", "Polso presente, nessun respiro."],
        ["sostieni", "Polso assente", "Al controllo del minuto il polso non si sente più."],
        ["rcp", "1 minuto", "Passa 1 minuto di RCP."],
        ["rivaluta", "Polso presente, respira", "Polso presente e respiro."],
        ["rivA", "Cosciente", "Piange e si muove."], ["cosciente", "Arriva l'équipe", "Arriva l'équipe del 118."]] },
      { nome: "Ostruzione da corpo estraneo", passi: [...INIZIO_P,
        ["gas", "Non respira", "Nessun respiro."], ["vent5", "Meno di 2", "Il torace non si alza a nessuna ventilazione."],
        ["ostruzione", "Ora si ventila", "Al controllo della bocca vedi il corpo estraneo e lo togli: ora il torace si alza."],
        ["polso", "Polso presente, non respira", "Polso brachiale a 100 al minuto, nessun respiro."],
        ["sostieni", "Riprende a respirare", "Riprende a respirare."], ["rivA", "Cosciente", "Piange."],
        ["cosciente", "Arriva l'équipe", "Arriva l'équipe del 118."]] }
    ]
  };
  const C = { caso: -1, k: 0, errori: 0, msg: "" };
  window.PumaRcpCasi = CASI;   // per le prove automatiche dei casi
  function passoCaso() { const c = CASI[schema][C.caso]; return c && c.passi[C.k]; }
  // ---- conteggio delle insufflazioni (1001, 1002…): a ogni secondo un numero, con insufflazione ed espirazione ----
  const V = { on: false, t0: 0, timer: 0, n: 0, minuti: 0 };
  function fermaVent() { V.on = false; clearTimeout(V.timer); }
  function passoVent() {
    if (!V.on) return;
    const v = nodo().vent; if (!v) return fermaVent();
    const el = S.el.querySelector("#pg-vent-c"), et = S.el.querySelector("#pg-vent-f"), en = S.el.querySelector("#pg-vent-n");
    const t = (performance.now() - V.t0) / 1000, ciclo = Math.floor(t / v.periodo), nel = t - ciclo * v.periodo;
    const sec = Math.floor(nel), dentro = nel < v.dentro;
    if (ciclo + 1 > V.n) { V.n = ciclo + 1; suona(330, Math.min(v.dentro, 1.4), 0.22); }
    else if (sec !== V.ultimo) suona(dentro ? 700 : 520, 0.04, 0.15);
    V.ultimo = sec;
    if (el) { el.textContent = 1001 + sec; el.className = "pg-vent-c " + (dentro ? "in" : "out"); }
    if (et) et.textContent = dentro ? "INSUFFLA" : (v.periodo === 6 ? "ESPIRA · PALLONE SI RIGONFIA" : "ESPIRAZIONE");
    const min = Math.floor(t / 60);
    if (en) en.textContent = `Insufflazioni ${V.n} · ${fmt(t * 1000)}${min > V.minuti || min > 0 ? " · controlla il polso ogni minuto" : ""}`;
    if (min > V.minuti) { V.minuti = min; suona(880, 0.25, 0.3); setTimeout(() => suona(880, 0.25, 0.3), 320); }
    V.timer = setTimeout(passoVent, 100);
  }
  const G = { nodo: "", storia: [], timerFine: 0, timerTot: 0, rcpFine: 0, iv: 0 };
  const TIPO = { val: "VALUTAZIONE", az: "AZIONE", fine: "" };
  function nodo() { const p = PROC[schema]; return p[G.nodo] || p[p.inizio]; }
  function htmlGuida() {
    const p = PROC[schema], n = nodo();
    const passati = G.storia.map(([id, sc]) => `<li><b>${p[id].fase ? p[id].fase + " · " : ""}${p[id].tit}</b>${sc ? ` → ${sc}` : ""}</li>`).join("");
    const casi = CASI[schema], pc = C.caso >= 0 ? passoCaso() : null, caso = casi[C.caso];
    const finito = caso && C.k >= caso.passi.length;
    return `
  <div class="pg-casi"><label for="pg-caso">Modalità</label><select id="pg-caso">
    <option value="-1"${C.caso < 0 ? " selected" : ""}>Libera: scegli tu gli esiti</option>
    ${casi.map((c, i) => `<option value="${i}"${i === C.caso ? " selected" : ""}>Caso ${i + 1}: ${c.nome}</option>`).join("")}
    <option value="r">🎲 Caso a sorpresa</option></select>
    ${caso ? `<div class="pg-caso-st">${C.sorpresa ? "Caso a sorpresa" : "Caso " + (C.caso + 1)} · passo ${Math.min(C.k, caso.passi.length)}/${caso.passi.length} · errori ${C.errori}</div>` : ""}</div>
  ${finito ? `<div class="pg-fatto">✓ Caso completato${C.sorpresa ? ` («${caso.nome}»)` : ""} con ${C.errori} ${C.errori === 1 ? "errore" : "errori"}.</div>` : ""}
  <div class="pg-fase-riga"><span class="pg-fase f-${(n.fase || "x").replace(/[^A-Z]/g, "") || "x"}">${n.fase || "✓"}</span><span class="pg-tipo">${TIPO[n.tipo] || ""}</span></div>
  <h3 class="pg-tit">${n.tit}</h3>
  <ul class="pg-testo">${n.testo.map(t => `<li>${t}</li>`).join("")}</ul>
  ${n.voce ? `<div class="pg-voce">🗣 «${n.voce}»</div>` : ""}
  ${pc && pc[0] === G.nodo ? `<div class="pg-reperto"><b>🎯 Reperto</b>${pc[2]}</div>` : ""}
  ${C.msg ? `<div class="pg-errore" role="alert">${C.msg}</div>` : ""}
  ${n.timer ? `<button type="button" class="pg-timer" id="pg-timer">⏱ Avvia ${n.timer} secondi</button>` : ""}
  ${n.vent ? `<div class="pg-vent"><div id="pg-vent-c" class="pg-vent-c">1001</div><div><div id="pg-vent-f" class="pg-vent-f">${V.on ? "" : "Pronto"}</div><div id="pg-vent-n" class="pg-vent-n">${n.vent.periodo === 6 ? "1001–1002 insuffla · 1003–1006 espira e il pallone si rigonfia" : "1 insufflazione ogni 3 secondi"}</div></div></div>
  <button type="button" class="pg-rcp" id="pg-vent">${V.on ? "■ Ferma il conteggio" : "▶ Avvia il conteggio delle insufflazioni"}</button>` : ""}
  ${n.rcp ? `<button type="button" class="pg-rcp" id="pg-rcp">${S.on ? "■ Ferma metronomo" : `▶ Avvia RCP ${n.rcp.rapporto}:2 con metronomo`}</button><div class="pg-stato" id="pg-stato" aria-live="polite"></div>` : ""}
  ${n.continua && S.on ? `<div class="pg-stato" id="pg-stato">Le compressioni continuano.</div>` : ""}
  <div class="pg-scelte">${n.scelte.map(([t, id, c], i) => `<button type="button" class="pg-scelta ${c || ""}" data-i="${i}">${t}</button>`).join("")}</div>
  <div class="pg-nav">
    <button type="button" class="pg-nb" id="pg-indietro"${G.storia.length ? "" : " disabled"}>◀ Passo precedente</button>
    <button type="button" class="pg-nb" id="pg-ricomincia">↺ Ricomincia</button>
  </div>
  ${passati ? `<details class="pg-storia"><summary>Passi fatti (${G.storia.length})</summary><ol>${passati}</ol></details>` : ""}`;
  }
  function aggiornaGuida() {
    const box = S.el && S.el.querySelector("#pg-guida");
    if (!box) return;
    box.innerHTML = htmlGuida();
    const n = nodo();
    box.querySelectorAll(".pg-scelta").forEach(b => b.onclick = () => {
      const [t, id] = n.scelte[+b.dataset.i];
      const pc = C.caso >= 0 ? passoCaso() : null;
      if (pc && pc[0] === G.nodo) {
        if (!t.startsWith(pc[1])) {
          C.errori++; C.msg = `✗ Non è «${t}»: rileggi il reperto e scegli di nuovo.`;
          suona(200, 0.35, 0.3); aggiornaGuida(); return;
        }
        C.k++;
      }
      C.msg = "";
      vaiA(id, t);
    });
    const sel = box.querySelector("#pg-caso");
    sel.onchange = () => {
      const v = sel.value;
      C.sorpresa = v === "r";
      C.caso = C.sorpresa ? Math.floor(Math.random() * CASI[schema].length) : +v;
      C.k = 0; C.errori = 0; C.msg = "";
      if (S.on) ferma();
      G.storia = []; vaiA(PROC[schema].inizio, null, true); mostra();
    };
    box.querySelector("#pg-indietro").onclick = () => {
      const u = G.storia.pop(); if (!u) return;
      // nel caso simulato si torna indietro anche nel copione, se quel passo era una valutazione del caso
      const c = CASI[schema][C.caso];
      if (c && C.k > 0 && c.passi[C.k - 1][0] === u[0]) C.k--;
      C.msg = ""; vaiA(u[0], null, true);
    };
    box.querySelector("#pg-ricomincia").onclick = () => { C.k = 0; C.errori = 0; C.msg = ""; G.storia = []; vaiA(PROC[schema].inizio, null, true); };
    const tm = box.querySelector("#pg-timer");
    if (tm) tm.onclick = () => { audio(); G.timerTot = n.timer; G.timerFine = Date.now() + n.timer * 1000; tick(); };
    const bv = box.querySelector("#pg-vent");
    if (bv) bv.onclick = () => {
      if (V.on) fermaVent();
      else { audio(); Object.assign(V, { on: true, t0: performance.now(), n: 0, minuti: 0, ultimo: -1 }); }
      aggiornaGuida(); if (V.on) passoVent();
    };
    if (V.on && n.vent) passoVent();
    const r = box.querySelector("#pg-rcp");
    if (r) r.onclick = () => {
      if (S.on) { ferma(); G.rcpFine = 0; }
      else { avvia(true); if (n.rcp.durata) G.rcpFine = Date.now() + n.rcp.durata * 1000; }
      aggiornaGuida(); mostra();
    };
    tick();
  }
  // con le piastre già collegate, la perdita del polso porta subito a una nuova analisi (rifibrillazione)
  const daeCollegato = () => G.storia.some(([id]) => id === "piastre" || id === "dae") || G.nodo === "piastre" || G.nodo === "dae";
  function risolvi(id) {
    if (id === "@acc") return daeCollegato() ? "analisi" : "acc";
    if (id === "@prcp") return daeCollegato() ? "analisi" : "rcp";
    return id;
  }
  function vaiA(id, scelta, senzaStoria) {
    id = risolvi(id);
    if (!senzaStoria) G.storia.push([G.nodo || PROC[schema].inizio, scelta]);
    G.nodo = id;
    const n = nodo();
    if (V.on && !n.vent) fermaVent();
    G.timerFine = 0;
    // il metronomo prosegue solo nei passi di RCP o dove le compressioni continuano (accensione DAE, piastre)
    if (S.on && !n.rcp && !n.continua) { ferma(); mostra(); }
    if (S.on && n.rcp) G.rcpFine = n.rcp.durata ? Date.now() + n.rcp.durata * 1000 : 0;
    aggiornaGuida();
    const box = S.el.querySelector("#pg-guida");
    if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function tick() {
    clearTimeout(G.iv);
    const box = S.el && S.el.querySelector("#pg-guida");
    if (!box) return;
    const tm = box.querySelector("#pg-timer");
    if (tm && G.timerFine) {
      const r = Math.ceil((G.timerFine - Date.now()) / 1000);
      if (r > 0) tm.textContent = `⏱ ${r} s`;
      else { tm.textContent = `✓ ${G.timerTot} secondi trascorsi`; tm.classList.add("fatto"); G.timerFine = 0; suona(880, 0.25, 0.3); setTimeout(() => suona(880, 0.25, 0.3), 320); }
    }
    const st = box.querySelector("#pg-stato");
    if (st && S.on) {
      const fase = S.fase === "comp" ? `COMPRIMI ${S.n}/${SCHEMI[schema].rapporto}` : `VENTILA ${S.n}/2`;
      let resto = "";
      if (G.rcpFine) {
        const r = G.rcpFine - Date.now();
        if (r > 0) resto = ` · mancano ${fmt(r)}`;
        else { resto = " · ⏱ tempo scaduto: vai avanti"; if (!G.avvisato) { G.avvisato = true; suona(520, 0.5, 0.35); } }
      }
      st.textContent = `${fase} · cicli ${S.cicli} · ${fmt(Date.now() - S.t0)}${resto}`;
    }
    if (G.timerFine || S.on) G.iv = setTimeout(tick, 250);
  }
  function audio() { try { S.audio = S.audio || new (window.AudioContext || window.webkitAudioContext)(); S.audio.resume(); } catch (e) { S.audio = null; } }


  function html() {
    const sc = SCHEMI[schema];
    const fasePasso = t => /^5 ventil/i.test(t) ? "ini" : /^Compressioni$/i.test(t) ? "comp" : /^Ventilazioni$|^15 : 2$/i.test(t) ? "vent" : "";
    return `
<div class="blocco">
  <div class="rcp-schede" role="tablist">${ORDINE.map(k => `<button type="button" role="tab" class="rcp-scheda${k === schema ? " on" : ""}" data-schema="${k}" aria-selected="${k === schema}">${SCHEMI[k].nome}</button>`).join("")}</div>
  <p class="nota" style="margin-top:8px">${sc.sotto}</p>
</div>
<div class="blocco pg-blocco">
  <h2 class="tit">Procedura passo passo</h2>
  <p class="nota" style="margin:0 0 8px">Sequenza ${schema === "adulto" ? "A · B-C · D" : "A · B · C" + (schema === "bambino" ? " · D" : "")} del ${MANUALE}: ogni azione è preceduta da una valutazione.</p>
  <div id="pg-guida"></div>
</div>
<div class="blocco">
  <h2 class="tit">Metronomo libero</h2>
  <div class="rcp-riga">
    <div id="rcp-cerchio" class="rcp-cerchio">♥</div>
    <div class="rcp-dati">
      <div id="rcp-fase" class="rcp-fase">Pronto</div>
      <div class="grid">
        <div class="vcell"><div class="k">Compressioni</div><div class="v" id="rcp-tot">0</div></div>
        <div class="vcell"><div class="k">Cicli completi</div><div class="v" id="rcp-cicli">0</div></div>
        <div class="vcell g"><div class="k">Tempo</div><div class="v" id="rcp-tempo">00:00</div></div>
      </div>
    </div>
  </div>
  <div class="rcp-avviso" id="rcp-avviso" aria-live="assertive"></div>
  <button type="button" id="rcp-vai" class="rcp-vai">▶ Avvia simulazione</button>
  <div class="riga">
    <div><label for="rcp-freq">Frequenza: <b id="rcp-freq-v">${S.freq}</b> al minuto</label><input type="range" id="rcp-freq" min="100" max="120" step="1" value="${S.freq}"></div>
    <div class="rcp-opz">
      <label class="rcp-chk"><input type="checkbox" id="rcp-suono"${S.suono ? " checked" : ""}> Suono</label>
      ${sc.soloComp ? `<label class="rcp-chk"><input type="checkbox" id="rcp-solo"${S.solo ? " checked" : ""}> Solo compressioni</label>` : ""}
    </div>
  </div>
  <p class="nota">Per esercitarsi sul ritmo: parte con ${sc.iniziali ? sc.iniziali + " ventilazioni di soccorso, poi " : ""}${sc.rapporto}:2. Bip acuto: compressione. Tono basso e lungo: ventilazione. Avviso ogni 2 minuti.</p>
</div>
<div class="blocco">
  <h2 class="tit">Parametri</h2>
  <div class="grid">${sc.param.map(([k, v, u]) => `<div class="vcell"><div class="k">${k}</div><div class="v">${v} <small>${u}</small></div></div>`).join("")}</div>
</div>
<div class="blocco">
  <details class="rcp-erc"><summary>Cosa cambia con le linee guida ERC 2025</summary>
  <ul>${sc.erc.map(t => `<li>${t}</li>`).join("")}</ul>
  <p class="nota">Il manuale VVF è del 2012: per l'esame e le procedure segui le indicazioni dell'istruttore TPSS e del 118.</p></details>
  <p class="nota">Simulatore per l'addestramento TPSS. Non sostituisce il corso né l'istruttore.</p>
</div>`;
  }

  function monta(sec) {
    S.el = sec;
    sec.innerHTML = html();
    const testa = document.querySelector("#sim-testa span");
    if (testa) testa.textContent = "RCP " + SCHEMI[schema].nome.toLowerCase();
    sec.querySelectorAll("[data-schema]").forEach(b => b.onclick = () => {
      ferma(); fermaVent(); schema = b.dataset.schema; G.nodo = ""; G.storia = []; Object.assign(C, { caso: -1, k: 0, errori: 0, msg: "", sorpresa: false });
      history.replaceState(null, "", "?m=rcp-" + schema);
      monta(sec);
    });
    sec.querySelector("#rcp-vai").onclick = () => avvia(false);
    const f = sec.querySelector("#rcp-freq");
    f.oninput = () => { S.freq = +f.value; sec.querySelector("#rcp-freq-v").textContent = S.freq; };
    sec.querySelector("#rcp-suono").onchange = e => { S.suono = e.target.checked; };
    const solo = sec.querySelector("#rcp-solo");
    if (solo) solo.onchange = e => { S.solo = e.target.checked; if (S.on) { ferma(); avvia(); } };
    aggiornaGuida();
    mostra();
  }

  FireOps.registra({
    id: "rcp",
    css: `
.pg-rcp { max-width: 640px; margin: 0 auto; padding: 12px 16px calc(24px + env(safe-area-inset-bottom, 0px)); color: var(--text); }
.pg-rcp * { box-sizing: border-box; }
.pg-rcp .blocco { margin-bottom: 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; }
.pg-rcp .tit { margin: 0 0 8px; font-size: 15px; font-weight: 700; }
.pg-rcp .nota { font-size: 12.5px; line-height: 1.45; color: var(--text-dim); margin: 8px 0 0; }
.pg-rcp .riga { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; align-items: end; }
.pg-rcp label { display: block; font-size: 12.5px; color: var(--text-dim); margin-bottom: 4px; }
.pg-rcp input[type=range] { width: 100%; min-height: 44px; accent-color: var(--yellow); }
.pg-rcp .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pg-rcp .vcell { background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
.pg-rcp .vcell .k { font-size: 12px; color: var(--text-dim); }
.pg-rcp .vcell .v { font-size: 21px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
.pg-rcp .vcell .v small { display: block; font-size: 12.5px; font-weight: 600; color: var(--text-dim); margin-top: 2px; }
.pg-rcp .vcell.g { grid-column: 1 / -1; }
.pg-rcp .rcp-schede { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.pg-rcp .rcp-scheda { min-height: 44px; font: inherit; font-size: 15px; font-weight: 700; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; cursor: pointer; }
.pg-rcp .rcp-scheda.on { background: var(--ics-operazioni); border-color: var(--ics-operazioni); color: #fff; }
.pg-rcp .rcp-riga { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; align-items: center; }
.pg-rcp .rcp-cerchio { width: 112px; height: 112px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font: 800 40px var(--sans); color: #fff; background: #3a3a3a; font-variant-numeric: tabular-nums; }
.pg-rcp .rcp-cerchio.comp { background: var(--ics-operazioni); }
.pg-rcp .rcp-cerchio.vent { background: var(--ics-amministrazione); font-size: 36px; }
.pg-rcp .rcp-cerchio.batte { animation: rcp-batte .3s ease-out; }
@keyframes rcp-batte { 0% { transform: scale(1.16); box-shadow: 0 0 0 10px rgba(255,255,255,.18); } 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255,255,255,0); } }
@media (prefers-reduced-motion: reduce) { .pg-rcp .rcp-cerchio.batte { animation: none; outline: 3px solid #fff; } }
.pg-rcp .rcp-fase { font-size: 14px; font-weight: 800; letter-spacing: .03em; margin-bottom: 8px; min-height: 1.2em; }
.pg-rcp .rcp-avviso { margin-top: 10px; font-size: 14px; font-weight: 700; color: var(--yellow); }
.pg-rcp .rcp-avviso:empty { display: none; }
.pg-rcp .rcp-vai { width: 100%; min-height: 52px; margin-top: 12px; font: inherit; font-size: 17px; font-weight: 800; color: #fff; background: var(--ics-operazioni); border: 0; border-radius: 8px; cursor: pointer; }
.pg-rcp .rcp-vai.on { background: var(--bg); color: var(--text); border: 1px solid var(--line); }
.pg-rcp .rcp-opz { display: flex; flex-direction: column; gap: 6px; }
.pg-rcp .rcp-chk { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 14px; color: var(--text); min-height: 32px; cursor: pointer; }
.pg-rcp .rcp-chk input { width: 20px; height: 20px; accent-color: var(--yellow); }
.pg-rcp .rcp-seq { margin: 0; padding-left: 22px; }
.pg-rcp .rcp-passo { margin: 0 0 8px; padding: 6px 8px; border-radius: 6px; font-size: 14px; line-height: 1.45; border-left: 3px solid transparent; }
.pg-rcp .rcp-passo b { display: block; font-size: 14.5px; }
.pg-rcp .rcp-passo span { color: var(--text-dim); }
.pg-rcp .rcp-passo.ora { background: rgba(255,215,0,.09); border-left-color: var(--yellow); }
.pg-rcp .rcp-passo.ora span { color: var(--text); }
.pg-rcp .pg-blocco { border-color: var(--yellow); }
.pg-rcp .pg-fase-riga { display: flex; align-items: center; gap: 10px; }
.pg-rcp .pg-fase { min-width: 44px; height: 44px; padding: 0 8px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font: 800 18px var(--sans); color: #111; background: #9aa0a6; }
.pg-rcp .pg-fase.f-S { background: #9aa0a6; } .pg-rcp .pg-fase.f-A { background: #4fa3ff; } .pg-rcp .pg-fase.f-B { background: #7bd389; }
.pg-rcp .pg-fase.f-BC { background: #7bd389; } .pg-rcp .pg-fase.f-C { background: #ff6b6b; } .pg-rcp .pg-fase.f-D { background: var(--yellow); }
.pg-rcp .pg-tipo { font-size: 12.5px; font-weight: 800; letter-spacing: .08em; color: var(--text-dim); }
.pg-rcp .pg-tit { margin: 10px 0 6px; font-size: 18px; line-height: 1.3; }
.pg-rcp .pg-testo { margin: 0; padding-left: 20px; }
.pg-rcp .pg-testo li { margin: 0 0 6px; font-size: 15px; line-height: 1.45; text-align: left; hyphens: manual; }
.pg-rcp .pg-voce { margin: 8px 0; padding: 8px 10px; border-left: 3px solid var(--yellow); background: rgba(255,215,0,.09); font-size: 16px; font-weight: 700; }
.pg-rcp .pg-timer, .pg-rcp .pg-rcp { width: 100%; min-height: 48px; margin-top: 8px; font: inherit; font-size: 16px; font-weight: 800; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; cursor: pointer; font-variant-numeric: tabular-nums; }
.pg-rcp .pg-rcp { background: var(--ics-operazioni); border-color: var(--ics-operazioni); color: #fff; }
.pg-rcp .pg-timer.fatto { border-color: #7bd389; color: #7bd389; }
.pg-rcp .pg-stato { margin-top: 6px; font-size: 14px; font-weight: 700; color: var(--yellow); font-variant-numeric: tabular-nums; }
.pg-rcp .pg-stato:empty { display: none; }
.pg-rcp .pg-scelte { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-top: 12px; }
.pg-rcp .pg-scelta { min-height: 52px; padding: 6px 10px; font: inherit; font-size: 15px; font-weight: 800; color: var(--text); background: var(--bg); border: 2px solid var(--line); border-radius: 8px; cursor: pointer; }
.pg-rcp .pg-scelta.ok { border-color: #3fb35a; } .pg-rcp .pg-scelta.no { border-color: #e5484d; }
.pg-rcp .pg-nav { display: flex; gap: 8px; margin-top: 10px; }
.pg-rcp .pg-nb { flex: 1; min-height: 40px; font: inherit; font-size: 13.5px; color: var(--text-dim); background: transparent; border: 1px solid var(--line); border-radius: 8px; cursor: pointer; }
.pg-rcp .pg-nb:disabled { opacity: .35; cursor: default; }
.pg-rcp .pg-storia { margin-top: 10px; font-size: 13px; color: var(--text-dim); }
.pg-rcp .pg-storia ol { margin: 6px 0 0; padding-left: 20px; }
.pg-rcp .pg-vent { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: center; margin-top: 10px; }
.pg-rcp .pg-vent-c { width: 104px; height: 72px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font: 800 30px var(--sans); background: #3a3a3a; color: #fff; font-variant-numeric: tabular-nums; }
.pg-rcp .pg-vent-c.in { background: var(--ics-amministrazione); }
.pg-rcp .pg-vent-c.out { background: #3a3a3a; color: var(--text-dim); }
.pg-rcp .pg-vent-f { font-size: 16px; font-weight: 800; letter-spacing: .04em; min-height: 1.2em; }
.pg-rcp .pg-vent-n { font-size: 13px; color: var(--text-dim); margin-top: 2px; font-variant-numeric: tabular-nums; }
.pg-rcp .pg-casi { margin-bottom: 10px; }
.pg-rcp .pg-casi select { width: 100%; min-height: 44px; font: inherit; font-size: 15px; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 0 8px; }
.pg-rcp .pg-caso-st { margin-top: 6px; font-size: 13px; font-weight: 700; color: var(--text-dim); }
.pg-rcp .pg-reperto { margin: 10px 0 4px; padding: 10px 12px; border-radius: 8px; background: rgba(79,163,255,.12); border: 1px solid #4fa3ff; font-size: 15.5px; line-height: 1.45; }
.pg-rcp .pg-reperto b { display: block; font-size: 12.5px; letter-spacing: .06em; color: #4fa3ff; margin-bottom: 2px; }
.pg-rcp .pg-errore { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: rgba(229,72,77,.14); border: 1px solid #e5484d; font-weight: 700; }
.pg-rcp .pg-fatto { margin-bottom: 10px; padding: 10px 12px; border-radius: 8px; background: rgba(63,179,90,.15); border: 1px solid #3fb35a; font-weight: 800; }
.pg-rcp .rcp-erc summary { cursor: pointer; font-weight: 700; min-height: 32px; }
.pg-rcp .rcp-erc ul { margin: 8px 0 0; padding-left: 20px; font-size: 14px; line-height: 1.45; }
.pg-rcp input:focus-visible, .pg-rcp button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
@media (max-width: 420px) { .pg-rcp .rcp-cerchio { width: 92px; height: 92px; font-size: 34px; } .pg-rcp .riga { grid-template-columns: 1fr; } }
`,
    html: "",
    init(sec) { monta(sec); }
  });
})();
