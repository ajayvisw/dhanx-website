/* Dhan-X sector reports — the renderer.
 *
 * Pure string building, no DOM: scripts/build-sector-reports.js runs it in
 * Node to write each page complete (so search engines and visitors without
 * JavaScript get every chart and table), and public/js/sector-report.js runs
 * the same functions in the browser to redraw a section when a visitor
 * changes a measure, highlights a group or sorts the scorecard.
 *
 * Calculations and every sentence about the data live in
 * sector-reports-model.js. Charts are inline SVG styled by class
 * (css/sector-reports.css), so colours come from the site's tokens.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sector-reports-model'));
  else root.SRView = factory(root.SRModel);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  const APP = 'https://app.dhan-x.com';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // Fixed format, UTC: the page is built on a server and redrawn in a browser,
  // and the two must print the same date.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) {
    const d = new Date(iso);
    return iso && !isNaN(d) ? d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear() : '—';
  }
  function countryLabel(c) { return c === 'IN' ? 'India' : 'US'; }
  function curWords(cur) { return cur === 'INR' ? 'Indian rupees' : 'US dollars'; }
  function groupIndex(def, key) { const i = def.groups.findIndex((g) => g.key === key); return (i < 0 ? 0 : i) % 8 + 1; }
  function groupLabel(def, key) { return (def.groups.find((g) => g.key === key) || {}).label || ''; }

  /** Where a company links: its public stock page if the site has one, else the app's screener. */
  function stockHref(c, rep, ctx) {
    const pages = (ctx && ctx.stockPages) || {};
    const slug = pages[String(c.symbol || '').toUpperCase()] || pages[String(c.fetched || '').toUpperCase()];
    if (slug) return '/stocks/' + slug;
    return APP + '/stock-screener.html?symbol=' + encodeURIComponent(c.fetched || c.symbol) +
      '&name=' + encodeURIComponent(c.name) + '&currency=' + encodeURIComponent(rep.def.currency || 'USD');
  }
  function linkAttrs(c, rep, ctx) {
    const href = stockHref(c, rep, ctx);
    return 'href="' + esc(href) + '"' + (href.indexOf(APP) === 0 ? ' rel="nofollow"' : '');
  }

  function metricOptions(keys, selected) {
    return keys.map((k) => '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(M.METRICS[k].label) + '</option>').join('');
  }

  function caveat(plural) {
    return '<aside class="sr-caveat" role="note"><span class="sr-caveat-badge">AI</span><div>' +
      '<strong>' + (plural ? 'These reports were' : 'This report was') + ' generated with AI.</strong> An AI model chose the companies, grouped them and wrote the commentary; ' +
      'the figures come from <a href="https://twelvedata.com" rel="noopener" target="_blank">Twelve Data</a> and refresh once a quarter, after results season. ' +
      'Groupings are judgement calls, data can be delayed, incomplete or wrong, and nothing here is investment advice.' +
      '</div></aside>';
  }
  const CAVEAT = caveat(false);

  function companies(rep) { return rep.data.companies.filter((c) => c.metrics); }
  function dimmed(st, c) { return st.focus && c.group !== st.focus; }

  function defaultState(rep) {
    const d = rep.def.defaults || {};
    return { focus: null, barKey: d.bar, xKey: d.x, yKey: d.y, sortKey: 'marketCap', sortDir: -1 };
  }

  // ── header, pills, KPIs, words ───────────────────────────────────────────
  function header(rep) {
    const { def, data } = rep;
    return '<header class="sr-head">' +
      '<div class="sr-eyebrow">' + countryLabel(def.country) + ' sector report</div>' +
      '<h1 class="sr-title">' + esc(def.title) + '</h1>' +
      '<p class="sr-dek">' + esc(def.tagline) + '</p>' +
      '<div class="sr-meta">' + companies(rep).length + ' companies · data as of ' + esc(fmtDate(data.asOf)) +
        ' · next refresh due ' + esc(fmtDate(rep.nextRefresh)) + ' · figures in ' + curWords(def.currency) + '</div>' +
    '</header>';
  }

  function pills(rep, st) {
    const { def } = rep;
    const all = companies(rep);
    const counts = {};
    all.forEach((c) => { counts[c.group] = (counts[c.group] || 0) + 1; });
    return '<button type="button" class="sr-pill" data-focus="" aria-pressed="' + !st.focus + '">All groups <small>' + all.length + '</small></button>' +
      def.groups.map((g) => '<button type="button" class="sr-pill" data-focus="' + esc(g.key) + '" aria-pressed="' + (st.focus === g.key) + '">' +
        '<span class="sr-dot sr-bg-' + groupIndex(def, g.key) + '"></span>' + esc(g.label) + ' <small>' + (counts[g.key] || 0) + '</small></button>').join('');
  }

  function kpis(rep) {
    return M.kpis(rep.def, companies(rep)).map((k) =>
      '<div class="sr-kpi"><div class="sr-kpi-v">' + esc(k.value) + '</div><div class="sr-kpi-l">' + esc(k.label) + '</div><div class="sr-kpi-s">' + esc(k.sub) + '</div></div>').join('');
  }

  function words(rep) {
    const finds = M.findings(rep.def, companies(rep)).map((f) => '<li>' + esc(f) + '</li>').join('');
    return '<div class="sr-panel"><h2 class="sr-h2">What the numbers say</h2><p class="sr-sub">Computed from this quarter’s figures.</p><ul class="sr-findings">' + finds + '</ul></div>' +
      '<div class="sr-panel"><h2 class="sr-h2">How the sector works</h2><p class="sr-sub">Editorial background, written by AI.</p><p class="sr-context">' + esc(rep.def.context) + '</p></div>';
  }

  // ── map illustration ─────────────────────────────────────────────────────
  const ARROW = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 11h14M12 5l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function node(rep, st, ctx, g) {
    const { def } = rep;
    const members = rep.data.companies.filter((c) => c.group === g.key);
    const lends = members.some((c) => c.lends);
    const chips = members.map((c) => '<a class="sr-tick" ' + linkAttrs(c, rep, ctx) + ' title="' + esc(c.name) + '">' + esc(c.display) + '</a>').join('');
    return '<div class="sr-node sr-bt-' + groupIndex(def, g.key) + (st.focus && st.focus !== g.key ? ' is-dim' : '') + '">' +
      '<div class="sr-node-name">' + esc(g.label) + (lends ? ' <span class="sr-lend" title="Carries credit risk">lends</span>' : '') + '</div>' +
      '<div class="sr-node-note">' + esc(g.note || '') + '</div><div class="sr-card-ticks">' + chips + '</div></div>';
  }
  function map(rep, st, ctx) {
    const { def } = rep;
    const gBy = (k) => def.groups.find((g) => g.key === k);
    const m = def.map || { kind: 'grid' };
    let body;
    if (m.kind === 'flow') {
      const cols = [];
      if (m.start) cols.push('<div class="sr-flow-end"><span class="sr-endpoint">' + esc(m.start) + '</span></div>');
      m.steps.forEach((step) => cols.push('<div class="sr-flow-col">' + step.map((k) => gBy(k) ? node(rep, st, ctx, gBy(k)) : '').join('') + '</div>'));
      if (m.end) cols.push('<div class="sr-flow-end"><span class="sr-endpoint">' + esc(m.end) + '</span></div>');
      body = '<div class="sr-flow">' + cols.join('<div class="sr-flow-arrow">' + ARROW + '</div>') + '</div>' +
        (m.below && m.below.length ? '<div class="sr-below sr-mapgrid">' + m.below.map((k) => gBy(k) ? node(rep, st, ctx, gBy(k)) : '').join('') + '</div>' : '');
    } else {
      body = '<div class="sr-mapgrid">' + def.groups.map((g) => node(rep, st, ctx, g)).join('') + '</div>';
    }
    const anyLends = rep.data.companies.some((c) => c.lends);
    return '<h2 class="sr-h2">' + (m.kind === 'flow' ? 'How the money moves' : 'Who’s who') + '</h2>' +
      '<p class="sr-sub">' + (m.kind === 'flow' ? 'Each group in the order money flows through it. ' : 'The groups this report compares. ') + 'Click a ticker to see the company.</p>' +
      body + (anyLends ? '<p class="sr-legend-note"><span class="sr-lend">lends</span> = the group lends money on its own books, so it carries credit risk.</p>' : '');
  }

  // ── donut: market value by group ─────────────────────────────────────────
  function donut(rep, st) {
    const { def } = rep;
    const gs = M.groupStats(companies(rep), def.groups, null).filter((g) => g.cap > 0).sort((a, b) => b.cap - a.cap);
    const total = gs.reduce((s, g) => s + g.cap, 0);
    const arcs = M.donutArcs(gs.map((g) => g.cap), 130, 130, 124, 78);
    const slices = arcs.map((a, i) => {
      const g = gs[i];
      return '<path class="sr-slice sr-fill-' + groupIndex(def, g.key) + (st.focus && st.focus !== g.key ? ' is-dim' : '') + '" d="' + a.d + '" data-group="' + esc(g.key) + '" ' +
        'data-tip="' + esc('<b>' + esc(g.label) + '</b><br>' + esc(M.fmtMoney(g.cap, def.currency)) + ' · ' + (a.share * 100).toFixed(1) + '% of the total<br>' + esc(g.tickers.join(', '))) + '" tabindex="0" role="button" aria-label="' + esc(g.label + ', ' + (a.share * 100).toFixed(1) + ' percent') + '"></path>';
    }).join('');
    const focusG = st.focus && gs.find((g) => g.key === st.focus);
    const centre = focusG ? [M.fmtMoney(focusG.cap, def.currency), (focusG.share * 100).toFixed(1) + '% · ' + focusG.label] : [M.fmtMoney(total, def.currency), 'combined value'];
    const legend = gs.map((g) =>
      '<button type="button" data-lgroup="' + esc(g.key) + '" aria-pressed="' + (st.focus === g.key) + '">' +
      '<span class="sr-dot sr-bg-' + groupIndex(def, g.key) + '"></span><span class="sr-l-name">' + esc(g.label) + '</span>' +
      '<span class="sr-l-share">' + (g.share * 100).toFixed(1) + '%</span><span class="sr-l-val">' + esc(M.fmtMoney(g.cap, def.currency)) + '</span>' +
      '<span class="sr-l-ticks">' + esc(g.tickers.join(' · ')) + '</span></button>').join('');
    const big = gs[0];
    return '<h2 class="sr-h2">Who is worth what</h2>' +
      '<p class="sr-sub">' + (big ? 'Largest group: ' + esc(big.label) + ', with ' + Math.round(big.share * 100) + '% of the combined market value. ' : '') + 'Click a slice to highlight a group.</p>' +
      '<div class="sr-donut-wrap"><svg class="sr-svg" viewBox="0 0 260 260" role="img" aria-label="Market value by group">' + slices +
      '<text x="130" y="128" text-anchor="middle" class="sr-t-ink" font-size="24" font-weight="700">' + esc(centre[0]) + '</text>' +
      '<text x="130" y="150" text-anchor="middle" class="sr-t-muted" font-size="11.5">' + esc(centre[1]) + '</text></svg>' +
      '<div class="sr-legend">' + legend + '</div></div>';
  }

  // ── group medians, small multiples ───────────────────────────────────────
  function groups(rep, st) {
    const { def } = rep;
    const all = companies(rep);
    const pool = [st.barKey, def.defaults.bar, 'change52w', 'opMargin', 'revGrowth', 'fpe', 'pe', 'ps', 'divYield', 'roe'];
    const keys = [];
    pool.forEach((k) => { if (k && M.METRICS[k] && keys.indexOf(k) < 0 && M.availableMetrics(all, [k], 0.4).length) keys.push(k); });
    const blocks = keys.slice(0, 3).map((k) => {
      const gs = M.groupStats(all, def.groups, k).filter((g) => M.isNum(g.median));
      const vals = gs.map((g) => g.median);
      const lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals));
      const span = (hi - lo) || 1;
      const zero = (0 - lo) / span * 100;
      return '<div class="sr-mini"><h3>' + esc(M.METRICS[k].label) + ', median</h3>' + gs.sort((a, b) => b.median - a.median).map((g) => {
        const v = g.median, x = (v - lo) / span * 100;
        const leftP = Math.min(x, zero), w = Math.max(0.8, Math.abs(x - zero));
        return '<div class="sr-mini-row' + (st.focus && st.focus !== g.key ? ' is-dim' : '') + '">' +
          '<span class="sr-mini-name" title="' + esc(g.label) + '">' + esc(g.label) + '</span>' +
          '<span class="sr-mini-track">' + (lo < 0 ? '<span class="sr-mini-zero" style="left:' + zero.toFixed(1) + '%"></span>' : '') +
          '<span class="sr-mini-bar sr-bg-' + groupIndex(def, g.key) + '" style="left:' + leftP.toFixed(1) + '%;width:' + w.toFixed(1) + '%"></span></span>' +
          '<span class="sr-mini-val">' + esc(M.fmt(k, v, def.currency)) + '</span></div>';
      }).join('') + '</div>';
    }).join('');
    return '<h2 class="sr-h2">How the groups compare</h2><p class="sr-sub">The middle company in each group, so one outlier can’t skew it.</p><div class="sr-mini-grid">' + blocks + '</div>';
  }

  // ── ranked bars ──────────────────────────────────────────────────────────
  const BAR_KEYS = ['opMargin', 'grossMargin', 'netMargin', 'fcfMargin', 'rule40', 'revGrowth', 'earnGrowth', 'roe', 'roa', 'divYield', 'payout', 'change52w', 'pe', 'fpe', 'ps', 'pb', 'evEbitda', 'beta', 'debtEquity'];
  function bars(rep, st, ctx) {
    const { def } = rep;
    const all = companies(rep);
    const keys = M.availableMetrics(all, BAR_KEYS, 0.4);
    if (keys.indexOf(st.barKey) < 0) st.barKey = keys[0];
    const key = st.barKey;
    if (!key) return '';
    const rows = all.filter((c) => M.val(c, key) != null).sort((a, b) => M.val(b, key) - M.val(a, key));
    const vals = rows.map((c) => M.val(c, key));
    const meta = M.METRICS[key];
    const lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals), meta.ref || 0);
    const W = 960, left = 190, right = 80, rowH = 26, top = 30;
    const X = M.scale(lo, hi, left, W - right, false);
    const H = top + rows.length * rowH + 16;
    const med = M.median(vals);
    const zero = X(0);
    const body = rows.map((c, i) => {
      const v = M.val(c, key), y = top + i * rowH;
      const x0 = Math.min(X(v), zero), w = Math.max(1, Math.abs(X(v) - zero));
      const lx = v >= 0 ? X(v) + 6 : X(v) - 6, anchor = v >= 0 ? 'start' : 'end';
      const tipText = '<b>' + esc(c.name) + '</b> (' + esc(c.display) + ')<br>' + esc(meta.label) + ': ' + esc(M.fmt(key, v, def.currency)) + '<br>' + esc(groupLabel(def, c.group));
      return '<a class="sr-mark' + (dimmed(st, c) ? ' is-dim' : '') + '" ' + linkAttrs(c, rep, ctx) + ' data-tip="' + esc(tipText) + '">' +
        '<text x="' + (left - 10) + '" y="' + (y + 17) + '" text-anchor="end" class="sr-t-body" font-size="13">' + esc(c.name.length > 24 ? c.name.slice(0, 23) + '…' : c.name) + '</text>' +
        '<rect class="sr-bar sr-fill-' + groupIndex(def, c.group) + '" x="' + x0.toFixed(1) + '" y="' + (y + 5) + '" width="' + w.toFixed(1) + '" height="17" rx="3"></rect>' +
        '<text x="' + lx.toFixed(1) + '" y="' + (y + 17) + '" text-anchor="' + anchor + '" class="sr-t-ink sr-t-mono" font-size="12.5">' + esc(M.fmt(key, v, def.currency)) + '</text></a>';
    }).join('');
    const refs = [];
    if (lo < 0) refs.push('<line class="sr-axis-line" x1="' + zero + '" x2="' + zero + '" y1="' + (top - 4) + '" y2="' + (H - 12) + '"></line>');
    if (M.isNum(med)) refs.push('<line class="sr-ref-line" x1="' + X(med) + '" x2="' + X(med) + '" y1="' + (top - 8) + '" y2="' + (H - 12) + '"></line>' +
      '<text x="' + X(med) + '" y="' + (top - 12) + '" text-anchor="middle" class="sr-t-muted" font-size="11">median ' + esc(M.fmt(key, med, def.currency)) + '</text>');
    if (meta.ref) refs.push('<line class="sr-axis-line" stroke-dasharray="2 3" x1="' + X(meta.ref) + '" x2="' + X(meta.ref) + '" y1="' + (top - 4) + '" y2="' + (H - 12) + '"></line>' +
      '<text x="' + (X(meta.ref) + 4) + '" y="' + (H - 2) + '" class="sr-t-muted" font-size="11">' + meta.ref + ' = the bar to clear</text>');
    return '<div class="sr-chart-head"><div><h2 class="sr-h2">Company ranking</h2>' +
      '<p class="sr-sub">' + (rows.length ? esc(rows[0].name) + ' leads on ' + esc(meta.short.toLowerCase()) + ' at ' + esc(M.fmt(key, M.val(rows[0], key), def.currency)) + '. ' : '') + 'Dashed line: the median.</p></div>' +
      '<div class="sr-controls"><label for="srBarKey">Measure</label><select class="sr-select" id="srBarKey" data-pick="barKey">' + metricOptions(keys, key) + '</select></div></div>' +
      '<div class="sr-scroll"><svg class="sr-svg sr-svg-wide" viewBox="0 0 ' + W + ' ' + (H + 4) + '" role="img" aria-label="' + esc(meta.label + ' by company') + '">' + refs.join('') + body + '</svg></div>';
  }

  // ── scatter / bubble ─────────────────────────────────────────────────────
  const AXIS_KEYS = ['opMargin', 'grossMargin', 'netMargin', 'fcfMargin', 'revGrowth', 'roe', 'roa', 'rule40', 'divYield', 'change52w', 'pe', 'fpe', 'ps', 'pb', 'evEbitda', 'beta', 'debtEquity'];
  function legendRow(def) {
    return '<div class="sr-keyrow" aria-hidden="true">' + def.groups.map((g) =>
      '<span><span class="sr-dot sr-bg-' + groupIndex(def, g.key) + '"></span>' + esc(g.label) + '</span>').join('') + '</div>';
  }
  function scatter(rep, st, ctx) {
    const { def } = rep;
    const all = companies(rep);
    const keys = M.availableMetrics(all, AXIS_KEYS, 0.4);
    if (keys.indexOf(st.xKey) < 0) st.xKey = keys[0];
    if (keys.indexOf(st.yKey) < 0) st.yKey = keys[1] || keys[0];
    const xk = st.xKey, yk = st.yKey;
    if (!xk || !yk) return '';
    const pts = all.filter((c) => M.val(c, xk) != null && M.val(c, yk) != null);
    const W = 720, H = 440, L = 70, R = 700, T = 24, B = 380;
    let svg = '';
    if (pts.length >= 2) {
      const xs = pts.map((c) => M.val(c, xk)), ys = pts.map((c) => M.val(c, yk));
      // Log only for multiples (P/E, P/S…), where one outlier would squash the rest.
      const xLog = M.METRICS[xk].kind === 'x' && M.wantsLog(xs), yLog = M.METRICS[yk].kind === 'x' && M.wantsLog(ys);
      const pad = (lo, hi, log) => log ? [lo / 1.25, hi * 1.25] : [lo - (hi - lo) * 0.08 - (hi === lo ? 1 : 0), hi + (hi - lo) * 0.08 + (hi === lo ? 1 : 0)];
      const [x0, x1] = pad(Math.min.apply(null, xs), Math.max.apply(null, xs), xLog);
      const [y0, y1] = pad(Math.min.apply(null, ys), Math.max.apply(null, ys), yLog);
      const X = M.scale(x0, x1, L, R, xLog), Y = M.scale(y0, y1, B, T, yLog);
      const xt = xLog ? M.logTicks(x0, x1) : M.linearTicks(x0, x1, 6).filter((t) => t >= x0 && t <= x1);
      const yt = yLog ? M.logTicks(y0, y1) : M.linearTicks(y0, y1, 5).filter((t) => t >= y0 && t <= y1);
      svg += yt.map((t) => '<line class="sr-grid-line" x1="' + L + '" x2="' + R + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '"></line>' +
        '<text x="' + (L - 8) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" class="sr-t-muted sr-t-mono" font-size="11">' + esc(M.fmt(yk, t)) + '</text>').join('');
      svg += xt.map((t) => '<text x="' + X(t).toFixed(1) + '" y="' + (B + 18) + '" text-anchor="middle" class="sr-t-muted sr-t-mono" font-size="11">' + esc(M.fmt(xk, t)) + '</text>').join('');
      svg += '<line class="sr-axis-line" x1="' + L + '" x2="' + R + '" y1="' + B + '" y2="' + B + '"></line>';
      if (!xLog && x0 < 0 && x1 > 0) svg += '<line class="sr-axis-line" x1="' + X(0) + '" x2="' + X(0) + '" y1="' + T + '" y2="' + B + '"></line>';
      if (!yLog && y0 < 0 && y1 > 0) svg += '<line class="sr-axis-line" x1="' + L + '" x2="' + R + '" y1="' + Y(0) + '" y2="' + Y(0) + '"></line>';
      const mx = M.median(xs), my = M.median(ys);
      svg += '<line class="sr-ref-line" x1="' + X(mx).toFixed(1) + '" x2="' + X(mx).toFixed(1) + '" y1="' + T + '" y2="' + B + '"></line>' +
        '<line class="sr-ref-line" x1="' + L + '" x2="' + R + '" y1="' + Y(my).toFixed(1) + '" y2="' + Y(my).toFixed(1) + '"></line>';
      svg += '<text x="' + R + '" y="' + (B + 38) + '" text-anchor="end" class="sr-t-muted" font-size="11.5">' + esc(M.METRICS[xk].label) + (xLog ? ' (log scale)' : '') + ' →</text>' +
        '<text x="' + (L + 6) + '" y="' + (T + 2) + '" class="sr-t-muted" font-size="11.5">↑ ' + esc(M.METRICS[yk].label) + (yLog ? ' (log scale)' : '') + '</text>';
      const maxCap = Math.max.apply(null, pts.map((c) => M.val(c, 'marketCap') || 0)) || 1;
      const rad = (c) => 5 + Math.sqrt((M.val(c, 'marketCap') || 0) / maxCap) * 26;
      const order = pts.slice().sort((a, b) => (M.val(b, 'marketCap') || 0) - (M.val(a, 'marketCap') || 0));
      // Labels: try right, left, above, below; skip if all collide (hover still names it).
      const boxes = [];
      const hit = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y) || b.x < L || b.x + b.w > W - 4 || b.y < T - 10 || b.y + b.h > B;
      svg += order.map((c) => {
        const cx = X(M.val(c, xk)), cy = Y(M.val(c, yk)), r = rad(c);
        const w = c.display.length * 7 + 4, h = 13;
        const tries = [[cx + r + 4, cy - 7], [cx - r - 4 - w, cy - 7], [cx - w / 2, cy - r - 16], [cx - w / 2, cy + r + 3]];
        let lab = '';
        for (const t of tries) {
          const b = { x: t[0], y: t[1], w, h };
          if (!hit(b)) { boxes.push(b); lab = '<text x="' + (b.x + 2).toFixed(1) + '" y="' + (b.y + 11).toFixed(1) + '" class="sr-t-ink" font-size="11.5" font-weight="600">' + esc(c.display) + '</text>'; break; }
        }
        const tipText = '<b>' + esc(c.name) + '</b> (' + esc(c.display) + ')<br>' + esc(M.METRICS[xk].short) + ': ' + esc(M.fmt(xk, M.val(c, xk), def.currency)) +
          '<br>' + esc(M.METRICS[yk].short) + ': ' + esc(M.fmt(yk, M.val(c, yk), def.currency)) + '<br>Market value: ' + esc(M.fmtMoney(M.val(c, 'marketCap'), def.currency));
        return '<a class="sr-mark' + (dimmed(st, c) ? ' is-dim' : '') + '" ' + linkAttrs(c, rep, ctx) + ' data-tip="' + esc(tipText) + '">' +
          '<circle class="sr-bubble sr-fill-' + groupIndex(def, c.group) + '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '"></circle>' + lab + '</a>';
      }).join('');
    } else {
      svg = '<text x="360" y="200" text-anchor="middle" class="sr-t-muted" font-size="13">Not enough companies have both of these figures.</text>';
    }
    return '<div class="sr-chart-head"><div><h2 class="sr-h2">Compare any two measures</h2>' +
      '<p class="sr-sub">Bubble size is market value; dashed lines mark the medians, so each quarter of the chart reads as above or below typical on both. Change the axes to ask a different question.</p></div>' +
      '<div class="sr-controls"><label for="srX">Across</label><select class="sr-select" id="srX" data-pick="xKey">' + metricOptions(keys, xk) + '</select>' +
      '<label for="srY">Up</label><select class="sr-select" id="srY" data-pick="yKey">' + metricOptions(keys, yk) + '</select></div></div>' +
      '<div class="sr-scroll"><svg class="sr-svg sr-svg-wide" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(M.METRICS[xk].label + ' against ' + M.METRICS[yk].label) + '">' + svg + '</svg></div>' + legendRow(def);
  }

  // ── heatmap scorecard ────────────────────────────────────────────────────
  function table(rep, st, ctx) {
    const { def, data } = rep;
    const all = companies(rep);
    const cols = def.columns.filter((k) => M.METRICS[k] && M.availableMetrics(all, [k], 0.25).length);
    const rows = data.companies.filter((c) => !st.focus || c.group === st.focus).slice().sort((a, b) => {
      const va = M.val(a, st.sortKey), vb = M.val(b, st.sortKey);
      if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
      return (va - vb) * st.sortDir;
    });
    const head = '<tr><th scope="col"><span class="sr-th">Company</span></th>' + cols.map((k) => {
      const on = st.sortKey === k;
      return '<th scope="col" aria-sort="' + (on ? (st.sortDir < 0 ? 'descending' : 'ascending') : 'none') + '"><button type="button" data-sort="' + k + '" title="' + esc(M.METRICS[k].label) + '">' +
        esc(M.METRICS[k].short) + (on ? (st.sortDir < 0 ? ' ↓' : ' ↑') : '') + '</button></th>';
    }).join('') + '</tr>';
    const body = rows.map((c) => {
      const cells = cols.map((k) => {
        const v = M.val(c, k);
        if (v == null) return '<td><span class="sr-cell is-na">—</span></td>';
        const h = M.heat(all, k, v);
        // Strength buckets (0–5) map to classes, so no colour is written inline.
        const cls = h.tone ? ' is-' + h.tone + ' sr-heat' + Math.max(1, Math.round(h.strength * 5)) : '';
        return '<td><span class="sr-cell' + cls + '">' + esc(M.fmt(k, v, def.currency)) + '</span></td>';
      }).join('');
      return '<tr><th scope="row"><a class="sr-co" ' + linkAttrs(c, rep, ctx) + '><span class="sr-dot sr-bg-' + groupIndex(def, c.group) + '"></span>' +
        '<span><span class="sr-co-name">' + esc(c.name) + '</span> <span class="sr-co-sym">' + esc(c.display) + '</span>' +
        (c.stale ? ' <span class="sr-stale" title="Twelve Data did not return figures this quarter; these are last quarter’s">last quarter</span>' : '') +
        (!c.metrics ? ' <span class="sr-stale">no data</span>' : '') + '</span></a></th>' + cells + '</tr>';
    }).join('');
    return '<h2 class="sr-h2">Scorecard</h2><p class="sr-sub">Every company, every measure. Greener is stronger within this sector, red is negative; size and valuation are left uncoloured. Click a column to sort it.</p>' +
      '<div class="sr-table-box"><table class="sr-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  // ── notes ────────────────────────────────────────────────────────────────
  function definitionExtra(k) {
    if (k === 'rule40') return '. Software investors look for 40 or more.';
    if (k === 'roe') return '. Very high values can reflect buybacks shrinking equity rather than extra profit.';
    if (k === 'fcfMargin') return ': operating cash flow minus capital spending, over revenue.';
    if (k === 'debtEquity') return ', in percent (100% = as much debt as equity).';
    if (k === 'revGrowth') return '. One quarter can be lumpy; read with the margins.';
    return '';
  }
  function notes(rep, st) {
    const { def, data } = rep;
    const missing = data.companies.filter((c) => !c.metrics).map((c) => c.name);
    const stale = data.companies.filter((c) => c.stale).map((c) => c.name);
    const foreign = data.companies.filter((c) => c.foreign).map((c) => c.name);
    const used = [];
    [st.barKey, st.xKey, st.yKey].concat(def.columns).forEach((k) => { if (k && M.METRICS[k] && used.indexOf(k) < 0) used.push(k); });
    const defs = used.map((k) => '<dt>' + esc(M.METRICS[k].short) + '</dt><dd>' + esc(M.METRICS[k].label) + definitionExtra(k) + '</dd>').join('');
    return '<h2 class="sr-h3">About this report</h2>' +
      '<p>Generated with AI from Twelve Data figures as of ' + esc(fmtDate(data.asOf)) + '. The company list, the groups and the “How the sector works” text are an AI model’s editorial choices; the findings are computed from the figures. ' +
      'Figures are trailing twelve months unless stated, in ' + curWords(def.currency) + '. The report refreshes after each results season; the next refresh is due ' + esc(fmtDate(rep.nextRefresh)) + '.</p>' +
      '<ul>' +
        (missing.length ? '<li>No figures from Twelve Data for: ' + esc(missing.join(', ')) + '. They appear in the lists but not the charts.</li>' : '') +
        (stale.length ? '<li>Showing last quarter’s figures for: ' + esc(stale.join(', ')) + ' (this quarter’s fetch failed).</li>' : '') +
        (foreign.length ? '<li>' + esc(foreign.join(', ')) + ' report in a currency other than the one they trade in, so no free-cash-flow margin is shown for them.</li>' : '') +
        (def.country === 'IN' ? '<li>Twelve Data’s coverage of Indian fundamentals is thinner than its US coverage, so some cells are empty.</li>' : '') +
      '</ul><dl>' + defs + '</dl>';
  }

  /** The whole report body. Section ids are what the browser script redraws. */
  function report(rep, st, ctx) {
    return header(rep) + CAVEAT +
      '<div class="sr-pills" id="srPills" role="group" aria-label="Highlight a group">' + pills(rep, st) + '</div>' +
      '<section class="sr-kpis" aria-label="Headline numbers">' + kpis(rep) + '</section>' +
      '<section class="sr-row2">' + words(rep) + '</section>' +
      '<section class="sr-panel" id="srMap">' + map(rep, st, ctx) + '</section>' +
      '<section class="sr-row2"><div class="sr-panel" id="srDonut">' + donut(rep, st) + '</div><div class="sr-panel" id="srGroups">' + groups(rep, st) + '</div></section>' +
      '<section class="sr-panel" id="srBars">' + bars(rep, st, ctx) + '</section>' +
      '<section class="sr-panel" id="srScatter">' + scatter(rep, st, ctx) + '</section>' +
      '<section class="sr-panel" id="srTable">' + table(rep, st, ctx) + '</section>' +
      '<section class="sr-panel sr-notes" id="srNotes">' + notes(rep, st) + '</section>';
  }

  return {
    esc, fmtDate, countryLabel, curWords, groupIndex, stockHref, CAVEAT, caveat, companies, defaultState,
    pills, map, donut, groups, bars, scatter, table, notes, report
  };
});
