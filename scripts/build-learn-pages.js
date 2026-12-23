#!/usr/bin/env node
/*
 * build-learn-pages.js — the /learn/ reference hub.
 *
 * WHY THIS EXISTS
 *
 * The calculators answer "work this out for me". These pages answer the
 * question a person asks before they know a calculator exists: what is XIRR,
 * what is a CAS, how does that score work. That search happens on Google and
 * in ChatGPT, and the site had nothing to meet it with.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *
 * It does not duplicate a calculator guide. /calculators/rent-vs-buy is 2,348
 * words on rent versus buy; a /learn/rent-vs-buy would compete with it for the
 * same query and split the signal between two pages. Before adding a page
 * here, check that no calculator guide already owns the term.
 *
 * HOW IT WORKS
 *
 * One markdown file per page in content/learn/, with front matter:
 *
 *   title:       the <h1> and the basis of <title>
 *   description: the meta description, and the hub's summary line
 *   related:     comma-separated slugs, rendered as sibling links
 *
 * Headings under the final "## Common questions" become FAQPage structured
 * data, which is how these pages earn an expanded search result.
 *
 * Styling reuses guide.css rather than introducing a stylesheet, so a learn
 * page and a calculator guide stay in step by construction.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { render } = require('./render-markdown');

const root = path.resolve(__dirname, '..', 'public');
const SRC = path.resolve(__dirname, '..', 'content', 'learn');
const OUT = path.join(root, 'learn');
const SITE = 'https://dhan-x.com';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

/** Front matter + rendered body for one page. */
function readPage(slug) {
  const f = path.join(SRC, slug + '.md');
  let md = fs.readFileSync(f, 'utf8').trim();
  const meta = {};
  const fm = md.match(/^---\n([\s\S]*?)\n---\s*/);
  if (fm) {
    fm[1].split('\n').forEach((line) => {
      const m = line.match(/^([a-z]+):\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
    });
    md = md.slice(fm[0].length).trim();
  }
  if (!meta.title || !meta.description) {
    throw new Error(`${slug}.md needs both title and description in its front matter`);
  }
  const doc = render(md);
  return { slug, meta, doc };
}

/**
 * Question/answer pairs for FAQPage, taken from the h3s under the last h2.
 *
 * Read from the rendered HTML rather than the markdown so that what ends up in
 * the structured data is exactly what a reader sees. Google treats a mismatch
 * between the two as a reason to drop the rich result.
 */
function faqPairs(html) {
  const tail = html.split(/<h2[^>]*>Common questions<\/h2>/i)[1];
  if (!tail) return [];
  const out = [];
  const re = /<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3|$)/g;
  let m;
  while ((m = re.exec(tail))) {
    const q = m[1].replace(/<[^>]+>/g, '').trim();
    const a = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (q && a) out.push([q, a]);
  }
  return out;
}

// guide.css styles these cards via .guide-related-card, and carries a comment
// explaining that an <a> without that class inherits the site's link colour and
// renders as bright blue underlined text on this background. Keep the class.
const NAV = `<nav><a href="/" class="nav-logo"><img src="/images/dhanx-logo-nav.png" alt="Dhan-X"></a><div class="nav-links"><a class="nav-link" href="/calculators/">Free calculators</a><a class="nav-link" href="/stocks/">Stocks</a><a class="nav-link" href="/#pricing">Pricing</a><a class="nav-link" href="/blog">Blogs &amp; Media</a><a class="nav-link" href="/buffett-munger-quotes">Inspiring quotes</a><a class="nav-link" href="/about">About</a><a class="nav-cta" href="https://app.dhan-x.com/signup.html">Sign up free</a></div></nav>`;

const DISCLAIMER = `<div class="site-disclaimer"><strong>Dhan-X is not a regulated financial entity.</strong> We are not registered with SEBI, the SEC, or any other financial regulator as an investment adviser, research analyst, broker or broker-dealer. You cannot buy, sell or hold investments through Dhan-X. Nothing here is investment, tax or legal advice. <a href="/disclaimer">Full disclaimer</a>.</div>`;

function head(title, desc, canonical, extraLd) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | Dhan-X</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1"><link rel="canonical" href="${canonical}"><meta property="og:type" content="article"><meta property="og:title" content="${esc(title)} | Dhan-X"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canonical}"><link rel="icon" href="/favicon.svg"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,300;1,9..144,400&family=Syne:wght@400;500;600;700&family=Inter:wght@300;400;500&display=swap" rel="stylesheet"><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/theme.css?v=2"><link rel="stylesheet" href="/css/guide.css"><script type="application/ld+json">${extraLd}</script><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-5T7KS3ST');</script><script async src="https://www.googletagmanager.com/gtag/js?id=G-F8YY70JNNB"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-F8YY70JNNB');</script></head><body><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-5T7KS3ST" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>${NAV}`;
}

const FOOT = `<script src="/js/main.js"></script></body></html>`;

function page(p, all) {
  const canonical = `${SITE}/learn/${p.slug}`;
  const faqs = faqPairs(p.doc.html);
  const graph = [
    {
      '@type': 'Article',
      '@id': `${canonical}#article`,
      headline: p.meta.title,
      description: p.meta.description,
      inLanguage: 'en',
      author: { '@type': 'Organization', name: 'Dhan-X', url: `${SITE}/` },
      publisher: { '@type': 'Organization', name: 'Dhan-X', url: `${SITE}/` },
      mainEntityOfPage: canonical
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Learn', item: `${SITE}/learn/` },
        { '@type': 'ListItem', position: 2, name: p.meta.title, item: canonical }
      ]
    }
  ];
  if (faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a }
      }))
    });
  }
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });

  const sibs = (p.meta.related || '')
    .split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => all.find((x) => x.slug === s))
    .filter(Boolean);
  const related = sibs.length
    ? `<section class="guide-related"><h2>Related</h2><div class="guide-related-grid">${
        sibs.map((s) => `<a class="guide-related-card" href="/learn/${s.slug}"><strong>${esc(s.meta.title)}</strong><span>${esc(s.meta.description)}</span></a>`).join('')
      }</div></section>`
    : '';

  return head(p.meta.title, p.meta.description, canonical, ld) +
    `<main class="guide"><p class="guide-crumb"><a href="/learn/">Learn</a></p><p class="guide-eyebrow">Reference</p><h1>${esc(p.meta.title)}</h1><div class="guide-body">${p.doc.html}</div>${related}${DISCLAIMER}</main>` +
    FOOT;
}

function hub(all) {
  const canonical = `${SITE}/learn/`;
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [{
      '@type': 'CollectionPage',
      '@id': `${canonical}#page`,
      url: canonical,
      name: 'Learn — Dhan-X',
      description: 'Plain explanations of the terms behind cross-border investing.',
      hasPart: all.map((p) => ({
        '@type': 'Article',
        headline: p.meta.title,
        url: `${SITE}/learn/${p.slug}`
      }))
    }]
  });
  const cards = all.map((p) =>
    `<a class="guide-related-card" href="/learn/${p.slug}"><strong>${esc(p.meta.title)}</strong><span>${esc(p.meta.description)}</span></a>`
  ).join('');
  return head(
    'Learn — the terms behind cross-border investing',
    'Plain explanations of the concepts behind investing across India and the US: XIRR, consolidated account statements, quality scoring and more.',
    canonical, ld
  ) + `<main class="guide"><p class="guide-eyebrow">Reference</p><h1>Learn</h1><p class="guide-lede">Plain explanations of the terms that come up when your money sits in more than one country. No jargon for its own sake, and no advice — each page says what a thing is, how it is worked out, and where it misleads.</p><section class="guide-related"><div class="guide-related-grid">${cards}</div></section>${DISCLAIMER}</main>` + FOOT;
}

const slugs = fs.readdirSync(SRC).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''));
const all = slugs.map(readPage).sort((a, b) => a.meta.title.localeCompare(b.meta.title));

fs.mkdirSync(OUT, { recursive: true });
all.forEach((p) => fs.writeFileSync(path.join(OUT, `${p.slug}.html`), page(p, all)));
fs.writeFileSync(path.join(OUT, 'index.html'), hub(all));

console.log(`Generated ${all.length} learn pages + hub`);
all.forEach((p) => {
  const n = faqPairs(p.doc.html).length;
  console.log(`  /learn/${p.slug}  — ${p.doc.text.split(/\s+/).length} words, ${n} FAQ entries`);
});
