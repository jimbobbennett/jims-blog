// Scroll-triggered animations for the scroll-video shortcode.
//
// Each .scroll-video holds a <video>. It shows its first frame until it scrolls into
// view, then plays once from the start and holds on its last frame. It rewinds when it
// leaves the view, so it plays again next time. Without IntersectionObserver, it plays
// straight away. When the reader has asked for reduced motion, it never plays, and
// shows its last frame as a still instead.
(function () {
  'use strict';

  function start(v) {
    v.muted = true; // Browsers only autoplay muted video, so set it on the element too.
    v.currentTime = 0;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  function rewind(v) {
    v.pause();
    v.currentTime = 0;
  }

  function showLastFrame(v) {
    var seek = function () {
      if (v.duration) v.currentTime = Math.max(0, v.duration - 0.05);
    };
    v.pause();
    if (v.readyState >= 1) seek();
    else v.addEventListener('loadedmetadata', seek, { once: true });
  }

  function init() {
    var wrappers = document.querySelectorAll('.scroll-video');
    if (!wrappers.length) return;

    var reduce = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var videosOf = function (w) { return w.querySelectorAll('video'); };
    var each = function (w, fn) { Array.prototype.forEach.call(videosOf(w), fn); };

    if (reduce) {
      Array.prototype.forEach.call(wrappers, function (w) { each(w, showLastFrame); });
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      Array.prototype.forEach.call(wrappers, function (w) { each(w, start); });
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        each(entry.target, entry.isIntersecting ? start : rewind);
      });
    }, { threshold: 0.5 });

    Array.prototype.forEach.call(wrappers, function (w) { observer.observe(w); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
