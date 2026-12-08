/* Dhan-X — sector reports (dhan-x.com/sector-reports/): the pure half.
 *
 * Formatting, group statistics, chart geometry and the computed findings.
 * No DOM, no network: scripts/build-sector-reports.js and
 * scripts/test-sector-reports.js require this file directly, and the browser
 * loads it beside sector-report-view.js.
 * Every sentence the page writes about the data is built here from the data,
 * so the words can never disagree with the figures.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SRModel = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // better: 'high' | 'low' | null (null = a valuation or size, not coloured)
  const METRICS = {
    marketCap:   { label: 'Market value', short: 'Value', kind: 'money', better: null },
    revenue:     { label: 'Revenue, last 12 months', short: 'Revenue', kind: 'money', better: null },
    grossMargin: { label: 'Gross margin', short: 'Gross margin', kind: 'pct', better: 'high' },
    opMargin:    { label: 'Operating margin', short: 'Op. margin', kind: 'pct', better: 'high' },
    netMargin:   { label: 'Net margin', short: 'Net margin', kind: 'pct', better: 'high' },
    fcfMargin:   { label: 'Free-cash-flow margin', short: 'FCF margin', kind: 'pct', better: 'high' },
    roe:         { label: 'Return on equity', short: 'ROE', kind: 'pct', better: 'high' },
    roa:         { label: 'Return on assets', short: 'ROA', kind: 'pct', better: 'high' },
    revGrowth:   { label: 'Revenue growth, latest quarter vs a year earlier', short: 'Rev. growth', kind: 'pct', better: 'high' },
    earnGrowth:  { label: 'Earnings growth, latest quarter vs a year earlier', short: 'EPS growth', kind: 'pct', better: 'high' },
    pe:          { label: 'Price / earnings (trailing)', short: 'P/E', kind: 'x', better: null },
    fpe:         { label: 'Price / expected earnings (forward P/E)', short: 'Fwd P/E', kind: 'x', better: null },
    ps:          { label: 'Price / sales', short: 'P/S', kind: 'x', better: null },
    pb:          { label: 'Price / book value', short: 'P/B', kind: 'x', better: null },
    evEbitda:    { label: 'Enterprise value / EBITDA', short: 'EV/EBITDA', kind: 'x', better: null },
    divYield:    { label: 'Dividend yield', short: 'Div. yield', kind: 'pct', better: 'high' },
    payout:      { label: 'Dividend payout ratio', short: 'Payout', kind: 'pct', better: null },
    change52w:   { label: 'Share price change, last 12 months', short: '1-yr price', kind: 'pct', better: 'high', signed: true },
    beta:        { label: 'Beta (swing vs the market)', short: 'Beta', kind: 'num', better: null },
    debtEquity:  { label: 'Debt / equity', short: 'Debt/equity', kind: 'pct', better: 'low' },
    rule40:      { label: 'Rule of 40 (growth + FCF margin)', short: 'Rule of 40', kind: 'pts', better: 'high', ref: 40 }
  };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function val(c, key) { return c && c.metrics && isNum(c.metrics[key]) ? c.metrics[key] : null; }

  // ── Formatting ─────────────────────────────────────────────────────────────
  function fmtMoney(v, currency) {
    if (!isNum(v)) return '—';
    const neg = v < 0 ? '-' : ''; const a = Math.abs(v);
    if (currency === 'INR') {
      if (a >= 1e12) return neg + '₹' + (a / 1e12).toFixed(2) + ' L Cr';
      if (a >= 1e7) return neg + '₹' + Math.round(a / 1e7).toLocaleString('en-IN') + ' Cr';
      return neg + '₹' + Math.round(a).toLocaleString('en-IN');
    }
    if (a >= 1e12) return neg + '$' + (a / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return neg + '$' + (a >= 1e11 ? Math.round(a / 1e9) : (a / 1e9).toFixed(1)) + 'B';
    if (a >= 1e6) return neg + '$' + Math.round(a / 1e6) + 'M';
    return neg + '$' + Math.round(a).toLocaleString('en-US');
  }

  function fmt(key, v, currency) {
    if (!isNum(v)) return '—';
    const m = METRICS[key] || { kind: 'num' };
    if (m.kind === 'money') return fmtMoney(v, currency);
    if (m.kind === 'pct') return (m.signed && v > 0 ? '+' : '') + (Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(1)) + '%';
    if (m.kind === 'x') return (v >= 100 ? Math.round(v) : v.toFixed(1)) + '×';
    if (m.kind === 'pts') return v.toFixed(0);
    return v.toFixed(2);
  }

  // ── Statistics ─────────────────────────────────────────────────────────────
  function median(arr) {
    const a = arr.filter(isNum).slice().sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /** Metrics that at least `minShare` of companies have. */
  function availableMetrics(companies, keys, minShare) {
    const n = companies.length || 1;
    return keys.filter(k => companies.filter(c => val(c, k) != null).length / n >= (minShare == null ? 0.5 : minShare));
  }

  /** Per group: total market value, share, count, median of `key`. */
  function groupStats(companies, groups, key) {
    const total = companies.reduce((s, c) => s + (val(c, 'marketCap') || 0), 0);
    return groups.map(g => {
      const members = companies.filter(c => c.group === g.key);
      const cap = members.reduce((s, c) => s + (val(c, 'marketCap') || 0), 0);
      return {
        key: g.key, label: g.label, count: members.length, cap,
        share: total ? cap / total : 0,
        median: key ? median(members.map(c => val(c, key))) : null,
        tickers: members.map(c => c.display)
      };
    });
  }

  /**
   * Cell colour for a heatmap: tone 'good' | 'bad' | null and strength 0..1,
   * ranked within this report so each sector is judged on its own scale (a
   * bank's 1.5% return on assets is good; a software company's would not be).
   * Negative values of a 'high is better' metric are always 'bad'.
   */
  function heat(companies, key, v) {
    const m = METRICS[key];
    if (!m || !m.better || !isNum(v)) return { tone: null, strength: 0 };
    if (m.better === 'high' && v < 0) {
      const negs = companies.map(c => val(c, key)).filter(x => isNum(x) && x < 0);
      const worst = Math.min.apply(null, negs);
      return { tone: 'bad', strength: worst < 0 ? Math.max(0.35, v / worst) : 0.5 };
    }
    const vals = companies.map(c => val(c, key)).filter(x => isNum(x) && (m.better === 'low' || x >= 0)).sort((a, b) => a - b);
    if (vals.length < 2) return { tone: 'good', strength: 0.5 };
    let rank = vals.indexOf(v); if (rank < 0) rank = 0;
    let s = rank / (vals.length - 1);
    if (m.better === 'low') s = 1 - s;
    return { tone: 'good', strength: s };
  }

  // ── Chart geometry ─────────────────────────────────────────────────────────
  function niceStep(span, count) {
    const raw = span / Math.max(1, count);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  /** Linear ticks covering [lo, hi], always including 0 when the range spans it. */
  function linearTicks(lo, hi, count) {
    if (!isNum(lo) || !isNum(hi)) return [0];
    if (lo === hi) { lo -= 1; hi += 1; }
    const step = niceStep(hi - lo, count || 5);
    const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
    const out = [];
    for (let t = start; t <= end + step / 2; t += step) out.push(Math.round(t * 1e6) / 1e6);
    return out;
  }
  /** Log ticks (1, 2, 5 × 10^n) covering [lo, hi], lo > 0. */
  function logTicks(lo, hi) {
    const out = [];
    const e0 = Math.floor(Math.log10(lo)), e1 = Math.ceil(Math.log10(hi));
    for (let e = e0; e <= e1; e++) for (const m of [1, 2, 5]) {
      const t = m * Math.pow(10, e);
      if (t >= lo / 1.0001 && t <= hi * 1.0001) out.push(Math.round(t * 1e6) / 1e6);
    }
    return out;
  }
  /** Should values on this axis use a log scale? Only all-positive, wide ranges. */
  function wantsLog(values) {
    const v = values.filter(isNum);
    if (!v.length || v.some(x => x <= 0)) return false;
    return Math.max.apply(null, v) / Math.min.apply(null, v) >= 15;
  }
  function scale(lo, hi, a, b, log) {
    if (log) {
      const L0 = Math.log(lo), L1 = Math.log(hi);
      return v => a + (Math.log(Math.max(v, lo)) - L0) / ((L1 - L0) || 1) * (b - a);
    }
    return v => a + (v - lo) / ((hi - lo) || 1) * (b - a);
  }

  /** Donut segments as SVG path strings, starting at 12 o'clock, clockwise. */
  function donutArcs(values, cx, cy, R, r, gap) {
    const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    if (!total) return [];
    gap = gap == null ? 0.006 : gap;
    let a = -Math.PI / 2;
    const pt = (rad, ang) => (cx + rad * Math.cos(ang)).toFixed(2) + ' ' + (cy + rad * Math.sin(ang)).toFixed(2);
    return values.map(v => {
      const share = v > 0 ? v / total : 0;
      const a0 = a, a1 = a + share * 2 * Math.PI; a = a1;
      if (share >= 0.9999) {
        return { share, d: 'M' + pt(R, -Math.PI / 2) + 'A' + R + ' ' + R + ' 0 1 1 ' + pt(R, Math.PI * 1.4999) + 'Z M' + pt(r, -Math.PI / 2) + 'A' + r + ' ' + r + ' 0 1 0 ' + pt(r, Math.PI * 1.4999) + 'Z' };
      }
      const b0 = a0 + gap / 2, b1 = Math.max(b0 + 0.001, a1 - gap / 2);
      const big = b1 - b0 > Math.PI ? 1 : 0;
      return { share, d: 'M' + pt(R, b0) + 'A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + pt(R, b1) + 'L' + pt(r, b1) + 'A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + pt(r, b0) + 'Z' };
    });
  }

  // ── Words from data ────────────────────────────────────────────────────────
  function extremes(companies, key) {
    const have = companies.filter(c => val(c, key) != null).sort((a, b) => val(b, key) - val(a, key));
    return have.length ? { top: have[0], bottom: have[have.length - 1], n: have.length } : null;
  }

  /** Four headline tiles: { value, label, sub }. */
  function kpis(def, companies) {
    const cur = def.currency;
    const out = [];
    const caps = companies.filter(c => val(c, 'marketCap') != null);
    const total = caps.reduce((s, c) => s + val(c, 'marketCap'), 0);
    if (caps.length) {
      out.push({ value: fmtMoney(total, cur), label: 'Combined market value', sub: caps.length + ' companies' });
      const big = caps.slice().sort((a, b) => val(b, 'marketCap') - val(a, 'marketCap'))[0];
      out.push({ value: Math.round(val(big, 'marketCap') / total * 100) + '%', label: big.name + "'s share", sub: 'largest of the ' + caps.length + ' by market value' });
    }
    const key = def.defaults && def.defaults.bar;
    const e = key && extremes(companies, key);
    if (e) out.push({ value: fmt(key, val(e.top, key), cur), label: e.top.name + ' leads on ' + (METRICS[key] ? METRICS[key].short.toLowerCase() : key), sub: 'report median ' + fmt(key, median(companies.map(c => val(c, key))), cur) });
    const ch = extremes(companies, 'change52w');
    if (ch && key !== 'change52w') out.push({ value: fmt('change52w', median(companies.map(c => val(c, 'change52w'))), cur), label: 'Median 1-year share price move', sub: 'best: ' + ch.top.display + ' ' + fmt('change52w', val(ch.top, 'change52w'), cur) });
    else if (ch) out.push({ value: fmt('change52w', val(ch.bottom, 'change52w'), cur), label: ch.bottom.name + ' fell the most', sub: 'over the last 12 months' });
    return out.slice(0, 4);
  }

  /** Short findings, each a sentence computed from the figures. */
  function findings(def, companies) {
    const cur = def.currency;
    const out = [];
    const gs = groupStats(companies, def.groups, def.defaults && def.defaults.bar).filter(g => g.count);
    const total = gs.reduce((s, g) => s + g.cap, 0);
    const bySize = gs.slice().sort((a, b) => b.cap - a.cap);
    if (bySize.length > 1 && total) {
      out.push(bySize[0].label + ': ' + Math.round(bySize[0].share * 100) + '% of the combined ' + fmtMoney(total, cur) + ' market value, from ' + bySize[0].count + ' of ' + companies.length + ' companies.');
    }
    const key = def.defaults && def.defaults.bar;
    const m = METRICS[key];
    if (m) {
      const withMed = gs.filter(g => isNum(g.median));
      if (withMed.length > 1) {
        const best = withMed.slice().sort((a, b) => b.median - a.median)[0];
        const rest = median(companies.filter(c => c.group !== best.key).map(c => val(c, key)));
        if (isNum(rest)) out.push('Highest median ' + m.short.toLowerCase() + ': ' + best.label + ' at ' + fmt(key, best.median, cur) + ', against ' + fmt(key, rest, cur) + ' for everyone else.');
      }
      const e = extremes(companies, key);
      if (e && e.n > 2) out.push(e.top.name + ' ranks first on ' + m.short.toLowerCase() + ' (' + fmt(key, val(e.top, key), cur) + '); ' + e.bottom.name + ' ranks last (' + fmt(key, val(e.bottom, key), cur) + ').');
    }
    const ch = extremes(companies, 'change52w');
    if (ch && ch.n > 2) out.push('Over the past year ' + ch.top.name + ' moved most (' + fmt('change52w', val(ch.top, 'change52w'), cur) + ') and ' + ch.bottom.name + ' least (' + fmt('change52w', val(ch.bottom, 'change52w'), cur) + ').');
    const vk = ['fpe', 'pe', 'ps', 'pb'].find(k => companies.filter(c => val(c, k) != null).length >= 3);
    const v = vk && extremes(companies, vk);
    if (v) out.push('On ' + METRICS[vk].short + ', ' + v.top.name + ' is the most expensive (' + fmt(vk, val(v.top, vk), cur) + ') and ' + v.bottom.name + ' the cheapest (' + fmt(vk, val(v.bottom, vk), cur) + ').');
    return out;
  }

  return {
    METRICS, isNum, val, fmt, fmtMoney, median, availableMetrics, groupStats, heat,
    linearTicks, logTicks, wantsLog, scale, donutArcs, extremes, kpis, findings
  };
}));
