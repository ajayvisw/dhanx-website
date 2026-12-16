/* Shared behaviour for the US paid-search landing pages in /us/.
 *
 * 1. Carries the ad's query string (utm_*, gclid, gbraid, wbraid) on to the
 *    sign-up page, so the visit and the sign-up stay attributed to the ad.
 * 2. Reports CTA clicks to the dataLayer for GTM. Only the button text and
 *    the page name are sent: nothing the visitor typed, and no personal data.
 * 3. Loads a YouTube video only when its play button is clicked, so nothing
 *    from YouTube loads (or sets cookies) for visitors who never press play.
 *    Markup: <div class="vid" data-video-id="..." data-video-title="...">
 *    with a <button> inside. Sends one 'video_play' event.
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

  document.querySelectorAll('.vid[data-video-id]').forEach(function (box) {
    var btn = box.querySelector('button');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var id = box.getAttribute('data-video-id');
      var title = box.getAttribute('data-video-title') || 'Dhan-X video';
      window.dataLayer.push({ event: 'video_play', video_title: title, page: page });
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0';
      f.title = title;
      f.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
      f.allowFullscreen = true;
      box.replaceChildren(f);
    });
  });
})();
