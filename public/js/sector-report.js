/* Dhan-X sector reports — the browser half.
 *
 * The page arrives fully drawn (scripts/build-sector-reports.js). This makes
 * it interactive: highlight a group, change a chart's measure, sort the
 * scorecard, read a tooltip. Each change redraws only the sections it affects,
 * with the same renderer the build used (sector-report-view.js), so what a
 * visitor sees after a click is exactly what the build would have written.
 * The hub page uses only the country filter at the bottom.
 */
(function () {
  'use strict';
  const V = window.SRView;
  const $ = (id) => document.getElementById(id);

  // ── hub: country filter ──────────────────────────────────────────────────
  const seg = document.querySelector('[data-sr-filter]');
  if (seg) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-region]');
      if (!b) return;
      const region = b.dataset.region;
      seg.querySelectorAll('[data-region]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      document.querySelectorAll('[data-country]').forEach((card) => {
        card.hidden = region !== 'all' && card.dataset.country !== region;
      });
    });
  }

  // ── report ───────────────────────────────────────────────────────────────
  const dataEl = $('srData');
  const app = $('srApp');
  if (!dataEl || !app || !V) return;
  const payload = JSON.parse(dataEl.textContent);
  const rep = payload.report, ctx = payload.ctx || {};
  const st = V.defaultState(rep);

  function set(id, html) { const el = $(id); if (el) el.innerHTML = html; }
  function drawFocus() {
    set('srPills', V.pills(rep, st));
    set('srMap', V.map(rep, st, ctx));
    set('srDonut', V.donut(rep, st));
    set('srGroups', V.groups(rep, st));
    set('srBars', V.bars(rep, st, ctx));
    set('srScatter', V.scatter(rep, st, ctx));
    set('srTable', V.table(rep, st, ctx));
  }
  function setFocus(key) {
    st.focus = st.focus === key || !key ? null : key;
    drawFocus();
  }

  app.addEventListener('click', (e) => {
    const f = e.target.closest('[data-focus]');
    if (f) { setFocus(f.dataset.focus || null); return; }
    const g = e.target.closest('[data-group], [data-lgroup]');
    if (g) { setFocus(g.dataset.group || g.dataset.lgroup); return; }
    const s = e.target.closest('[data-sort]');
    if (s) {
      const k = s.dataset.sort;
      if (st.sortKey === k) st.sortDir = -st.sortDir; else { st.sortKey = k; st.sortDir = -1; }
      set('srTable', V.table(rep, st, ctx));
      const again = app.querySelector('[data-sort="' + k + '"]');
      if (again) again.focus();
    }
  });
  app.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('[data-group]');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setFocus(g.dataset.group); }
  });
  app.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-pick]');
    if (!sel) return;
    st[sel.dataset.pick] = sel.value;
    if (sel.dataset.pick === 'barKey') { set('srBars', V.bars(rep, st, ctx)); set('srGroups', V.groups(rep, st)); }
    else set('srScatter', V.scatter(rep, st, ctx));
    set('srNotes', V.notes(rep, st));
    const again = $(sel.id);
    if (again) again.focus();
  });

  // ── tooltip ──────────────────────────────────────────────────────────────
  const tip = document.createElement('div');
  tip.className = 'sr-tip';
  tip.hidden = true;
  tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);
  function showTip(el, x, y) {
    tip.innerHTML = el.getAttribute('data-tip'); // every value in it was escaped by the renderer
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 10) + 'px';
  }
  function hideTip() { tip.hidden = true; }
  app.addEventListener('mousemove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) showTip(el, e.clientX, e.clientY); else hideTip();
  });
  app.addEventListener('mouseleave', hideTip);
  app.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) { const b = el.getBoundingClientRect(); showTip(el, b.right, b.top); } else hideTip();
  });
  app.addEventListener('focusout', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true });
})();
