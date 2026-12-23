#!/usr/bin/env node
'use strict';

/**
 * Builds the public sector reports:
 *   public/sector-reports/index.html   → https://dhan-x.com/sector-reports/
 *   public/sector-reports/<slug>.html  → https://dhan-x.com/sector-reports/<slug>
 *
 * Input: content/sector-reports/reports.json, written by
 * scripts/fetch-sector-reports.js from the Dhan-X app server, which builds the
 * figures from Twelve Data once a quarter after results season
 * (WealthPath-FINAL: server/sector-reports.js, company lists and editorial text
 * in server/sector-reports-config.js). Run by
 * .github/workflows/sector-reports.yml.
 *
 * Each page is written complete — every chart, table and sentence is in the
 * HTML, so it reads without JavaScript and search engines see the figures. The
 * same renderer (public/js/sector-report-view.js) then runs in the browser to
 * make the charts interactive.
 *
 * The company lists, groupings and background text were chosen by an AI model,
 * and every page says so in a caveat above the first figure.
 */

const fs = require('fs');
const path = require('path');
const V = require('../public/js/sector-report-view');
const M = require('../public/js/sector-reports-model');

const ROOT = path.resolve(__dirname, '..');
// SECTOR_REPORTS_JSON / SECTOR_REPORTS_OUT: build from a sample file into a
// scratch folder to preview locally without touching the published pages.
const SRC = process.env.SECTOR_REPORTS_JSON || path.join(ROOT, 'content', 'sector-reports', 'reports.json');
const STOCKS = path.join(ROOT, 'content', 'stocks', 'stocks.json');
const OUT = process.env.SECTOR_REPORTS_OUT || path.join(ROOT, 'public', 'sector-reports');
const SITE = 'https://dhan-x.com';
const APP = 'https://app.dhan-x.com';
const ASSET_V = '1';

if (!fs.existsSync(SRC)) {
  console.log('build-sector-reports: no content/sector-reports/reports.json yet, nothing to build.');
  process.exit(0);
}
const reports = (JSON.parse(fs.readFileSync(SRC, 'utf8')).reports || [])
  .filter((r) => r && r.def && r.def.slug && r.data && (r.data.companies || []).some((c) => c.metrics));
if (!reports.length) { console.log('build-sector-reports: payload has no usable reports.'); process.exit(0); }

// Companies with a public stock page link to it; the rest go to the app.
const stockPages = {};
try {
  for (const p of JSON.parse(fs.readFileSync(STOCKS, 'utf8')).pages || []) {
    if (p && p.ok && p.slug && p.symbol) stockPages[String(p.symbol).toUpperCase()] = p.slug;
  }
} catch (_e) { /* no stock pages yet: every company links to the app */ }
const ctx = { stockPages };

const esc = V.esc;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function longDate(iso) { const d = new Date(iso); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
const isoDay = (iso) => new Date(iso).toISOString().slice(0, 10);
// JSON inside a <script> element: "</script>" in a company name must not end it.
const inlineJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// ── the shared chrome (kept in step with scripts/build-stock-pages.js) ──────
function head(p) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(p.title)}</title>
<link rel="canonical" href="${p.canonical}">
<meta name="description" content="${esc(p.description)}">
<meta property="og:title" content="${esc(p.ogTitle || p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${p.canonical}">
<meta property="og:image" content="${SITE}/images/dhanx-logo-transparent.png">
<link rel="icon" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,300;1,9..144,400&family=Syne:wght@400;500;600;700&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/theme.css?v=2">
<link rel="stylesheet" href="/css/sector-reports.css?v=${ASSET_V}">
<script type="application/ld+json">${inlineJson(p.jsonld)}</script>
<!-- Google tag (gtag.js) -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-5T7KS3ST');</script><script async src="https://www.googletagmanager.com/gtag/js?id=G-F8YY70JNNB"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-F8YY70JNNB');
</script>
</head>
<body><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-5T7KS3ST" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>

<!-- SHARED NAV -->
<nav>
  <a href="/" class="nav-logo">
    <img src="/images/dhanx-logo-nav.png" alt="Dhan-X" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <div class="nav-logo-fallback" style="display:none">
      <div class="nav-logo-icon">X</div>
      <div class="nav-logo-text">Dhan<span>-X</span></div>
    </div>
  </a>
  <button class="nav-toggle" aria-label="Toggle menu" aria-expanded="false" aria-controls="nav-links">
    <span></span><span></span><span></span>
  </button>
  <div class="nav-links" id="nav-links">
    <a class="nav-link" href="/calculators/">Free calculators</a>
    <a class="nav-link active" href="/stocks/">Stocks</a>
    <a class="nav-link" href="/#pricing">Pricing</a>
    <a class="nav-link" href="/blog">Blogs &amp; Media</a>
    <a class="nav-link" href="/buffett-munger-quotes">Inspiring quotes</a>
    <a class="nav-link" href="/about">About</a>
    <a class="nav-cta" href="${APP}/signup.html">Sign up free</a>
  </div>
</nav>
`;
}
function foot(scripts) {
  return `
<!-- SHARED FOOTER -->
<footer>
  <div class="footer-grid">
    <div class="footer-brand">
      <img src="/images/dhanx-logo-transparent.png" alt="Dhan-X" onerror="this.style.display='none'">
      <p>Your personal finance coach — for every account, every market, every decision.</p>
      <p class="footer-tagline">Your Wealth Deserves the X Factor</p>
    </div>
    <div class="footer-col">
      <h4>Product</h4>
      <a href="/calculators/">Free calculators</a>
      <a href="/stocks/">Stocks</a>
      <a href="/sector-reports/">Sector reports</a>
      <a href="/#pricing">Pricing</a>
      <a href="/ai-assistant">Use with Claude or ChatGPT</a>
    </div>
    <div class="footer-col">
      <h4>Company</h4>
      <a href="/about">About</a>
      <a href="/buffett-munger-quotes">Buffett &amp; Munger quotes</a>
      <a href="/blog">Blog</a>
      <a href="mailto:support@dhan-x.com" class="mail">support@dhan-x.com</a>
    </div>
  </div>
  <div class="site-disclaimer">
    <strong>Dhan-X is not a regulated financial entity.</strong> We are a financial planning
    and analytics tool, and we are not registered with SEBI, the SEC, or any other financial
    regulator as an investment adviser, research analyst, broker or broker-dealer. You cannot
    buy, sell or hold investments through Dhan-X, and nothing here is investment advice.
    <a href="/disclaimer">Read the full disclaimer</a>.
  </div>
  <div class="footer-bottom">
    <p>&#169; ${new Date().getUTCFullYear()} Dhan-X, a product of 2UNDER2 VENTURES LLC. All rights reserved.</p>
    <p>dhan-x.com</p>
  </div>
</footer>
<script src="/js/main.js"></script>
${scripts || ''}</body>
</html>
`;
}

const LEGAL = `
  <aside class="legal-note">
    <p><strong>Not investment advice.</strong> Dhan-X is an information and planning tool. We
    are not registered with SEBI as an investment adviser or research analyst, nor with the
    SEC as an investment adviser or broker-dealer, nor with any comparable regulator
    elsewhere.</p>
    <p><strong>Written with AI, from third-party data.</strong> The company lists, the groups
    and the background text in these reports were produced by an AI model. The figures come
    from Twelve Data and may be delayed, incomplete or wrong. Nothing here is a recommendation
    to buy, sell or hold any security, and nothing is personalised to your finances.</p>
    <p>Past performance does not indicate future results. Before acting on anything here,
    consult a SEBI-registered investment adviser, a U.S. registered investment adviser, or an
    equivalently licensed professional where you live. <a href="/disclaimer">Full disclaimer</a>.</p>
  </aside>`;

const CTA = `
  <section class="sr-panel sr-cta">
    <p>Want the same view of the stocks you own? Dhan-X Pro scores any listed company out of 10, tracks your watchlist and alerts you to big moves. Your first 30 days are free, with no card needed to start.</p>
    <a class="sr-btn" href="${APP}/signup.html">Start 30 days of Pro free</a>
  </section>`;

// ── one report ──────────────────────────────────────────────────────────────
function reportPage(rep) {
  const { def, data } = rep;
  const canonical = `${SITE}/sector-reports/${def.slug}`;
  const all = V.companies(rep);
  const country = def.country === 'IN' ? 'India' : 'US';
  const title = `${def.title}: ${country} Sector Report — Market Value, Margins & Valuations | Dhan-X`;
  const description = `${def.tagline} ${all.length} ${country === 'India' ? 'Indian' : 'US-listed'} companies compared on market value, margins, growth and valuation, from Twelve Data figures as of ${longDate(data.asOf)}. Interactive charts; updated every quarter.`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': canonical, url: canonical, name: title, description, dateModified: isoDay(data.asOf),
        about: all.map((c) => ({ '@type': 'Corporation', name: c.name, tickerSymbol: c.display })) },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Sector reports', item: `${SITE}/sector-reports/` },
        { '@type': 'ListItem', position: 2, name: def.title, item: canonical }
      ] }
    ]
  };
  const st = V.defaultState(rep);
  const body = V.report(rep, st, ctx);
  const others = reports.filter((r) => r.def.slug !== def.slug && r.def.country === def.country)
    .map((r) => `<a class="sr-tick" href="/sector-reports/${r.def.slug}">${esc(r.def.title)}</a>`).join('');
  const scripts = `<script type="application/json" id="srData">${inlineJson({ report: rep, ctx })}</script>
<script src="/js/sector-reports-model.js?v=${ASSET_V}"></script>
<script src="/js/sector-report-view.js?v=${ASSET_V}"></script>
<script src="/js/sector-report.js?v=${ASSET_V}"></script>
`;
  return head({ title, canonical, description, ogTitle: `${def.title}: ${country} sector report`, jsonld }) + `
<main class="sr">
  <div class="sr-crumbs"><a href="/stocks/">Stocks</a> › <a href="/sector-reports/">Sector reports</a> › ${esc(def.title)}</div>
  <div class="sr-stack" id="srApp">
${body}
  </div>
  ${others ? `<section class="sr-panel"><h2 class="sr-h3">More ${country === 'India' ? 'Indian' : 'US'} sector reports</h2><div class="sr-card-ticks">${others}</div></section>` : ''}
${CTA}
${LEGAL}
</main>
` + foot(scripts);
}

// ── the hub ─────────────────────────────────────────────────────────────────
function hubCard(rep) {
  const { def, data } = rep;
  const all = V.companies(rep);
  const top = all.filter((c) => M.val(c, 'marketCap')).sort((a, b) => M.val(b, 'marketCap') - M.val(a, 'marketCap')).slice(0, 4);
  const sw = def.groups.slice(0, 8).map((_, i) => `<span class="sr-bg-${i + 1}"></span>`).join('');
  return `<a class="sr-card" href="/sector-reports/${def.slug}" data-country="${def.country}">
      <div class="sr-swatches" aria-hidden="true">${sw}</div>
      <span class="sr-flag">${def.country === 'IN' ? 'India' : 'US'}</span>
      <h2>${esc(def.title)}</h2>
      <p>${esc(def.tagline)}</p>
      <div class="sr-card-ticks">${top.map((c) => `<span class="sr-tick">${esc(c.display)}</span>`).join('')}</div>
      <div class="sr-card-foot">${all.length} companies · ${def.groups.length} groups · data as of ${esc(V.fmtDate(data.asOf))}</div>
    </a>`;
}

function hubPage() {
  const canonical = `${SITE}/sector-reports/`;
  const title = 'Sector Reports: US and Indian Stocks by Theme — AI, Fintech, Semiconductors & More | Dhan-X';
  const description = `${reports.length} interactive sector reports on US and Indian stocks — semiconductors, AI, payments, GLP-1, power, defence, banks and more. Who makes the money, what the market pays for it, and how every company compares. Updated every quarter.`;
  const newest = reports.map((r) => r.data.asOf).sort().pop();
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage', '@id': canonical, url: canonical, name: title, description, dateModified: isoDay(newest),
    hasPart: reports.map((r) => ({ '@type': 'WebPage', url: `${SITE}/sector-reports/${r.def.slug}`, name: r.def.title }))
  };
  const order = reports.slice().sort((a, b) => (a.def.country === b.def.country ? 0 : a.def.country === 'US' ? -1 : 1));
  return head({ title, canonical, description, jsonld }) + `
<main class="sr">
  <div class="sr-crumbs"><a href="/stocks/">Stocks</a> › Sector reports</div>
  <header class="sr-hub-head">
    <div>
      <div class="sr-eyebrow">Sector reports · updated every quarter</div>
      <h1 class="sr-title">Sector reports</h1>
      <p class="sr-dek">${reports.length === 1 ? 'One sector' : reports.length + ' sectors'}, one picture each: who makes the money, what the market pays for it, and how every company compares. Pick a sector to explore it.</p>
    </div>
    <div class="sr-seg" role="group" aria-label="Filter by country" data-sr-filter>
      <button type="button" data-region="all" aria-pressed="true">All</button>
      <button type="button" data-region="US" aria-pressed="false">United States</button>
      <button type="button" data-region="IN" aria-pressed="false">India</button>
    </div>
  </header>
  ${V.caveat(true)}
  <div class="sr-grid">
    ${order.map(hubCard).join('\n    ')}
  </div>
  <section class="sr-panel sr-how">
    <div><h2>What is in each report</h2><p>A map of how the sector makes money, the share of market value each group holds, a ranking you can switch between margins, growth and valuation, a chart that compares any two measures, and a scorecard of every company.</p></div>
    <div><h2>Where the numbers come from</h2><p>Market data and company figures from Twelve Data, mostly trailing twelve months. An AI model chose the companies, grouped them and wrote the background; the findings are computed from the figures.</p></div>
    <div><h2>When they change</h2><p>Once a quarter, after results season: late February, early June, late August and late November. Each report shows the date of its figures.</p></div>
  </section>
${CTA}
${LEGAL}
</main>
` + foot(`<script src="/js/sector-report.js?v=${ASSET_V}"></script>\n`);
}

// ── write ───────────────────────────────────────────────────────────────────
fs.mkdirSync(OUT, { recursive: true });
const keep = new Set(['index.html']);
for (const rep of reports) {
  fs.writeFileSync(path.join(OUT, `${rep.def.slug}.html`), reportPage(rep));
  keep.add(`${rep.def.slug}.html`);
}
fs.writeFileSync(path.join(OUT, 'index.html'), hubPage());
// A report dropped from the list must not linger as a stale page.
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(OUT, f));
console.log(`build-sector-reports: ${reports.length} reports + index.`);
