/* Listing pages: load Stay22 and the Google Maps minimap only when their
   reserved frames near the viewport, so the embeds do not compete with LCP. */
(function () {
  'use strict';

  function loadIframe(frame, attr) {
    var iframe = frame.querySelector('iframe[' + attr + ']');
    var src = iframe && iframe.getAttribute(attr);
    if (!iframe || !src || iframe.getAttribute('src')) return;
    iframe.src = src;
  }

  function watch(selector, attr) {
    var frames = document.querySelectorAll(selector);
    if (!frames.length) return;

    function load(frame) { loadIframe(frame, attr); }

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (!entries[i].isIntersecting) continue;
          load(entries[i].target);
          io.unobserve(entries[i].target);
        }
      }, { rootMargin: '240px' });
      for (var j = 0; j < frames.length; j++) io.observe(frames[j]);
    } else {
      for (var k = 0; k < frames.length; k++) load(frames[k]);
    }
  }

  function start() {
    watch('[data-stay-embed]', 'data-stay-src');
    watch('[data-map-embed]', 'data-map-src');
  }

  var started = false;
  function go() {
    if (started) return;
    started = true;
    start();
  }
  try {
    var po = new PerformanceObserver(function (list) {
      if (!list.getEntries().length) return;
      po.disconnect();
      go();
    });
    po.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) { /* fall through to timeout */ }
  setTimeout(go, 2000);
})();
