#!/usr/bin/env node
'use strict';

/**
 * Fetch tonight's stock-page data from the Dhan-X app server and save it as
 * content/stocks/stocks.json, which scripts/build-stock-pages.js turns into
 * /stocks/ pages. Run by .github/workflows/stock-pages.yml.
 *
 * The app endpoint answers only with the shared token (STOCK_PAGES_TOKEN,
 * a repository secret; the same value is in the app server's .env).
 *
 * Refuses to overwrite yesterday's file with something worse: a failed fetch,
 * or a payload with far fewer stocks than the last one, leaves the existing
 * file alone and exits non-zero so the workflow publishes nothing.
 */

const fs = require('fs');
const path = require('path');

const URL = process.env.STOCK_PAGES_URL || 'https://app.dhan-x.com/api/public/stock-pages';
const TOKEN = process.env.STOCK_PAGES_TOKEN || '';
const OUT = path.resolve(__dirname, '..', 'content', 'stocks', 'stocks.json');

(async () => {
  if (!TOKEN) { console.error('fetch-stock-data: STOCK_PAGES_TOKEN is not set.'); process.exit(1); }
  const r = await fetch(URL, { headers: { Authorization: 'Bearer ' + TOKEN } });
  if (!r.ok) { console.error('fetch-stock-data: HTTP ' + r.status); process.exit(1); }
  const data = await r.json();
  const pages = (data.pages || []).filter((p) => p && p.ok && p.slug && Number(p.price) > 0);
  let prevCount = 0;
  try { prevCount = (JSON.parse(fs.readFileSync(OUT, 'utf8')).pages || []).length; } catch (_e) { /* first run */ }
  if (pages.length < 30 || pages.length < prevCount - 5) {
    console.error(`fetch-stock-data: only ${pages.length} usable stocks (last run had ${prevCount}); keeping the existing file.`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: data.generatedAt, pages }, null, 1) + '\n');
  console.log(`fetch-stock-data: ${pages.length} stocks, generated ${data.generatedAt}.`);
})().catch((e) => { console.error('fetch-stock-data: ' + e.message); process.exit(1); });
