/* "Find your match" picker on /compare/. Progressive enhancement: without this file the page still shows every product card and
   the full table. Data comes from the page (data-payload); all text is written with textContent, never as HTML.
   Marks: y = stated by the vendor, n = known not to be so, u = not stated on its page. */
(function () {
  "use strict";
  var root = document.querySelector("[data-finder]");
  if (!root) return;
  var data;
  try { data = JSON.parse(root.getAttribute("data-payload")); } catch (e) { return; }

  var chips = [].slice.call(root.querySelectorAll(".fchip"));
  var presetsBar = root.querySelector(".finder-presets");
  var presetBtns = [].slice.call(root.querySelectorAll(".fpreset"));
  var clearBtn = root.querySelector(".finder-clear");
  var cardsBox = root.querySelector(".finder-cards");
  var cards = {};
  [].forEach.call(cardsBox.querySelectorAll(".fcard"), function (c) { cards[c.getAttribute("data-id")] = c; });
  var basics = {};
  Object.keys(cards).forEach(function (id) { basics[id] = cards[id].querySelector(".fcard-note"); });

  var selected = [];
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SYMBOL = { y: "✓", n: "✕", u: "?" };
  var WORD = { y: "Stated", n: "No", u: "Not stated" };

  function needByKey(k) { return data.needs.filter(function (n) { return n.key === k; })[0]; }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function score(idx) {
    var y = 0, n = 0, u = 0;
    selected.forEach(function (k) {
      var m = needByKey(k).marks.charAt(idx);
      if (m === "y") y++; else if (m === "n") n++; else u++;
    });
    return { y: y, n: n, u: u };
  }

  function render() {
    var total = selected.length;
    clearBtn.hidden = total === 0;
    chips.forEach(function (c) { c.setAttribute("aria-pressed", selected.indexOf(c.getAttribute("data-key")) >= 0 ? "true" : "false"); });
    presetBtns.forEach(function (b) {
      var keys = b.getAttribute("data-keys").split(",");
      var on = total === keys.length && keys.every(function (k) { return selected.indexOf(k) >= 0; });
      b.classList.toggle("is-on", on);
    });

    var order = data.products.map(function (p, i) { return { p: p, i: i, s: score(i) }; });
    if (total) {
      order.sort(function (a, b) { return (b.s.y - a.s.y) || (a.s.n - b.s.n) || (a.i - b.i); });
    }

    order.forEach(function (o, pos) {
      var card = cards[o.p.id];
      // rebuild the dynamic body, keep the header
      var old = card.querySelector(".fbody");
      if (old) card.removeChild(old);
      var note = basics[o.p.id];
      if (!total) {
        note.hidden = false;
        card.classList.remove("is-top");
        card.style.removeProperty("--p");
        cardsBox.appendChild(card);
        return;
      }
      note.hidden = true;
      var body = el("div", "fbody");
      var ring = el("div", "fring");
      ring.style.setProperty("--p", total ? Math.round((o.s.y / total) * 100) : 0);
      var rt = el("div", "fring-in");
      rt.appendChild(el("b", "", String(o.s.y)));
      rt.appendChild(el("span", "", "of " + total));
      ring.appendChild(rt);
      body.appendChild(ring);
      var list = el("ul", "fneeds");
      selected.forEach(function (k) {
        var n = needByKey(k);
        var mk = n.marks.charAt(o.i);
        var li = el("li", "fneed " + mk);
        li.appendChild(el("i", "fm " + mk, SYMBOL[mk]));
        var t = el("span", "", n.label);
        li.appendChild(t);
        li.appendChild(el("em", "", WORD[mk]));
        list.appendChild(li);
      });
      body.appendChild(list);
      card.appendChild(body);
      card.classList.toggle("is-top", pos === 0 && o.s.y > 0 && (order.length < 2 || o.s.y > order[1].s.y));
      cardsBox.appendChild(card); // re-orders the cards by score
    });

    // a quiet nudge after the cards settle
    if (!reduce) {
      cardsBox.classList.remove("pulse");
      void cardsBox.offsetWidth;
      cardsBox.classList.add("pulse");
    }
  }

  function toggle(key) {
    var i = selected.indexOf(key);
    if (i >= 0) selected.splice(i, 1); else selected.push(key);
    render();
  }

  chips.forEach(function (c) { c.addEventListener("click", function () { toggle(c.getAttribute("data-key")); }); });
  presetBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      var keys = b.getAttribute("data-keys").split(",");
      var same = selected.length === keys.length && keys.every(function (k) { return selected.indexOf(k) >= 0; });
      selected = same ? [] : keys.slice();
      render();
    });
  });
  clearBtn.addEventListener("click", function () { selected = []; render(); });

  presetsBar.hidden = false;
  root.classList.add("is-live");
  render();
})();
