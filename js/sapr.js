// La sigla giusta è SAPR. Nei fogli (Formazione, Profilazione, registrazioni, responsabili) il nome resta «APR (Aeromobili Pilotaggio Remoto)»,
// perché corsi, ore e ruoli si riconoscono da quello: qui si cambia solo la scritta a video, mai i valori inviati.
(function () {
  const RE = /(^|[^\w-])APR( \(Aeromobili Pilotaggio Remoto\))?(?![\w-])/g, NO = /^(SCRIPT|STYLE|TEXTAREA)$/;
  // «Piano di Sicurezza» (intestazioni e tipologia «Piano di Sicurezza Mancante» lette dai fogli) si legge «Piano delle Operazioni»:
  // solo quando è tutta la scritta, così non si toccano le descrizioni inserite dalle persone né i titoli delle circolari.
  const PIANO = /^([^A-Za-z0-9]*)piano(?: di)? sicurezza( mancante)?([^A-Za-z0-9]*)$/i, SERVE = /APR|sicurezza/i;
  const nuovo = t => t.replace(PIANO, (m, a, manca, z) => a + 'Piano delle Operazioni' + (manca ? ' Mancante' : '') + z).replace(RE, (m, p, est) => p + 'SAPR' + (est ? ' (Sistemi Aeromobili a Pilotaggio Remoto)' : ''));
  const testo = n => { const p = n.parentNode; if (!p || NO.test(p.nodeName) || !SERVE.test(n.data)) return;
    const t = nuovo(n.data); if (t === n.data) return;
    if (p.nodeName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.value);   // il valore resta quello del foglio
    n.data = t; };
  const giro = n => { if (n.nodeType === 3) return testo(n); if (n.nodeType !== 1 || NO.test(n.nodeName) || !SERVE.test(n.textContent)) return;
    const w = document.createTreeWalker(n, 4); let x; const l = []; while ((x = w.nextNode())) l.push(x); l.forEach(testo); };
  new MutationObserver(m => m.forEach(r => r.type === 'characterData' ? testo(r.target) : r.addedNodes.forEach(giro))).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.body) giro(document.body);
})();
