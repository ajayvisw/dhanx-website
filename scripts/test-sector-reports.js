#!/usr/bin/env node
'use strict';

/**
 * Tests for the sector reports' calculations and renderer
 * (public/js/sector-reports-model.js, public/js/sector-report-view.js).
 * Run before every build by .github/workflows/sector-reports.yml; a failure
 * stops the job, so nothing is published from a broken renderer.
 *
 *   node scripts/test-sector-reports.js
 */

const SRM = require('../public/js/sector-reports-model');
const V = require('../public/js/sector-report-view');

let passed = 0;
const failures = [];
function test(name, fn) {
  let r;
  try { r = fn(); } catch (e) { r = 'threw ' + e.message; }
  if (r === true) { passed++; console.log('  ✓ ' + name); }
  else { failures.push(name + ' — ' + r); console.log('  ✗ ' + name + ' — ' + r); }
}

test('money formats ($1.41T, $818B, $12.1B, ₹16.20 L Cr, ₹4,500 Cr)', () => {
  const got = [SRM.fmtMoney(1.4055e12, 'USD'), SRM.fmtMoney(817.8e9, 'USD'), SRM.fmtMoney(12.1e9, 'USD'), SRM.fmtMoney(16.2e12, 'INR'), SRM.fmtMoney(4.5e10, 'INR')];
  return got.join('|') === '$1.41T|$818B|$12.1B|₹16.20 L Cr|₹4,500 Cr' || got.join('|');
});
test('signed percent and multiples', () => {
  const got = [SRM.fmt('change52w', 12.34), SRM.fmt('change52w', -5), SRM.fmt('opMargin', 231.4), SRM.fmt('fpe', 28.94)];
  return got.join('|') === '+12.3%|-5.0%|231%|28.9×' || got.join('|');
});
test('median of odd/even lists, ignoring missing values', () =>
  SRM.median([3, null, 1, 2]) === 2 && SRM.median([4, 1, 3, 2]) === 2.5 && SRM.median([null]) === null);

const cos = [
  { symbol: 'A', name: 'A', display: 'A', group: 'g1', metrics: { marketCap: 300, opMargin: 60, change52w: 10, pe: 30 } },
  { symbol: 'B', name: 'B', display: 'B', group: 'g1', metrics: { marketCap: 100, opMargin: 50, change52w: -20, pe: 20 } },
  { symbol: 'C', name: 'C <Corp>', display: 'C', group: 'g2', metrics: { marketCap: 100, opMargin: -5, change52w: 30, pe: 12 } },
  { symbol: 'D', name: 'D', display: 'D', group: 'g2', metrics: { marketCap: null, opMargin: 10 } }
];
const def = { currency: 'USD', groups: [{ key: 'g1', label: 'Group one' }, { key: 'g2', label: 'Group two' }], defaults: { bar: 'opMargin' } };

test('group shares of market value sum to 1', () => {
  const g = SRM.groupStats(cos, def.groups, 'opMargin');
  return (Math.abs(g[0].share - 0.8) < 1e-9 && Math.abs(g[0].share + g[1].share - 1) < 1e-9 && g[0].median === 55) || JSON.stringify(g);
});
test('heat: negative margin is bad, best margin strongest good, valuation uncoloured', () => {
  const neg = SRM.heat(cos, 'opMargin', -5), top = SRM.heat(cos, 'opMargin', 60), pe = SRM.heat(cos, 'pe', 20);
  return (neg.tone === 'bad' && top.tone === 'good' && top.strength === 1 && pe.tone === null) || JSON.stringify([neg, top, pe]);
});
test('findings name the leading group and the extremes', () => {
  const f = SRM.findings(def, cos).join(' ');
  return (/Group one: 80%/.test(f) && /Highest median op\. margin: Group one at 55\.0%/.test(f) && /A ranks first/.test(f) && /C <Corp> ranks last/.test(f)) || f;
});
test('kpis lead with combined value and the largest company share', () => {
  const k = SRM.kpis(def, cos);
  return (k[0].value === '$500' && k[1].value === '60%' && k.length <= 4) || JSON.stringify(k);
});
test('log scale only for wide, all-positive ranges', () =>
  SRM.wantsLog([0.6, 18]) === true && SRM.wantsLog([5, 30]) === false && SRM.wantsLog([-1, 50]) === false);
test('log ticks 0.5..20 → 0.5,1,2,5,10,20', () => SRM.logTicks(0.5, 20).join(',') === '0.5,1,2,5,10,20' || SRM.logTicks(0.5, 20).join(','));
test('linear ticks include zero when range spans it', () => SRM.linearTicks(-18, 66, 5).includes(0) || SRM.linearTicks(-18, 66, 5).join(','));
test('donut arcs: one segment per value, shares sum to 1', () => {
  const a = SRM.donutArcs([3, 1, 0], 100, 100, 80, 50);
  return (a.length === 3 && Math.abs(a.reduce((s, x) => s + x.share, 0) - 1) < 1e-9 && /^M/.test(a[0].d)) || JSON.stringify(a);
});

// ── renderer ──
const rep = {
  def: Object.assign({ slug: 't', title: 'Test', country: 'US', tagline: 'A test.', context: 'Background.',
    map: { kind: 'grid' }, columns: ['marketCap', 'opMargin', 'pe'], defaults: { bar: 'opMargin', x: 'opMargin', y: 'pe' } }, def),
  data: { asOf: '2026-12-08T10:00:00Z', companies: cos.concat([{ symbol: 'E', name: 'E', display: 'E', group: 'g2', metrics: null }]) },
  nextRefresh: '2027-02-25T00:00:00Z'
};
const html = V.report(rep, V.defaultState(rep), { stockPages: { A: 'a' } });
test('report: the AI and Twelve Data caveat is on the page', () => /generated with AI/.test(html) && /Twelve Data/.test(html) || 'missing caveat');
test('report: no undefined or NaN anywhere in the markup', () => !/undefined|NaN/.test(html) || (html.match(/.{40}(undefined|NaN).{40}/) || [''])[0]);
test('report: company names are escaped', () => !/C <Corp>/.test(html) && /C &lt;Corp&gt;/.test(html) || 'unescaped name');
test('report: a company with a public stock page links to it, others to the app', () =>
  (/href="\/stocks\/a"/.test(html) && /href="https:\/\/app\.dhan-x\.com\/stock-screener\.html\?symbol=B/.test(html)) || 'links wrong');
test('report: dates print the same everywhere (UTC, fixed format)', () =>
  (V.fmtDate('2026-12-08T23:30:00Z') === '8 Dec 2026' && /as of 8 Dec 2026/.test(html) && /due 25 Feb 2027/.test(html)) || V.fmtDate('2026-12-08T23:30:00Z'));
test('report: a company with no figures is listed in the notes, not the charts', () =>
  /No figures from Twelve Data for: E\./.test(html) || 'missing note');
test('report: highlighting a group dims the others', () => {
  const st = V.defaultState(rep); st.focus = 'g1';
  return /is-dim/.test(V.bars(rep, st, {})) && V.table(rep, st, {}).split('<tr>').length - 2 === 2 || 'focus not applied';
});

console.log(failures.length ? `\n${passed}/${passed + failures.length} passed` : `\nAll ${passed} sector-report tests passed`);
process.exit(failures.length ? 1 : 0);
