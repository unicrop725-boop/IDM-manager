/* Comment and review boxes (src/components/Comments.astro). Loads approved comments from /api/comments and sends new ones for review.
   Everything is written to the page as plain text, never as HTML. */
(function () {
  "use strict";
  var boxes = document.querySelectorAll(".cm[data-page]");
  if (!boxes.length || !window.fetch) return;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function stars(n) { return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n); }
  function when(sec) {
    try { return new Date(sec * 1000).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" }); } catch (e) { return ""; }
  }

  boxes.forEach(function (box) {
    var page = box.getAttribute("data-page");
    var list = box.querySelector(".cm-list");
    var summary = box.querySelector(".cm-summary");
    var form = box.querySelector(".cm-form");
    var status = box.querySelector(".cm-status");
    var submit = form.querySelector("button[type=submit]");
    var opened = Date.now();

    function show(d) {
      while (list.firstChild) list.removeChild(list.firstChild);
      (d.comments || []).forEach(function (c) {
        var li = el("li", "cm-item");
        var head = el("div", "cm-head");
        head.appendChild(el("b", null, c.name));
        if (c.rating) {
          var s = el("span", "cm-stars", stars(c.rating));
          s.setAttribute("role", "img");
          s.setAttribute("aria-label", c.rating + " out of 5");
          head.appendChild(s);
        }
        head.appendChild(el("time", "cm-date", when(c.at)));
        li.appendChild(head);
        li.appendChild(el("p", "cm-text", c.text));
        list.appendChild(li);
      });
      if (d.count) {
        var t = d.count + (d.count === 1 ? " comment" : " comments");
        if (d.average && d.rated >= 3) t += " · average rating " + d.average + " out of 5 from " + d.rated + " ratings";
        summary.textContent = t;
        summary.hidden = false;
      }
    }

    fetch("/api/comments?page=" + encodeURIComponent(page), { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d) show(d); })
      .catch(function () {});

    function say(msg, ok) {
      status.textContent = msg;
      status.className = "cm-status " + (ok ? "is-ok" : "is-bad");
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = form.elements.text.value.trim();
      if (text.length < 10) { say("Please write at least 10 characters.", false); form.elements.text.focus(); return; }
      submit.disabled = true;
      say("Sending…", true);
      fetch("/api/comments", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: page,
          name: form.elements.name.value,
          rating: form.elements.rating.value,
          text: text,
          website: form.elements.website.value,
          t: Date.now() - opened
        })
      })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (res.ok) {
            say(res.j.message || "Thank you! Your comment will appear after we review it.", true);
            form.elements.text.value = "";
            form.elements.rating.value = "";
          } else {
            say(res.j.error || "Could not send. Please try again.", false);
          }
        })
        .catch(function () { say("Could not send. Check your connection and try again.", false); })
        .then(function () { submit.disabled = false; });
    });
  });
})();
