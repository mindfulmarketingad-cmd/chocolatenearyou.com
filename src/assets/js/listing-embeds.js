/* Listing pages: load the Stay22 map only when its reserved frame nears the viewport. */
(function () {
  'use strict';

  var frames = document.querySelectorAll('[data-stay-embed]');
  if (!frames.length) return;

  function load(frame) {
    var iframe = frame.querySelector('iframe[data-stay-src]');
    var src = iframe && iframe.getAttribute('data-stay-src');
    if (!iframe || !src || iframe.getAttribute('src')) return;
    iframe.src = src;
  }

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
})();
