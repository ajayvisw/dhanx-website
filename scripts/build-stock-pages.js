#!/usr/bin/env node
'use strict';

/**
 * Builds the public stock pages:
 *   public/stocks/index.html   → https://dhan-x.com/stocks/
 *   public/stocks/<slug>.html  → https://dhan-x.com/stocks/<slug>
 *
 * Input: content/stocks/stocks.json, written nightly by
 * scripts/fetch-stock-data.js from the Dhan-X app server, which assembles it
 * from Twelve Data and company filings (WealthPath-FINAL:
 * server/stock-pages-model.js). Run nightly by .github/workflows/stock-pages.yml.
 *
 * Every figure on a page is in the payload; the only judgement written here is
 * plain-English explanation of what a figure means. Nothing here recommends a
 * stock, and the Dhan-X Quality Score is never on these pages (it is not in the
 * payload either): it is what a visitor signs up to see.
 *
 * Money is shown in the currency it comes in. Price, market value and P/E are
 * in the listing currency; revenue, profit and cash flow in the currency the
 * company reports in, which differs for an ADR (TSMC: US$ price, NT$ statements).
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'content', 'stocks', 'stocks.json');
const OUT = path.join(ROOT, 'public', 'stocks');
const SITE = 'https://dhan-x.com';
const APP = 'https://app.dhan-x.com';

if (!fs.existsSync(SRC)) {
  console.log('build-stock-pages: no content/stocks/stocks.json yet, nothing to build.');
  process.exit(0);
}
const data = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const pages = (data.pages || []).filter((p) => p && p.ok && p.slug);
if (!pages.length) { console.log('build-stock-pages: payload has no pages.'); process.exit(0); }

// Sector reports each stock appears in (scripts/build-sector-reports.js), so a
// stock page can link to the wider picture. Absent until the first quarterly
// build reaches the site; the pages simply omit the links until then.
const SECTORS_SRC = path.join(ROOT, 'content', 'sector-reports', 'reports.json');
const sectorReports = [];
const sectorsBySymbol = new Map();
try {
  for (const r of JSON.parse(fs.readFileSync(SECTORS_SRC, 'utf8')).reports || []) {
    if (!r || !r.def || !r.def.slug) continue;
    sectorReports.push(r.def);
    for (const c of (r.data && r.data.companies) || []) {
      const k = String(c.symbol || '').toUpperCase();
      if (!sectorsBySymbol.has(k)) sectorsBySymbol.set(k, []);
      sectorsBySymbol.get(k).push(r.def);
    }
  }
} catch (_e) { /* no sector reports yet */ }

// ── formatting ──────────────────────────────────────────────────────────────
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const SYM = { USD: '$', INR: '₹', EUR: '€', GBP: '£', JPY: '¥', TWD: 'NT$', HKD: 'HK$', CNY: 'CN¥', KRW: '₩', CAD: 'C$', AUD: 'A$' };
const CUR_NAMES = { USD: 'US dollars', INR: 'Indian rupees', TWD: 'New Taiwan dollars', EUR: 'Euros', GBP: 'British pounds', JPY: 'Japanese yen', HKD: 'Hong Kong dollars', CNY: 'Chinese yuan', KRW: 'South Korean won', CAD: 'Canadian dollars', AUD: 'Australian dollars' };
const sym = (cur) => SYM[cur] || (cur ? cur + ' ' : '');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function group(n, d, cur) {
  return Number(n).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
/** A price: $272.44, ₹1,528.40 */
function money(v, cur) { return isNum(v) ? (v < 0 ? '−' : '') + sym(cur) + group(Math.abs(v), 2, cur) : '—'; }
/** A large amount, compact: $3.35 trillion, $471.1B, ₹18.9 lakh crore, ₹82,110 crore. */
function big(v, cur, words) {
  if (!isNum(v)) return '—';
  const neg = v < 0, a = Math.abs(v), s = sym(cur);
  let out;
  if (cur === 'INR') {
    if (a >= 1e12) out = s + group(a / 1e12, 1, cur) + (words ? ' lakh crore' : 'L cr');
    else out = s + group(a / 1e7, 0, cur) + (words ? ' crore' : ' cr');
  } else if (a >= 1e12) out = s + group(a / 1e12, 2, cur) + (words ? ' trillion' : 'T');
  else if (a >= 1e9) out = s + group(a / 1e9, 1, cur) + (words ? ' billion' : 'B');
  else out = s + group(a / 1e6, 0, cur) + (words ? ' million' : 'M');
  return (neg ? '−' : '') + out;
}
function pct(v, d) { return isNum(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 1 : d) + '%' : '—'; }
function plainPct(v, d) { return isNum(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 1 : d) + '%' : '—'; }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function longDate(iso) { const [y, m, d] = String(iso).split('-').map(Number); return d + ' ' + MONTHS[m - 1] + ' ' + y; }
function shortMonth(iso) { const [y, m] = String(iso).split('-').map(Number); return MONTHS[m - 1].slice(0, 3) + ' ' + y; }

// ── the shared chrome ───────────────────────────────────────────────────────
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
<link rel="stylesheet" href="/css/stock.css">
<script type="application/ld+json">${JSON.stringify(p.jsonld).replace(/</g, '\\u003c')}</script>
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
function foot() {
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
      <a href="/stocks/">Stocks</a>${sectorReports.length ? '\n      <a href="/sector-reports/">Sector reports</a>' : ''}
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
</body>
</html>
`;
}

// ── one stock ───────────────────────────────────────────────────────────────
function addUrl(p) {
  return `${APP}/stock-watchlist.html?add=${encodeURIComponent(p.symbol)}&cur=${encodeURIComponent(p.currency)}`;
}

/** Price chart as inline SVG: weekly closes, the year's start marked. */
function chart(p) {
  const pts = (p.weekly || []).filter((x) => isNum(x[1]));
  if (pts.length < 4) return '';
  const closes = pts.map((x) => x[1]);
  const lo0 = Math.min(...closes), hi0 = Math.max(...closes);
  const pad = (hi0 - lo0) * 0.08 || hi0 * 0.05;
  const lo = lo0 - pad, hi = hi0 + pad, W = 1000, H = 300;
  const x = (i) => (i / (pts.length - 1)) * W;
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const line = 'M' + pts.map((pt, i) => x(i).toFixed(1) + ',' + y(pt[1]).toFixed(1)).join(' L');
  const area = line + ` L${W},${H} L0,${H} Z`;
  // Three round gridlines inside the range.
  const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 3)));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * step).find((s) => (hi - lo) / s <= 4) || step * 10;
  const ticks = [];
  for (let v = Math.ceil(lo / nice) * nice; v < hi && ticks.length < 4; v += nice) ticks.push(v);
  const yi = p.yearStartIndex;
  const firstUp = closes[closes.length - 1] >= closes[0];
  return `
    <div class="sp-chart"><div class="sp-plot">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(p.name)} weekly closing price over the past year, from ${esc(money(closes[0], p.currency))} to ${esc(money(closes[closes.length - 1], p.currency))}">
        <defs><linearGradient id="spfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00d4aa" stop-opacity="${firstUp ? 0.28 : 0.2}"/><stop offset="1" stop-color="#00d4aa" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map((v) => `<line x1="0" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="sp-grid" vector-effect="non-scaling-stroke"/>`).join('')}
        ${isNum(yi) ? `<line x1="${x(yi).toFixed(1)}" x2="${x(yi).toFixed(1)}" y1="0" y2="${H}" class="sp-ystart" vector-effect="non-scaling-stroke"/>` : ''}
        <path d="${area}" fill="url(#spfill)"/>
        <path d="${line}" class="sp-line" vector-effect="non-scaling-stroke"/>
      </svg>
      ${ticks.map((v) => `<span class="sp-tick" style="top:calc(${(((hi - v) / (hi - lo)) * 100).toFixed(2)}% - 9px)">${esc(money(v, p.currency).replace(/\.00$/, ''))}</span>`).join('')}
      <span class="sp-xl sp-x0">${esc(shortMonth(pts[0][0]))}</span>
      ${isNum(yi) ? `<span class="sp-xl" style="left:${((yi / (pts.length - 1)) * 100).toFixed(2)}%">1 Jan</span>` : ''}
      <span class="sp-xl sp-x1">${esc(shortMonth(pts[pts.length - 1][0]))}</span>
    </div></div>`;
}

function statTiles(p) {
  const f = p.fin || {};
  const lc = p.currency, sc = f.currency || lc;
  const one = (cur) => sym(cur) + '1';
  const tiles = [];
  if (isNum(p.marketCap)) tiles.push(['Market value', big(p.marketCap, lc, true), `What all of ${p.name}’s shares are worth together at the latest price.`]);
  if (isNum(p.pe)) {
    tiles.push(['Price to earnings (P/E)', p.pe.toFixed(1) + '×',
      `You pay ${sym(lc)}${p.pe.toFixed(0)} for each ${one(lc)} of profit from the last 12 months.` +
      (isNum(p.forwardPe) ? ` On next year’s expected profit it is ${p.forwardPe.toFixed(1)}×.` : '')]);
  } else {
    tiles.push(['Price to earnings (P/E)', 'n/m', 'Not meaningful: there was no profit over the last 12 months to compare the price with.']);
  }
  if (isNum(f.revenueLatest)) {
    tiles.push([f.revenueLatestLabel === 'last 12 months' ? 'Revenue, last 12 months' : 'Revenue, ' + f.revenueLatestLabel,
      big(f.revenueLatest, sc, sc === 'INR'),
      isNum(f.revenueCagr) ? `Sales ${f.revenueCagr >= 0 ? 'grew' : 'fell'} ${Math.abs(f.revenueCagr).toFixed(1)}% a year over the last ${f.revenueCagrYears} years.` : 'Total sales over the period.']);
  }
  if (isNum(f.netMargin)) {
    let t = f.netMargin >= 0 ? `Profit kept from each ${one(sc)} of sales.` : `A loss: ${sym(sc)}${Math.abs(f.netMargin / 100).toFixed(2)} lost on each ${one(sc)} of sales.`;
    if (isNum(f.opMargin) && f.netMargin > f.opMargin + 5) t += ` Above its operating margin of ${f.opMargin.toFixed(1)}%, which usually points to one-off gains.`;
    tiles.push(['Net margin', plainPct(f.netMargin), t]);
  }
  if (isNum(p.roe)) tiles.push(['Return on equity', plainPct(p.roe), `Profit made for each ${one(lc)} that shareholders have put in. Above 15% is generally considered strong.`]);
  // Debt to equity reads very differently for a bank, whose business is borrowing.
  const financial = /financial|bank/i.test(String(p.sector || '') + ' ' + String(p.industry || ''));
  if (isNum(p.debtToEquity) && !financial) {
    const d = p.debtToEquity;
    tiles.push(['Debt to equity', d.toFixed(2),
      `${sym(lc)}${d.toFixed(2)} of debt for each ${one(lc)} of shareholders’ money. ${d < 0.5 ? 'Low.' : d <= 1.5 ? 'Moderate.' : 'High.'}`]);
  }
  // A bank's or a lender's cash flow swings with how much it lends: lending
  // more shows up as cash going out, so a "negative free cash flow" headline
  // would describe growth as a cash drain (JPMorgan, Bajaj Finance). Shown for
  // card networks and insurers, whose cash flow means what it says.
  const lender = /^Banks/i.test(String(p.industry || '')) ||
    (/Credit Services/i.test(String(p.industry || '')) && isNum(f.fcfYield) && f.fcfYield < 0);
  if (isNum(f.fcfYield) && !lender) {
    tiles.push(['Free cash flow yield', plainPct(f.fcfYield, f.fcfYield < 1 && f.fcfYield > -1 ? 1 : 1),
      f.fcf >= 0
        ? `Cash left after investment spending (${big(f.fcf, sc)}, ${f.fcfLabel}), compared with the market value.`
        : `Negative: the company spent more cash than it generated (${f.fcfLabel}).`]);
  }
  if (isNum(p.dividendYield) && p.dividendYield > 0) {
    tiles.push(['Dividend yield', plainPct(p.dividendYield, 2),
      isNum(p.dividendRate) ? `${money(p.dividendRate, lc)} a share paid out each year.` : 'Dividends paid each year, as a share of the price.']);
  } else {
    tiles.push(['Dividend yield', 'None', `${p.name} does not currently pay a dividend.`]);
  }
  return tiles.map(([k, v, m]) => `
        <div class="sp-tile"><div class="sp-k">${esc(k)}</div><div class="sp-v">${esc(v)}</div><p>${esc(m)}</p></div>`).join('');
}

function barChart(title, values, labels, cur, growth) {
  if (!values || values.filter(isNum).length < 2) return '';
  const max = Math.max(...values.filter(isNum).map(Math.abs)) || 1;
  return `
        <div class="sp-bars">
          <div class="sp-bars-head"><span>${esc(title)}</span>${growth ? `<span class="sp-g">${esc(growth)}</span>` : ''}</div>
          <div class="sp-bars-row">
            ${values.map((v, i) => `<div class="sp-bar${i === values.length - 1 ? ' is-last' : ''}">
              <span class="sp-bar-v">${esc(isNum(v) ? big(v, cur) : '—')}</span>
              <span class="sp-bar-f${isNum(v) && v < 0 ? ' is-neg' : ''}" style="height:${isNum(v) ? Math.max(4, Math.round(Math.abs(v) / max * 100)) : 0}%"></span>
              <span class="sp-bar-l">${esc(labels[i] || '')}</span>
            </div>`).join('')}
          </div>
        </div>`;
}

function stockPage(p, peers) {
  const f = p.fin || {};
  const canonical = `${SITE}/stocks/${p.slug}`;
  const ytd = isNum(p.ytdPct) ? `${p.ytdPct >= 0 ? 'up' : 'down'} ${Math.abs(p.ytdPct).toFixed(1)}% this year` : null;
  const lede = (ytd ? `${p.name} shares are ${ytd}` : `${p.name} shares closed at ${money(p.price, p.currency)}`) +
    (isNum(p.pe) ? ` and trade at ${p.pe.toFixed(0)} times the last 12 months of earnings.` : '.');
  const title = `${p.name} (${p.ticker}) Stock: Price, P/E, Financials & Key Statistics | Dhan-X`;
  const description = `${p.name} (${p.ticker}) key statistics as of ${longDate(p.asOf)}: price ${money(p.price, p.currency)}` +
    (isNum(p.pe) ? `, P/E ${p.pe.toFixed(1)}` : '') + (isNum(p.ytdPct) ? `, ${pct(p.ytdPct)} year to date` : '') +
    `. Four years of revenue and profit, explained in plain English.`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': canonical, url: canonical, name: title, description, dateModified: p.asOf,
        about: { '@type': 'Corporation', name: p.fullName || p.name, tickerSymbol: p.ticker } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Stocks', item: `${SITE}/stocks/` },
        { '@type': 'ListItem', position: 2, name: `${p.name} (${p.ticker})`, item: canonical }
      ] }
    ]
  };
  const exch = p.exchange || '';
  const otherPeers = peers.filter((x) => x.slug !== p.slug);
  const addHref = addUrl(p);
  return head({ title, canonical, description, ogTitle: `${p.name} (${p.ticker}) stock: key statistics`, jsonld }) + `
<main class="sp">
  <div class="sp-crumbs"><a href="/stocks/">Stocks</a> › <a href="/stocks/#${p.market === 'IN' ? 'india' : 'us'}">${p.market === 'IN' ? 'Top 20 India' : 'Top 20 US'}</a> › ${esc(p.name)}</div>

  <section class="sp-hero">
    <div class="sp-hero-main">
      <h1>${esc(p.name)} (${esc(p.ticker)}) stock: price, key statistics and financials</h1>
      <div class="sp-price">
        <span class="sp-price-v">${esc(money(p.price, p.currency))}</span>
        ${isNum(p.changePct) ? `<span class="sp-chg ${p.changePct >= 0 ? 'is-up' : 'is-down'}">${esc(pct(p.changePct, 2))} on the day</span>` : ''}
        <span class="sp-asof">${esc(exch)}${exch ? ' · ' : ''}close of ${esc(longDate(p.asOf))} · updated nightly</span>
      </div>
      <p class="sp-lede">${esc(lede)}</p>
      ${p.about ? `<p class="sp-about">${esc(p.about)}</p>` : ''}
    </div>
    <aside class="sp-score">
      <div class="sp-score-k">Dhan-X Quality Score</div>
      <div class="sp-score-row">
        <div class="sp-score-circle" aria-hidden="true">?<small>/10</small></div>
        <p>Six checks: value, profitability, growth, balance sheet, cash flow and reinvestment. Part of Dhan-X Pro.</p>
      </div>
      <a class="sp-btn" href="${addHref}">Get 30 days of Pro free</a>
      <div class="sp-fine">No card needed · see ${esc(p.name)}’s score straight away</div>
    </aside>
  </section>

  <section class="sp-sec">
    <div class="sp-sec-head">
      <h2>Price, past 12 months</h2>
      <div class="sp-perf">
        ${isNum(p.ytdPct) ? `<span>YTD <b class="${p.ytdPct >= 0 ? 'is-up' : 'is-down'}">${esc(pct(p.ytdPct))}</b></span>` : ''}
        ${isNum(p.oneYearPct) ? `<span>1 year <b class="${p.oneYearPct >= 0 ? 'is-up' : 'is-down'}">${esc(pct(p.oneYearPct))}</b></span>` : ''}
        ${isNum(p.low52) && isNum(p.high52) ? `<span>52-week range <b>${esc(money(p.low52, p.currency))} – ${esc(money(p.high52, p.currency))}</b></span>` : ''}
      </div>
    </div>
    ${chart(p)}
    <p class="sp-note">Weekly closes. Daily and intraday charts, and 5 and 10 years, are in the Dhan-X app.</p>
  </section>

  <section class="sp-sec">
    <h2>Key statistics, in plain English</h2>
    <div class="sp-tiles">${statTiles(p)}
    </div>
  </section>

  ${(f.revenue || f.net) ? `<section class="sp-sec">
    <h2>The business over four years</h2>
    <p class="sp-note">${esc(f.currency === 'INR' ? 'Indian rupees, in crore (cr) and lakh crore (L cr)' : (CUR_NAMES[f.currency] || f.currency) + (f.currency === 'USD' ? '' : ' (' + f.currency + ')'))}${f.currency && f.currency !== p.currency ? ` · ${esc(p.name)} reports in ${esc(f.currency)}, while its shares trade in ${esc(p.currency)}` : ''} · ${esc(f.periodNote || '')}</p>
    <div class="sp-bars-grid">
      ${barChart('Revenue', f.revenue, f.labels || [], f.currency, isNum(f.revenueCagr) ? pct(f.revenueCagr) + ' a year' : '')}
      ${barChart('Net income', f.net, f.labels || [], f.currency, isNum(f.netCagr) ? pct(f.netCagr) + ' a year' : '')}
    </div>
  </section>` : ''}

  <section class="sp-members">
    <h2>Is ${esc(p.name)} a quality business at this price?</h2>
    <p>Dhan-X Pro shows the full picture on ${esc(p.name)} and on stocks listed anywhere in the world. Your first 30 days are free, with no card needed to start.</p>
    <div class="sp-locked">
      ${[['Quality Score and verdict', 'Our 10-point score with a plain-English explanation.'],
         ['Six-check breakdown', `Where ${p.name} is strong and where it is not.`],
         ['Full financial statements', 'Four years and the latest quarter, every line.'],
         ['Alerts on big moves', 'An email when it moves more than 5% in a day.']]
        .map(([t, d]) => `<div class="sp-lock"><div class="sp-lock-t"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>${esc(t)}</div><span class="sp-ph" aria-hidden="true"></span><span class="sp-ph sp-ph2" aria-hidden="true"></span><p>${esc(d)}</p></div>`).join('\n      ')}
    </div>
    <div class="sp-cta-row">
      <a class="sp-btn sp-btn-lg" href="${addHref}">Start 30 days of Pro free</a>
      <span class="sp-fine">No card needed to start. ${esc(p.name)} goes straight onto your watchlist.</span>
    </div>
  </section>

  ${(sectorsBySymbol.get(String(p.symbol).toUpperCase()) || []).length ? `<section class="sp-sec">
    <h2 class="sp-h3">${esc(p.name)} in our sector reports</h2>
    <p class="sp-note">How ${esc(p.name)} compares with the rest of its sector on margins, growth and valuation. Updated every quarter.</p>
    <div class="sp-peers">${sectorsBySymbol.get(String(p.symbol).toUpperCase()).map((d) => `<a href="/sector-reports/${d.slug}">${esc(d.title)}</a>`).join('')}</div>
  </section>

  ` : ''}<section class="sp-sec">
    <h2 class="sp-h3">Other popular stocks</h2>
    <div class="sp-peers">${otherPeers.map((x) => `<a href="/stocks/${x.slug}">${esc(x.name)}</a>`).join('')}</div>
  </section>

  <p class="sp-disclaimer">Market data by <a href="https://twelvedata.com" rel="noopener" target="_blank">Twelve Data</a>. Financial figures from company filings. Prices are end-of-day; financial statements update within a week of each filing.</p>
  <aside class="legal-note">
    <p><strong>Not investment advice.</strong> Dhan-X is an information and planning tool. We
    are not registered with SEBI as an investment adviser or research analyst, nor with the
    SEC as an investment adviser or broker-dealer, nor with any comparable regulator
    elsewhere.</p>
    <p><strong>You cannot transact here.</strong> Dhan-X does not execute trades, hold your
    money or securities, take custody of any asset, or route orders to any broker or exchange.</p>
    <p><strong>Everything here is general.</strong> Scores, screens, projections and commentary
    are built from public data and from assumptions you enter. They are not personalised to
    your finances, goals, tax position or risk tolerance, and they are not recommendations to
    buy, sell or hold any security.</p>
    <p>Projections are arithmetic on your assumptions, not forecasts. Past performance does not
    indicate future results. Data comes from third parties and may be delayed or wrong.</p>
    <p>Before acting on anything here, consult a SEBI-registered investment adviser, a U.S.
    registered investment adviser, or an equivalently licensed professional where you live,
    along with a qualified tax adviser. <a href="/disclaimer">Full disclaimer</a>.</p>
  </aside>
</main>
` + foot();
}

// ── the index ───────────────────────────────────────────────────────────────
function indexPage(byMarket, asOf) {
  const canonical = `${SITE}/stocks/`;
  const title = 'Popular US and Indian Stocks: Prices, P/E and Key Statistics | Dhan-X';
  const description = 'Key statistics for the 20 most popular US stocks and 20 most popular Indian stocks, updated every night and explained in plain English.';
  const table = (list, id, heading, intro) => `
  <section class="sp-sec" id="${id}">
    <h2>${esc(heading)}</h2>
    <p class="sp-note">${esc(intro)}</p>
    <div class="sp-table-wrap">
      <table class="sp-table">
        <thead><tr><th scope="col">Company</th><th scope="col">Price</th><th scope="col">Day</th><th scope="col">YTD</th><th scope="col">P/E</th><th scope="col">Market value</th></tr></thead>
        <tbody>
          ${list.map((p) => `<tr>
            <th scope="row"><a href="/stocks/${p.slug}">${esc(p.name)}</a><span>${esc(p.ticker)}</span></th>
            <td>${esc(money(p.price, p.currency))}</td>
            <td class="${isNum(p.changePct) ? (p.changePct >= 0 ? 'is-up' : 'is-down') : ''}">${esc(pct(p.changePct, 2))}</td>
            <td class="${isNum(p.ytdPct) ? (p.ytdPct >= 0 ? 'is-up' : 'is-down') : ''}">${esc(pct(p.ytdPct))}</td>
            <td>${isNum(p.pe) ? esc(p.pe.toFixed(1)) : '—'}</td>
            <td>${esc(big(p.marketCap, p.currency))}</td>
          </tr>`).join('\n          ')}
        </tbody>
      </table>
    </div>
  </section>`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage', '@id': canonical, url: canonical, name: title, description, dateModified: asOf,
    hasPart: byMarket.US.concat(byMarket.IN).map((p) => ({ '@type': 'WebPage', url: `${SITE}/stocks/${p.slug}`, name: `${p.name} (${p.ticker})` }))
  };
  return head({ title, canonical, description, jsonld }).replace('<a class="nav-link active" href="/stocks/">', '<a class="nav-link active" href="/stocks/" aria-current="page">') + `
<main class="sp">
  <section class="sp-index-hero">
    <h1>Popular stocks, in plain English</h1>
    <p>Price, valuation and four years of results for the most-searched companies in the US and India. Updated every night after the markets close; figures as of ${esc(longDate(asOf))}.</p>
  </section>
  ${table(byMarket.US, 'us', 'Top 20 US stocks', 'Largest first, by market value. Prices in US dollars.')}
  ${table(byMarket.IN, 'india', 'Top 20 Indian stocks', 'Largest first, by market value. NSE prices in rupees; market value in crore and lakh crore.')}
  ${sectorReports.length ? `<section class="sp-sec" id="sectors">
    <h2>Sector reports</h2>
    <p class="sp-note">Themed groups of stocks compared side by side, with interactive charts: who makes the money, what the market pays for it, and how every company stacks up. Updated every quarter.</p>
    <div class="sp-peers">${sectorReports.map((d) => `<a href="/sector-reports/${d.slug}">${esc(d.title)}${d.country === 'IN' ? ' (India)' : ''}</a>`).join('')}</div>
    <p><a href="/sector-reports/">See all sector reports →</a></p>
  </section>
  ` : ''}<section class="sp-members sp-members-index">
    <h2>See the Dhan-X Quality Score on any of these</h2>
    <p>Dhan-X Pro adds a 10-point quality score, the full financial statements and alerts on big moves, for stocks listed anywhere in the world. Your first 30 days are free, with no card needed to start.</p>
    <div class="sp-cta-row"><a class="sp-btn sp-btn-lg" href="${APP}/signup.html">Start 30 days of Pro free</a><span class="sp-fine">No card needed to start.</span></div>
  </section>
  <p class="sp-disclaimer">Market data by <a href="https://twelvedata.com" rel="noopener" target="_blank">Twelve Data</a>. Financial figures from company filings.</p>
</main>
` + foot();
}

// ── write ───────────────────────────────────────────────────────────────────
fs.mkdirSync(OUT, { recursive: true });
const byMcap = (a, b) => (b.marketCap || 0) - (a.marketCap || 0);
const byMarket = {
  US: pages.filter((p) => p.market === 'US').sort(byMcap),
  IN: pages.filter((p) => p.market === 'IN').sort(byMcap)
};
const keep = new Set(['index.html']);
for (const p of pages) {
  const peers = byMarket[p.market].slice(0, 8).concat(byMarket[p.market === 'US' ? 'IN' : 'US'].slice(0, 4));
  fs.writeFileSync(path.join(OUT, `${p.slug}.html`), stockPage(p, peers));
  keep.add(`${p.slug}.html`);
}
const asOf = pages.map((p) => p.asOf).sort().pop();
fs.writeFileSync(path.join(OUT, 'index.html'), indexPage(byMarket, asOf));
// A stock dropped from the list must not linger as a stale page.
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(OUT, f));
console.log(`build-stock-pages: ${pages.length} stock pages + index (data as of ${asOf}).`);
