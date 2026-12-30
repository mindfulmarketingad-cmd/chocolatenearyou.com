/* Site-wide: mobile nav, today's row in hours tables, AdSense slot init, directions links. */
(function () {
  'use strict';

  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('main-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Below-fold photos ship as data-src so they do not compete with the LCP image.
  // Copy them into src when the reserved box nears the viewport, after LCP.
  (function loadNearbyImages() {
    var imgs = document.querySelectorAll('img[data-src]');
    if (!imgs.length) return;

    function hydrate(img) {
      var srcset = img.getAttribute('data-srcset');
      var src = img.getAttribute('data-src');
      if (srcset) img.setAttribute('srcset', srcset);
      if (src) img.setAttribute('src', src);
      img.removeAttribute('data-src');
      img.removeAttribute('data-srcset');
    }

    function start() {
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (!entries[i].isIntersecting) continue;
            hydrate(entries[i].target);
            io.unobserve(entries[i].target);
          }
        }, { rootMargin: '120px' });
        for (var j = 0; j < imgs.length; j++) io.observe(imgs[j]);
      } else {
        for (var k = 0; k < imgs.length; k++) hydrate(imgs[k]);
      }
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

  var days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var today = days[new Date().getDay()];
  document.querySelectorAll('[data-hours] tr[data-day="' + today + '"]').forEach(function (row) {
    row.classList.add('is-today');
  });

  // Back-to-top button on long pages (state lists run to hundreds of shops).
  if (document.documentElement.scrollHeight > window.innerHeight * 4) {
    var top = document.createElement('button');
    top.type = 'button';
    top.className = 'to-top';
    top.setAttribute('aria-label', 'Back to top');
    top.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
    top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(top);
    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        top.classList.toggle('is-visible', window.scrollY > window.innerHeight * 1.5);
        ticking = false;
      });
    }, { passive: true });
  }

  // One push per <ins>, after the page has parsed. Slots keep their
  // reserved height whether or not an ad fills.
  var slots = document.querySelectorAll('ins.adsbygoogle');
  for (var i = 0; i < slots.length; i++) {
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* blocked */ }
  }

  // Directions: default href is Google Maps. iPhone/iPad rewrite to Apple Maps.
  // Mobile stays in the same tab so the OS can open the native app.
  var ua = navigator.userAgent || '';
  var appleMaps = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var mobileMaps = appleMaps || /Android/i.test(ua) || (navigator.userAgentData && navigator.userAgentData.mobile) || /Mobi|Mobile|webOS|BlackBerry|Opera Mini/i.test(ua);

  function appleDirectionsHref(link) {
    var lat = link.getAttribute('data-lat');
    var lng = link.getAttribute('data-lng');
    var address = link.getAttribute('data-address') || '';
    var name = link.getAttribute('data-name') || '';
    var dest = '';
    if (lat && lng && isFinite(Number(lat)) && isFinite(Number(lng))) dest = lat + ',' + lng;
    else if (address) dest = encodeURIComponent(address);
    if (!dest) return '';
    var href = 'https://maps.apple.com/?daddr=' + dest;
    if (name) href += '&q=' + encodeURIComponent(name);
    return href;
  }

  function enhanceDirections(root) {
    var links = (root || document).querySelectorAll('a[data-directions]');
    for (var d = 0; d < links.length; d++) {
      var link = links[d];
      if (appleMaps) {
        var appleHref = appleDirectionsHref(link);
        if (appleHref) link.setAttribute('href', appleHref);
      }
      if (mobileMaps) {
        link.removeAttribute('target');
      } else {
        link.setAttribute('target', '_blank');
        var rel = link.getAttribute('rel') || '';
        if ((' ' + rel + ' ').indexOf(' noopener ') === -1) rel += (rel ? ' ' : '') + 'noopener';
        if ((' ' + rel + ' ').indexOf(' noreferrer ') === -1) rel += ' noreferrer';
        link.setAttribute('rel', rel.trim());
      }
    }
  }

  enhanceDirections(document);
})();
