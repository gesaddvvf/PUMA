/* Taglio tronchi: regolazioni direttamente sull'immagine (appoggi A e B, appoggio a terra, inclinazione).
   Il simulatore è il modulo FireOps taglio.js: qui non si ricalcola nulla, si leggono le misure dal suo disegno (#tgLat)
   e si muovono i suoi cursori (tgA, tgB, tgR, tgI). Se il disegno del modulo cambia, le maniglie non compaiono e restano i cursori. */
(function () {
  const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a, testo) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (testo != null) e.textContent = testo; return e; };
  const num = id => Number(($(id) || {}).value) || 0, it = (v, d) => v.toFixed(d).replace('.', ',');
  let svg = null, strato = null, cornice = null, presa = null;

  // geometria dal disegno: perno, inclinazione, lunghezza in pixel e spessore del tronco
  function geo() {
    const g = [...svg.children].find(e => e.tagName === 'g' && /^translate\(.*rotate\(/.test(e.getAttribute('transform') || '')); if (!g) return null;
    const n = g.getAttribute('transform').match(/-?[\d.]+(?:e-?\d+)?/g).map(Number), L = num('tgL');
    const fib = [...g.children].filter(e => e.tagName === 'rect' && e.hasAttribute('opacity')).slice(0, 240).map(e => ['x', 'y', 'width', 'height'].map(k => +e.getAttribute(k)));
    if (n.length < 3 || fib.length < 20 || !(L > 0)) return null;
    const x0 = Math.min(...fib.map(f => f[0])), x1 = Math.max(...fib.map(f => f[0] + f[2])) - .5, sotto = Math.max(...fib.map(f => f[1] + f[3]));
    const th = -n[2] * Math.PI / 180;
    return { px: n[0], py: n[1], cs: Math.cos(th), sn: Math.sin(th), x0, len: x1 - x0, sotto, meta: sotto - fib[0][3], L, sb: !!$('tgSbalzo') && $('tgSbalzo').getAttribute('aria-pressed') === 'true' };
  }
  const fuori = (g, u, v) => ({ x: g.px + u * g.cs + v * g.sn, y: g.py - u * g.sn + v * g.cs });   // dall'asse del tronco al disegno
  const sx = (g, m) => g.x0 + m / g.L * g.len;

  function maniglie(g) {
    const l = [];
    if (g.sb) l.push({ k: 'tgR', t: num('tgR') > 0 ? 'T' : '+', nome: num('tgR') > 0 ? 'Appoggio a terra' : 'Aggiungi appoggio a terra', ...fuori(g, Math.max(sx(g, num('tgR')), g.x0 + 12), g.sotto + 12) });
    else { l.push({ k: 'tgA', t: 'A', nome: 'Appoggio A', ...fuori(g, sx(g, num('tgA')), g.sotto + 12) }); l.push({ k: 'tgB', t: 'B', nome: 'Appoggio B', ...fuori(g, sx(g, num('tgB')), g.sotto + 12) }); }
    l.push({ k: 'tgI', t: '↻', nome: 'Inclinazione', ...fuori(g, g.x0 + g.len + 3, g.meta) });
    return l;
  }
  function valore(k) {
    return k === 'tgI' ? 'Inclinazione ' + it(num('tgI'), 0) + '°' : k === 'tgR' ? (num('tgR') > 0 ? 'Appoggio a terra ' + it(num('tgR'), 2) + ' m' : 'Nessun appoggio a terra') : 'Appoggio ' + k.slice(2) + ' ' + it(num(k), 2) + ' m';
  }
  // strato sopra il disegno: il modulo svuota #tgLat a ogni modifica, quindi le maniglie stanno fuori e si spostano soltanto
  // (se sparisse l'elemento sotto il dito, il telefono interromperebbe il trascinamento)
  function disegna() {
    const g = geo(); strato.style.display = g ? '' : 'none'; if (!g) return;
    const a = svg.getBoundingClientRect(), b = cornice.getBoundingClientRect();
    Object.assign(strato.style, { left: a.left - b.left + 'px', top: a.top - b.top + 'px', width: a.width + 'px', height: a.height + 'px' });
    const l = maniglie(g);
    strato.querySelectorAll('[data-man]').forEach(e => {
      const m = l.find(x => x.k === e.dataset.man); e.style.display = m ? '' : 'none'; if (!m) return;
      e.classList.toggle('presa', presa === m.k); e.setAttribute('transform', `translate(${m.x.toFixed(2)} ${m.y.toFixed(2)})`);
      e.querySelector('text').textContent = m.t; e.querySelector('title').textContent = m.nome + ': trascina';
    });
    strato.querySelector('.pm-v').textContent = presa ? valore(presa) : '';
  }
  function scrivi(id, v) { const e = $(id); if (!e) return; const p = Number(e.step) || .05; v = Math.min(Number(e.max), Math.max(Number(e.min), Math.round(v / p) * p)); v = +v.toFixed(2); if (v === Number(e.value)) return; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }
  function punto(e) { const m = strato.getScreenCTM(); if (!m) return null; const p = strato.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(m.inverse()); }
  function vicina(e) { const g = geo(), q = punto(e); return g && q ? maniglie(g).map(m => [Math.hypot(m.x - q.x, m.y - q.y), m.k]).sort((a, b) => a[0] - b[0])[0][1] : null; }   // zone del dito sovrapposte: vince la più vicina
  function muovi(e) {
    const g = geo(), q = punto(e); if (!g || !q) return;
    if (presa === 'tgI') { if (Math.hypot(q.x - g.px, q.y - g.py) > 12) { const a = Math.atan2(g.py - q.y, q.x - g.px) * 180 / Math.PI; scrivi('tgI', a < -90 ? 70 : a); } return; }
    const u = (q.x - g.px) * g.cs - (q.y - g.py) * g.sn; let m = (u - g.x0) / g.len * g.L;
    m = Math.min(g.L, Math.max(0, m));
    const min = Math.max(.1, 20 / g.len * g.L);   // A resta a sinistra di B e le due maniglie non si coprono (più vicini: con i cursori)
    if (presa === 'tgA') m = Math.max(0, Math.min(m, num('tgB') - min));
    if (presa === 'tgB') m = Math.min(g.L, Math.max(m, num('tgA') + min));
    if (presa === 'tgR' && m < .03 * g.L) m = 0;   // riportato alla pianta: nessun appoggio
    scrivi(presa, m);
  }
  function avvia() {
    svg = $('tgLat'); if (!svg || !geo()) return false;
    const st = document.createElement('style');
    st.textContent = '#puma-cornice{position:relative}#puma-strato{position:absolute;pointer-events:none;overflow:visible;margin:0!important;padding:0!important;border:0!important;background:none!important;min-width:0;max-width:none;min-height:0;max-height:none;touch-action:none}#puma-strato *{touch-action:none}.puma-man{pointer-events:auto;cursor:grab;touch-action:none}.puma-man.presa{cursor:grabbing}.puma-man .pm-c{fill:#ffd600;stroke:#1e1e1e;stroke-width:1.5}.puma-man.presa .pm-c{fill:#fff}.puma-man .pm-t{font:700 11px Inter,Arial,sans-serif;fill:#1e1e1e;pointer-events:none;user-select:none;-webkit-user-select:none}.pm-v{font:700 14px Inter,Arial,sans-serif;fill:#ffd600;paint-order:stroke;stroke:#1e1e1e;stroke-width:3px}#puma-aiuto{font-size:12.5px;line-height:1.45;text-align:justify;margin:6px 0;color:var(--text-dim,#aaa)}';
    document.head.appendChild(st);
    cornice = document.createElement('div'); cornice.id = 'puma-cornice'; svg.before(cornice); cornice.appendChild(svg);
    strato = mk('svg', { id: 'puma-strato', viewBox: svg.getAttribute('viewBox') || '0 0 360 300' });
    ['tgR', 'tgA', 'tgB', 'tgI'].forEach(k => {
      const e = mk('g', { 'data-man': k, class: 'puma-man' });
      e.append(mk('title', {}), mk('circle', { r: 20, fill: 'transparent' }), mk('circle', { r: 9.5, class: 'pm-c' }), mk('text', { y: 4, 'text-anchor': 'middle', class: 'pm-t' }));   // cerchio largo: zona per il dito
      e.addEventListener('pointerdown', ev => { if (presa) return; ev.preventDefault(); presa = vicina(ev) || k; try { e.setPointerCapture(ev.pointerId); } catch (x) {} disegna(); });
      e.addEventListener('pointermove', ev => { if (presa) { ev.preventDefault(); muovi(ev); } });
      const fine = () => { if (presa) { presa = null; disegna(); } };
      e.addEventListener('pointerup', fine); e.addEventListener('pointercancel', fine);
      strato.appendChild(e);
    });
    strato.appendChild(mk('text', { x: 180, y: 16, 'text-anchor': 'middle', class: 'pm-v' }));
    cornice.appendChild(strato);
    const p = document.createElement('p'); p.id = 'puma-aiuto';
    p.innerHTML = '👆 <b>Regola sull\'immagine</b>: trascina i cerchi gialli per spostare gli appoggi e <b>↻</b> in punta al tronco per cambiare l\'inclinazione. I cursori seguono da soli.';
    cornice.after(p);
    new MutationObserver(disegna).observe(svg, { childList: true });   // ogni ridisegno del modulo
    if (window.ResizeObserver) new ResizeObserver(disegna).observe(svg);
    disegna(); return true;
  }
  let n = 0; const t = setInterval(() => { if (avvia() || ++n > 100) clearInterval(t); }, 150);
})();
