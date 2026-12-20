/* P.U.M.A. – Simulatore virtuale TPSS: RCP / BLS-D in tre schemi (adulto, bambino, lattante).
 * Lo schema si sceglie dall'indirizzo (calcoli-saf.html?m=rcp-adulto | rcp-bambino | rcp-lattante) e si può cambiare in pagina.
 * Sequenza, parametri e metronomo con fasi (ventilazioni iniziali, compressioni, ventilazioni), conteggio dei cicli e avviso ogni 2 minuti.
 * Contenuti secondo le linee guida ERC 2025 (Adult Basic Life Support e Paediatric Life Support), per l'addestramento:
 * non sostituiscono il corso né le indicazioni dell'istruttore.
 */
(function () {
  const SCHEMI = {
    adulto: {
      nome: "Adulto", sotto: "BLS-D adulto",
      rapporto: 30, iniziali: 0, soloComp: true,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "5–6", "cm"], ["Rapporto", "30 : 2", "(o solo compressioni)"],
        ["Mani", "Due mani", "al centro del torace, metà inferiore dello sterno"], ["Ventilazioni", "≈ 1 s", "quanto basta a sollevare il torace"]],
      passi: [
        ["Sicurezza", "Verifica che la scena sia sicura per te e per la vittima."],
        ["Coscienza", "Chiamala ad alta voce e scuotila delicatamente per le spalle."],
        ["Allarme", "Se non risponde: chiama subito il 112/118 (in vivavoce) e fai portare un DAE."],
        ["Respiro", "Apri le vie aeree (capo indietro, mento in su) e guarda se respira normalmente, per non più di 10 secondi. Il respiro agonico (gasping) non è un respiro normale."],
        ["Compressioni", "Se non respira normalmente: 30 compressioni al centro del torace, profonde 5–6 cm, 100–120 al minuto, lasciando risalire completamente il torace."],
        ["Ventilazioni", "2 ventilazioni di circa 1 secondo ciascuna, quanto basta a sollevare il torace; poi riprendi subito le compressioni (pausa sotto i 10 secondi). Se non puoi o non sai ventilare: solo compressioni continue."],
        ["DAE", "Appena arriva: accendilo, applica le placche sul torace nudo e segui la voce. Nessuno tocca la vittima durante analisi e scarica; dopo, riprendi subito le compressioni."],
        ["Continua", "Fino all'arrivo dei soccorsi o finché la vittima non si sveglia, si muove, apre gli occhi e respira normalmente. Datevi il cambio ogni 2 minuti."]
      ]
    },
    bambino: {
      nome: "Bambino", sotto: "PBLS-D · da 1 anno alla pubertà",
      rapporto: 15, iniziali: 5, soloComp: false,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "≥ ⅓", "del torace (circa 5 cm)"], ["Rapporto", "15 : 2", "dopo 5 ventilazioni iniziali"],
        ["Mani", "Una o due mani", "metà inferiore dello sterno"], ["Ventilazioni", "≈ 1 s", "quanto basta a sollevare il torace"]],
      passi: [
        ["Sicurezza", "Verifica che la scena sia sicura per te e per il bambino."],
        ["Coscienza", "Chiamalo ad alta voce e stimolalo toccandolo, senza scuoterlo con forza."],
        ["Allarme", "Chiedi aiuto e chiama il 112/118 in vivavoce, senza lasciare il bambino."],
        ["Respiro", "Capo in posizione neutra o in leggera estensione, solleva il mento e guarda se respira normalmente, per non più di 10 secondi."],
        ["5 ventilazioni", "Se non respira normalmente: 5 ventilazioni iniziali di circa 1 secondo ciascuna, guardando il torace che si solleva."],
        ["Compressioni", "15 compressioni sulla metà inferiore dello sterno con una o due mani, profonde almeno un terzo del torace (circa 5 cm), 100–120 al minuto."],
        ["15 : 2", "Alterna 15 compressioni e 2 ventilazioni. Chi non è addestrato alla RCP pediatrica può usare 30 : 2."],
        ["DAE", "Usalo appena disponibile: nei bambini piccoli placche o modalità pediatriche se ci sono, altrimenti quelle per adulti. Se sul torace le placche si toccherebbero, una davanti e una sulla schiena. Nessuno tocca durante analisi e scarica."],
        ["Continua", "Fino all'arrivo dei soccorsi o alla ripresa di segni di vita. Datevi il cambio ogni 2 minuti."]
      ]
    },
    lattante: {
      nome: "Lattante", sotto: "PBLS-D · sotto 1 anno",
      rapporto: 15, iniziali: 5, soloComp: false,
      param: [["Frequenza", "100–120", "/min"], ["Profondità", "≥ ⅓", "del torace (circa 4 cm)"], ["Rapporto", "15 : 2", "dopo 5 ventilazioni iniziali"],
        ["Mani", "Due pollici", "mani che circondano il torace, metà inferiore dello sterno"], ["Ventilazioni", "≈ 1 s", "bocca su bocca e naso, soffi delicati"]],
      passi: [
        ["Sicurezza", "Verifica che la scena sia sicura per te e per il lattante."],
        ["Coscienza", "Chiamalo e stimolalo delicatamente (per esempio sulla pianta del piede). Non scuoterlo."],
        ["Allarme", "Chiedi aiuto e chiama il 112/118 in vivavoce, senza lasciare il lattante."],
        ["Respiro", "Capo in posizione neutra (non iperestendere), solleva il mento e guarda se respira normalmente, per non più di 10 secondi."],
        ["5 ventilazioni", "Se non respira normalmente: 5 ventilazioni iniziali coprendo con la bocca naso e bocca del lattante, soffi delicati di circa 1 secondo, guardando il torace che si solleva."],
        ["Compressioni", "15 compressioni con la tecnica dei due pollici e le mani che circondano il torace, sulla metà inferiore dello sterno, profonde almeno un terzo del torace (circa 4 cm), 100–120 al minuto. Con le linee guida 2025 la tecnica a due dita non si usa più."],
        ["15 : 2", "Alterna 15 compressioni e 2 ventilazioni."],
        ["DAE", "Se disponibile, con placche pediatriche, di solito una davanti e una sulla schiena. Nessuno tocca durante analisi e scarica."],
        ["Continua", "Fino all'arrivo dei soccorsi o alla ripresa di segni di vita. Datevi il cambio ogni 2 minuti."]
      ]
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
  function avvia() {
    if (S.on) { ferma(); mostra(); return; }
    try { S.audio = S.audio || new (window.AudioContext || window.webkitAudioContext)(); S.audio.resume(); } catch (e) { S.audio = null; }
    const sc = SCHEMI[schema];
    Object.assign(S, { on: true, n: 0, tot: 0, cicli: 0, t0: Date.now(), ultimi2: 0, fase: (!S.solo && sc.iniziali) ? "ini" : "comp" });
    const a = S.el.querySelector("#rcp-avviso"); if (a) a.textContent = "";
    S.prossimo = performance.now();
    mostra();
    passo();
  }
  function ferma() { S.on = false; S.fase = ""; clearTimeout(S.timer); }

  function html() {
    const sc = SCHEMI[schema];
    const fasePasso = t => /^5 ventil/i.test(t) ? "ini" : /^Compressioni$/i.test(t) ? "comp" : /^Ventilazioni$|^15 : 2$/i.test(t) ? "vent" : "";
    return `
<div class="blocco">
  <div class="rcp-schede" role="tablist">${ORDINE.map(k => `<button type="button" role="tab" class="rcp-scheda${k === schema ? " on" : ""}" data-schema="${k}" aria-selected="${k === schema}">${SCHEMI[k].nome}</button>`).join("")}</div>
  <p class="nota" style="margin-top:8px">${sc.sotto} · linee guida ERC 2025</p>
</div>
<div class="blocco">
  <h2 class="tit">Simulazione con metronomo</h2>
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
  <p class="nota">Bip acuto: compressione. Tono basso e lungo: ventilazione. Doppio avviso ogni 2 minuti per il cambio.</p>
</div>
<div class="blocco">
  <h2 class="tit">Parametri</h2>
  <div class="grid">${sc.param.map(([k, v, u]) => `<div class="vcell"><div class="k">${k}</div><div class="v">${v} <small>${u}</small></div></div>`).join("")}</div>
</div>
<div class="blocco">
  <h2 class="tit">Sequenza</h2>
  <ol class="rcp-seq">${sc.passi.map(([t, d]) => `<li class="rcp-passo" data-f="${fasePasso(t)}"><b>${t}</b><span>${d}</span></li>`).join("")}</ol>
  <p class="nota">Schema per l'addestramento TPSS secondo le linee guida ERC 2025 (Adult Basic Life Support e Paediatric Life Support). Non sostituisce il corso né le indicazioni dell'istruttore.</p>
</div>`;
  }

  function monta(sec) {
    S.el = sec;
    sec.innerHTML = html();
    const testa = document.querySelector("#sim-testa span");
    if (testa) testa.textContent = "RCP " + SCHEMI[schema].nome.toLowerCase();
    sec.querySelectorAll("[data-schema]").forEach(b => b.onclick = () => {
      ferma(); schema = b.dataset.schema;
      history.replaceState(null, "", "?m=rcp-" + schema);
      monta(sec);
    });
    sec.querySelector("#rcp-vai").onclick = avvia;
    const f = sec.querySelector("#rcp-freq");
    f.oninput = () => { S.freq = +f.value; sec.querySelector("#rcp-freq-v").textContent = S.freq; };
    sec.querySelector("#rcp-suono").onchange = e => { S.suono = e.target.checked; };
    const solo = sec.querySelector("#rcp-solo");
    if (solo) solo.onchange = e => { S.solo = e.target.checked; if (S.on) { ferma(); avvia(); } };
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
.pg-rcp input:focus-visible, .pg-rcp button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
@media (max-width: 420px) { .pg-rcp .rcp-cerchio { width: 92px; height: 92px; font-size: 34px; } .pg-rcp .riga { grid-template-columns: 1fr; } }
`,
    html: "",
    init(sec) { monta(sec); }
  });
})();
