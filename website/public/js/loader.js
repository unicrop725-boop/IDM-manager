// Page loader: shown only when a page is still loading after about 0.7 s, so fast loads never see it.
// The page's content is real HTML underneath, so search engines and visitors without JavaScript are not affected.
(function () {
  "use strict";
  var root = document.documentElement;
  var started = Date.now();
  var SHOW_AFTER_MS = 700; // keep in sync with the animation-delay in global.css
  var done = false;

  root.classList.add("is-loading");

  function finish() {
    if (done) return;
    done = true;
    var wasVisible = Date.now() - started > SHOW_AFTER_MS;
    root.classList.remove("is-loading");
    if (wasVisible) {
      // Fade out only if the visitor actually saw the loader.
      root.classList.add("is-loaded");
      setTimeout(function () { root.classList.remove("is-loaded"); }, 400);
    }
  }

  if (document.readyState === "complete") finish();
  else window.addEventListener("load", finish);
  // Never trap the visitor behind the loader: hide it after 6 s whatever happens.
  setTimeout(finish, 6000);
  // Back/forward cache restores the page without a new load event.
  window.addEventListener("pageshow", function (e) { if (e.persisted) finish(); });
})();
