/* Interactive charts. Progressive enhancement: every chart is a complete static SVG without this file.
   - Line charts: hover, touch or arrow keys show a crosshair with exact values; legend items hide/show lines;
     "Replay" redraws the lines as a race (also once when first scrolled into view).
   - Scenario tabs (.chart-stack[data-tabs]) show one chart at a time.
   - Any element with data-tip="Title|line|line" gets a tooltip on hover, touch or keyboard focus.
   Text is always written with textContent, never as HTML. */
(function () {
  "use strict";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SVGNS = "http://www.w3.org/2000/svg";

  /* ---------- the shared tooltip ---------- */
  var tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.hidden = true;
  tip.setAttribute("role", "status");
  document.body.appendChild(tip);

  function clearTip() { while (tip.firstChild) tip.removeChild(tip.firstChild); }

  /** rows: [{title:true,text} | {cls,label,value,sub}] */
  function showTip(rows, cx, cy) {
    clearTip();
    rows.forEach(function (r) {
      var el = document.createElement("div");
      if (r.title) {
        el.className = "ct-title";
        el.textContent = r.text;
      } else if (r.cls) {
        el.className = "ct-row";
        var sw = document.createElement("i");
        sw.className = "ct-sw " + r.cls;
        var nm = document.createElement("span");
        nm.className = "ct-name";
        nm.textContent = r.label;
        var vl = document.createElement("b");
        vl.textContent = r.value;
        el.appendChild(sw); el.appendChild(nm); el.appendChild(vl);
        if (r.sub) { var sb = document.createElement("em"); sb.textContent = r.sub; el.appendChild(sb); }
      } else {
        el.className = "ct-line";
        el.textContent = r.text;
      }
      tip.appendChild(el);
    });
    tip.hidden = false;
    var pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    var x = cx + pad, y = cy - h - 10;
    if (x + w > window.innerWidth - 8) x = cx - w - pad;
    if (x < 8) x = 8;
    if (y < 8) y = cy + 18;
    if (y + h > window.innerHeight - 8) y = window.innerHeight - h - 8;
    tip.style.left = Math.round(x) + "px";
    tip.style.top = Math.round(y) + "px";
  }
  function hideTip() { tip.hidden = true; }

  /* ---------- generic data-tip (bars, dots, donut, ratio rows) ---------- */
  function tipRowsFrom(text) {
    return text.split("|").map(function (t, i) { return i === 0 ? { title: true, text: t } : { text: t }; });
  }
  function bind(root) {
    root.addEventListener("pointerover", function (e) {
      var t = e.target.closest && e.target.closest("[data-tip]");
      if (t && root.contains(t)) showTip(tipRowsFrom(t.getAttribute("data-tip")), e.clientX, e.clientY);
    });
    root.addEventListener("pointermove", function (e) {
      var t = e.target.closest && e.target.closest("[data-tip]");
      if (t && !tip.hidden) showTip(tipRowsFrom(t.getAttribute("data-tip")), e.clientX, e.clientY);
    });
    root.addEventListener("pointerout", function (e) {
      var t = e.target.closest && e.target.closest("[data-tip]");
      if (t && !(e.relatedTarget && t.contains(e.relatedTarget))) hideTip();
    });
    root.addEventListener("focusin", function (e) {
      var t = e.target.closest && e.target.closest("[data-tip]");
      if (!t) return;
      var r = t.getBoundingClientRect();
      showTip(tipRowsFrom(t.getAttribute("data-tip")), r.left + r.width / 2, r.top);
    });
    root.addEventListener("focusout", hideTip);
  }
  bind(document);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });
  window.addEventListener("scroll", hideTip, { passive: true });

  /* ---------- line charts ---------- */
  function parsePts(s) {
    return s.split(";").map(function (p) { var a = p.split(","); return [parseFloat(a[0]), parseFloat(a[1])]; });
  }
  function valueAt(pts, x) {
    var last = pts[pts.length - 1];
    if (x >= last[0]) return { v: last[1], done: true, at: last[0] };
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        var f = b[0] === a[0] ? 1 : (x - a[0]) / (b[0] - a[0]);
        return { v: a[1] + (b[1] - a[1]) * f, done: false };
      }
    }
    return { v: last[1], done: true, at: last[0] };
  }

  function initLine(fig) {
    var svg = fig.querySelector(".lc-svg");
    var hit = fig.querySelector(".lc-hit");
    if (!svg || !hit) return;
    var d = fig.dataset;
    var L = +d.l, T = +d.t, PW = +d.pw, PH = +d.ph, XMAX = +d.xmax, YMAX = +d.ymax;
    var xdec = +d.xdec, ydec = +d.ydec, xunit = d.xunit || "", yunit = d.yunit || "";
    var snap = d.snap === "1";
    var cursor = svg.querySelector(".lc-cursor");
    var cross = svg.querySelector(".lc-cross");
    var clip = svg.querySelector(".lc-clip");
    var series = [].slice.call(svg.querySelectorAll(".lc-series")).map(function (g) {
      var dot = document.createElementNS(SVGNS, "circle");
      dot.setAttribute("class", "lc-dot lc-cur " + g.getAttribute("data-cls"));
      dot.setAttribute("r", "6");
      cursor.appendChild(dot);
      return { g: g, name: g.getAttribute("data-name"), cls: g.getAttribute("data-cls"), pts: parsePts(g.getAttribute("data-pts")), on: true, dot: dot };
    });
    var snapXs = [];
    if (snap) series.forEach(function (s) { s.pts.forEach(function (p) { if (snapXs.indexOf(p[0]) < 0) snapXs.push(p[0]); }); });
    snapXs.sort(function (a, b) { return a - b; });

    var curX = null, playing = false, raf = 0;

    function px(x) { return L + (x / XMAX) * PW; }
    function py(y) { return T + PH - (y / YMAX) * PH; }
    function toClient(sx, sy) {
      var m = svg.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      var pt = svg.createSVGPoint(); pt.x = sx; pt.y = sy;
      var p = pt.matrixTransform(m);
      return { x: p.x, y: p.y };
    }
    function fmt(v, dec) { return v.toFixed(dec); }

    function place(x) {
      curX = x;
      cursor.removeAttribute("hidden");
      cross.setAttribute("x1", px(x)); cross.setAttribute("x2", px(x));
      var rows = [{ title: true, text: (snap ? "" : "At ") + fmt(x, xdec) + xunit }];
      var topY = Infinity;
      series.forEach(function (s) {
        if (!s.on) { s.dot.setAttribute("hidden", ""); return; }
        var r;
        if (snap) {
          var hitPt = null;
          s.pts.forEach(function (p) { if (p[0] === x) hitPt = p; });
          r = { v: hitPt ? hitPt[1] : valueAt(s.pts, x).v, done: false };
        } else {
          r = valueAt(s.pts, x);
        }
        s.dot.removeAttribute("hidden");
        s.dot.setAttribute("cx", px(x)); s.dot.setAttribute("cy", py(r.v));
        topY = Math.min(topY, py(r.v));
        rows.push({ cls: s.cls, label: s.name, value: fmt(r.v, ydec) + yunit, sub: r.done ? "done at " + fmt(r.at, xdec) + xunit : "" });
      });
      var c = toClient(px(x), isFinite(topY) ? topY : T);
      showTip(rows, c.x, c.y);
    }
    function clear() {
      curX = null;
      cursor.setAttribute("hidden", "");
      hideTip();
    }
    function xFromEvent(e) {
      var m = svg.getScreenCTM();
      if (!m) return 0;
      var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      var sp = pt.matrixTransform(m.inverse());
      var x = ((sp.x - L) / PW) * XMAX;
      x = Math.max(0, Math.min(XMAX, x));
      if (snap) {
        var best = snapXs[0], bd = Infinity;
        snapXs.forEach(function (v) { var dd = Math.abs(v - x); if (dd < bd) { bd = dd; best = v; } });
        x = best;
      }
      return x;
    }

    hit.addEventListener("pointermove", function (e) { if (!playing) place(xFromEvent(e)); });
    hit.addEventListener("pointerdown", function (e) { if (!playing) place(xFromEvent(e)); });
    hit.addEventListener("pointerleave", function () { if (!playing) clear(); });
    hit.addEventListener("focus", function () { if (!playing && curX === null) place(snap ? snapXs[0] : 0); });
    hit.addEventListener("blur", function () { if (!playing) clear(); });
    hit.addEventListener("keydown", function (e) {
      if (playing) return;
      var step = XMAX / 60, x = curX === null ? 0 : curX, k = e.key;
      if (k === "ArrowRight" || k === "ArrowLeft") {
        if (snap) {
          var i = snapXs.indexOf(x); if (i < 0) i = 0;
          i = Math.max(0, Math.min(snapXs.length - 1, i + (k === "ArrowRight" ? 1 : -1)));
          x = snapXs[i];
        } else {
          x = Math.max(0, Math.min(XMAX, x + (k === "ArrowRight" ? step : -step)));
        }
        place(x); e.preventDefault();
      } else if (k === "Home") { place(snap ? snapXs[0] : 0); e.preventDefault(); }
      else if (k === "End") { place(snap ? snapXs[snapXs.length - 1] : XMAX); e.preventDefault(); }
      else if (k === "Escape") clear();
    });

    /* legend: hide/show lines (keep at least one) */
    [].forEach.call(fig.querySelectorAll(".lc-key"), function (btn) {
      btn.addEventListener("click", function () {
        var s = series[+btn.getAttribute("data-idx")];
        var onCount = series.filter(function (x) { return x.on; }).length;
        if (s.on && onCount === 1) return;
        s.on = !s.on;
        s.g.classList.toggle("is-off", !s.on);
        btn.setAttribute("aria-pressed", s.on ? "true" : "false");
        if (curX !== null) place(curX);
      });
    });

    /* replay: redraw the lines left to right, with the crosshair and values following */
    var replayBtn = fig.querySelector(".lc-replay");
    function finishReplay() {
      playing = false;
      clip.setAttribute("width", PW + 16);
      clear();
      if (replayBtn) { replayBtn.disabled = false; replayBtn.textContent = "▶ Replay"; }
    }
    function replay() {
      if (!clip || playing) return;
      if (reduce) { finishReplay(); return; }
      playing = true;
      if (replayBtn) { replayBtn.disabled = true; replayBtn.textContent = "Replaying…"; }
      var dur = 6500, t0 = 0;
      function frame(ts) {
        if (!t0) t0 = ts;
        var f = Math.min(1, (ts - t0) / dur);
        var x = f * XMAX;
        clip.setAttribute("width", Math.max(0, px(x) - (L - 8)));
        place(x);
        if (f < 1) raf = requestAnimationFrame(frame); else finishReplay();
      }
      clip.setAttribute("width", 0);
      raf = requestAnimationFrame(frame);
    }
    if (replayBtn) {
      replayBtn.hidden = false;
      replayBtn.addEventListener("click", replay);
    }

    /* play once when first visible */
    if (d.autoplay === "1" && "IntersectionObserver" in window && !reduce) {
      var played = false;
      var io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting && !played) { played = true; io.disconnect(); setTimeout(replay, 250); }
      }, { threshold: 0.55 });
      io.observe(fig);
    }
  }

  /* ---------- scenario tabs ---------- */
  function initTabs(stack) {
    var blocks = [].slice.call(stack.querySelectorAll(":scope > .chart-block[data-tab]"));
    if (blocks.length < 2) return;
    var bar = document.createElement("div");
    bar.className = "chart-tabs";
    bar.setAttribute("role", "tablist");
    var tabs = blocks.map(function (b, i) {
      var t = document.createElement("button");
      t.type = "button";
      t.className = "chart-tab";
      t.setAttribute("role", "tab");
      t.textContent = b.getAttribute("data-tab");
      t.addEventListener("click", function () { select(i); });
      t.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight") { select((i + 1) % blocks.length); tabs[(i + 1) % blocks.length].focus(); e.preventDefault(); }
        if (e.key === "ArrowLeft") { select((i + blocks.length - 1) % blocks.length); tabs[(i + blocks.length - 1) % blocks.length].focus(); e.preventDefault(); }
      });
      bar.appendChild(t);
      return t;
    });
    function select(n) {
      hideTip();
      blocks.forEach(function (b, i) {
        b.hidden = i !== n;
        tabs[i].setAttribute("aria-selected", i === n ? "true" : "false");
        tabs[i].tabIndex = i === n ? 0 : -1;
      });
    }
    stack.insertBefore(bar, stack.firstChild);
    stack.classList.add("has-tabs");
    select(0);
  }

  function init() {
    [].forEach.call(document.querySelectorAll('[data-chart="line"]'), initLine);
    [].forEach.call(document.querySelectorAll(".chart-stack[data-tabs]"), initTabs);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
