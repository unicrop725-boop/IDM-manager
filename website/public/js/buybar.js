/* Sticky buy bar: appears after the first screen, hides while the demo, a chart, a pricing card, call-to-action band or the footer is in view
   (they have their own buy buttons). Does nothing without IntersectionObserver beyond showing after a scroll. */
(function () {
  "use strict";
  var bar = document.getElementById("buybar");
  if (!bar) return;

  var scrolled = false;
  var overlapping = 0;
  var timer = 0;

  function render() {
    var on = scrolled && overlapping === 0;
    if (on) {
      bar.hidden = false;
      // next frame, so the slide-up transition runs
      requestAnimationFrame(function () { bar.classList.add("is-on"); });
    } else {
      bar.classList.remove("is-on");
      clearTimeout(timer);
      timer = setTimeout(function () { if (!bar.classList.contains("is-on")) bar.hidden = true; }, 260);
    }
  }

  function onScroll() {
    var s = (window.scrollY || document.documentElement.scrollTop) > 520;
    if (s !== scrolled) { scrolled = s; render(); }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if ("IntersectionObserver" in window) {
    var seen = new Set();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target);
      });
      overlapping = seen.size;
      render();
    }, { threshold: 0.05 });
    document.querySelectorAll("#demo, #pricing, .pricecard, .band, .cta-box, footer, .lc-fig, .rc-fig, .dn-fig, .ds-grid, .perf-table-wrap, .finder, .cvis, .ar").forEach(function (el) { io.observe(el); });
  }
})();
