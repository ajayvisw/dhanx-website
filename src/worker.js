/**
 * dhan-x.com Worker.
 *
 * Static files are served by Cloudflare's asset handling exactly as before;
 * wrangler.jsonc sends only RELAY_PREFIX requests here (run_worker_first), so
 * every page, image and redirect is untouched by this script.
 *
 * What it adds: a first-party relay for PostHog. Safari private browsing,
 * Brave and ad/tracker blockers block PostHog's own domains, so a visitor
 * using one was invisible to PostHog and their later sign-up could not be
 * tied to their visit. Served from dhan-x.com itself, the same requests are
 * not on those block lists.
 *
 *   /r7q/static/*  -> https://us-assets.i.posthog.com/static/*  (the library)
 *   /r7q/array/*   -> https://us-assets.i.posthog.com/array/*   (its project config)
 *   /r7q/*         -> https://us.i.posthog.com/*               (events)
 *
 * The path is deliberately meaningless: block lists match words such as
 * "posthog", "analytics", "track" and "ingest".
 *
 * Privacy: the visitor's cookies for dhan-x.com are NOT forwarded (PostHog
 * does not need them), and only PostHog's two hosts can be reached through
 * this path. This relay is for the marketing site; the app never uses it.
 */
const RELAY_PREFIX = '/r7q';
const API_HOST = 'us.i.posthog.com';
const ASSET_HOST = 'us-assets.i.posthog.com';

// Request headers worth passing on. Everything else (Cookie included) is dropped.
const FORWARD_HEADERS = ['content-type', 'content-encoding', 'accept', 'accept-encoding',
  'accept-language', 'user-agent', 'origin', 'referer'];

export async function relay(request) {
  const url = new URL(request.url);
  const rest = url.pathname.slice(RELAY_PREFIX.length) || '/';
  const host = (rest.startsWith('/static/') || rest.startsWith('/array/')) ? ASSET_HOST : API_HOST;
  const target = 'https://' + host + rest + url.search;

  const headers = new Headers();
  for (const name of FORWARD_HEADERS) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  // PostHog uses the visitor's IP only for country-level location.
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) headers.set('x-forwarded-for', ip);

  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;

  const res = await fetch(target, init);
  const out = new Response(res.body, res);
  out.headers.delete('set-cookie');
  return out;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === RELAY_PREFIX || path.startsWith(RELAY_PREFIX + '/')) {
      try {
        return await relay(request);
      } catch (_e) {
        return new Response('', { status: 502 });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
