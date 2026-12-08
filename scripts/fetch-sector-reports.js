#!/usr/bin/env node
'use strict';

/**
 * Fetch the sector-report data from the Dhan-X app server and save it as
 * content/sector-reports/reports.json, which scripts/build-sector-reports.js
 * turns into /sector-reports/ pages. Run by .github/workflows/sector-reports.yml.
 *
 * The app rebuilds the figures once a quarter, after results season, and
 * serves the saved result here with the same shared token as the stock pages
 * (STOCK_PAGES_TOKEN). Most days nothing has changed, so the file is written
 * only when a report's content differs; the workflow then has nothing to
 * commit and publishes nothing.
 *
 * Refuses to replace good data with worse: a failed fetch exits non-zero, and
 * a payload with fewer reports than the saved file leaves the file alone.
 * While the app is still building its first set (no reports yet), it exits 0
 * quietly.
 */

const fs = require('fs');
const path = require('path');

const URL = process.env.SECTOR_REPORTS_URL || 'https://app.dhan-x.com/api/public/sector-reports';
const TOKEN = process.env.STOCK_PAGES_TOKEN || '';
const OUT = path.resolve(__dirname, '..', 'content', 'sector-reports', 'reports.json');

(async () => {
  if (!TOKEN) { console.error('fetch-sector-reports: STOCK_PAGES_TOKEN is not set.'); process.exit(1); }
  const r = await fetch(URL, { headers: { Authorization: 'Bearer ' + TOKEN } });
  if (!r.ok) { console.error('fetch-sector-reports: HTTP ' + r.status); process.exit(1); }
  const body = await r.json();
  // Only what the pages use. Drops the request time and build progress, which
  // change on every call and would otherwise make every day look like news.
  const reports = (body.reports || [])
    .filter((x) => x && x.def && x.def.slug && x.data && (x.data.companies || []).some((c) => c.metrics))
    .map((x) => ({ def: x.def, data: { asOf: x.data.asOf, companies: x.data.companies, coverage: x.data.coverage }, nextRefresh: x.nextRefresh }));
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (_e) { /* first run */ }
  const prevCount = prev ? (prev.reports || []).length : 0;
  if (!reports.length) {
    console.log('fetch-sector-reports: the app has no finished reports yet' + (body.building ? ' (still building)' : '') + '; nothing to do.');
    process.exit(0);
  }
  if (reports.length < prevCount) {
    console.error(`fetch-sector-reports: only ${reports.length} reports (the saved file has ${prevCount}); keeping the existing file.`);
    process.exit(1);
  }
  const next = JSON.stringify({ reports }, null, 1) + '\n';
  if (prev && JSON.stringify(prev, null, 1) + '\n' === next) {
    console.log(`fetch-sector-reports: ${reports.length} reports, unchanged.`);
    return;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, next);
  console.log(`fetch-sector-reports: ${reports.length} reports written.`);
})().catch((e) => { console.error('fetch-sector-reports: ' + e.message); process.exit(1); });
