/* Shared behaviour for the US paid-search landing pages in /us/.
 *
 * 1. Carries the ad's query string (utm_*, gclid, gbraid, wbraid) on to the
 *    sign-up page, so the visit and the sign-up stay attributed to the ad.
 * 2. Reports CTA clicks to the dataLayer for GTM. Only the button text and
 *    the page name are sent: nothing the visitor typed, and no personal data.
 *
 * The page names itself with <body data-lp="...">.
 */
(function () {
  window.dataLayer = window.dataLayer || [];
  var page = document.body.getAttribute('data-lp') || 'us_lp';
  var keep = /^(utm_[a-z]+|gclid|gbraid|wbraid)$/;
  var params = new URLSearchParams(location.search);

  document.querySelectorAll('a[data-cta]').forEach(function (a) {
    try {
      var u = new URL(a.href);
      params.forEach(function (v, k) { if (keep.test(k)) u.searchParams.set(k, v); });
      a.href = u.toString();
    } catch (e) { /* leave the link as written */ }
    a.addEventListener('click', function () {
      window.dataLayer.push({
        event: a.getAttribute('data-event') || 'cta_click',
        cta_text: a.textContent.trim(),
        page: page
      });
    });
  });
})();
