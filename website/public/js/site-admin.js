/* Admin panel: dashboard (visits, charts) and the "hide the site" switch.
   Kept as its own file because the site's Content-Security-Policy does not allow inline scripts.
   Everything is drawn with DOM calls and textContent (no innerHTML), so stored data can never run as code. */
(function () {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- tiny DOM helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  var fmt = new Intl.NumberFormat("en-US");
  function compact(n) { return n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k" : fmt.format(n); }

  var regionNames = null;
  try { regionNames = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { /* older browser: show the code */ }
  function countryName(code) { try { return (regionNames && regionNames.of(code)) || code; } catch (e) { return code; } }
  /* Windows draws flag emoji as two letters, so a plain country-code badge is used everywhere. */
  function ccBadge(code) { return el("span", "sa-cc", /^[A-Z]{2}$/.test(code) ? code : "--"); }

  function ago(ts) {
    var s = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    return Math.floor(s / 86400) + " d ago";
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dayLabel(iso) { var p = iso.split("-"); return parseInt(p[2], 10) + " " + MONTHS[parseInt(p[1], 10) - 1]; }
  function dayLong(iso) { return dayLabel(iso) + " " + iso.slice(0, 4); }

  /* ---------- api ---------- */
  function api(path, opts) {
    opts = opts || {};
    opts.credentials = "same-origin";
    return fetch(path, opts).then(function (r) {
      if (r.status === 401) { location.replace("/admin/login/"); throw new Error("signed out"); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed"); return j; });
    });
  }

  /* ---------- tabs ---------- */
  var tabBtns = document.querySelectorAll(".sa-tabs button");
  function openTab(name) {
    if (name !== "overview" && name !== "site" && name !== "comments") name = "overview";
    for (var i = 0; i < tabBtns.length; i++) tabBtns[i].classList.toggle("is-active", tabBtns[i].getAttribute("data-tab") === name);
    $("tab-overview").hidden = name !== "overview";
    $("tab-site").hidden = name !== "site";
    $("tab-comments").hidden = name !== "comments";
    if (name === "comments") loadComments();
    if (location.hash.slice(1) !== name) history.replaceState(null, "", "#" + name);
  }
  for (var t = 0; t < tabBtns.length; t++) tabBtns[t].addEventListener("click", function () { openTab(this.getAttribute("data-tab")); });

  /* ---------- comments and reviews ---------- */
  var cmBusy = false;
  function cmWhere(page) { return page === "home" ? "Home page" : page.replace(/^blog\//, "Blog: "); }
  function cmBadge(n) { var b = $("cm-count"); b.textContent = n; b.hidden = !n; }
  function cmAct(id, action) {
    return api("/api/admin/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id, action: action }) });
  }
  function drawComments(d) {
    var box = $("cm-list");
    clear(box);
    cmBadge(d.pending);
    $("cm-note").textContent = d.comments.length ? d.pending + " waiting for your review, " + (d.comments.length - d.pending) + " published." : "No comments yet.";
    d.comments.forEach(function (c) {
      var card = el("article", "sa-card sa-cm" + (c.status === "pending" ? " is-pending" : ""));
      var head = el("div", "sa-cm-head");
      head.appendChild(el("b", null, c.name));
      if (c.rating) head.appendChild(el("span", "sa-cm-stars", "★".repeat(c.rating) + "☆".repeat(5 - c.rating)));
      head.appendChild(el("span", "sa-cm-tag " + c.status, c.status === "pending" ? "Waiting" : "Published"));
      card.appendChild(head);
      card.appendChild(el("p", "sa-cm-body", c.body));
      var foot = el("div", "sa-cm-foot");
      foot.appendChild(el("span", "sa-muted", cmWhere(c.page) + " · " + ago(c.created_at)));
      var acts = el("div", "sa-cm-acts");
      function btn(label, action, cls) {
        var b = el("button", "sa-ghost " + (cls || ""), label);
        b.type = "button";
        b.addEventListener("click", function () {
          if (cmBusy) return;
          if (action === "delete" && !confirm("Delete this comment for good?")) return;
          cmBusy = true; b.disabled = true;
          cmAct(c.id, action).then(loadComments).catch(function (e) { $("cm-err").textContent = e.message; }).then(function () { cmBusy = false; });
        });
        acts.appendChild(b);
      }
      if (c.status === "pending") btn("Approve and publish", "approve", "sa-ok"); else btn("Unpublish", "unapprove");
      btn("Delete", "delete", "sa-bad");
      foot.appendChild(acts);
      card.appendChild(foot);
      box.appendChild(card);
    });
  }
  function loadComments() {
    $("cm-err").textContent = "";
    return api("/api/admin/comments").then(drawComments).catch(function (e) { if (e.message !== "signed out") $("cm-err").textContent = "Could not load comments. " + e.message; });
  }
  $("cm-refresh").addEventListener("click", loadComments);

  /* ---------- site visibility ---------- */
  var on = false;
  function showState(state) {
    on = state.on === true;
    var badge = $("badge");
    badge.textContent = on ? "Hidden" : "Live";
    badge.className = "sa-badge " + (on ? "is-off" : "is-on");
    $("state-text").textContent = on ? "The site is hidden: visitors see \"under maintenance\"." : "The site is live: everyone can see it.";
    var toggle = $("toggle");
    toggle.textContent = on ? "Make the site live" : "Hide the site (under maintenance)";
    toggle.className = on ? "sa-primary" : "sa-danger";
    toggle.disabled = false;
    if (state.message && !$("msg").value) $("msg").value = state.message;
    var pill = $("site-pill");
    pill.className = "sa-pill " + (on ? "is-off" : "is-on");
    pill.lastChild.textContent = on ? "Site hidden" : "Site live";
  }
  $("toggle").addEventListener("click", function () {
    $("err").textContent = "";
    var turnOn = !on;
    if (turnOn && !window.confirm("Hide the whole site from visitors?")) return;
    var btn = this;
    btn.disabled = true;
    api("/api/admin/maintenance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on: turnOn, message: $("msg").value.trim() }),
    }).then(showState).catch(function (e) { btn.disabled = false; $("err").textContent = e.message; });
  });
  function signOut() { fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" }).finally(function () { location.replace("/admin/login/"); }); }
  $("logout").addEventListener("click", signOut);
  $("logout2").addEventListener("click", signOut);

  /* ---------- dashboard state ---------- */
  var range = parseInt(store("sa-range") || "30", 10);
  if ([7, 30, 90].indexOf(range) < 0) range = 30;
  var metric = store("sa-metric") || "visitors";
  if (["visitors", "views", "downloads"].indexOf(metric) < 0) metric = "visitors";
  var data = null;

  function setActive(groupId, attr, value) {
    var bs = $(groupId).querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle("is-active", bs[i].getAttribute(attr) === String(value));
  }
  $("range").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-range]");
    if (!b) return;
    range = parseInt(b.getAttribute("data-range"), 10);
    store("sa-range", String(range));
    setActive("range", "data-range", range);
    load();
  });
  $("metric").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-metric]");
    if (!b) return;
    metric = b.getAttribute("data-metric");
    store("sa-metric", metric);
    setActive("metric", "data-metric", metric);
    if (data) drawChart();
  });
  $("refresh").addEventListener("click", function () { load(); });

  /* ---------- KPI cards with a sparkline ---------- */
  function sparkline(values, cls) {
    var W = 120, H = 34, max = Math.max.apply(null, values.concat([1]));
    var s = svg("svg", { viewBox: "0 0 " + W + " " + H, "class": "sa-spark " + cls, "aria-hidden": "true", preserveAspectRatio: "none" });
    var pts = values.map(function (v, i) { return (values.length < 2 ? W : (i * W) / (values.length - 1)).toFixed(1) + "," + (H - 3 - (v / max) * (H - 8)).toFixed(1); });
    s.appendChild(svg("polyline", { points: pts.join(" "), fill: "none", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }));
    return s;
  }
  function delta(cur, prev) {
    var d = el("span", "sa-delta");
    if (!prev && !cur) { d.textContent = "no change"; d.classList.add("is-flat"); return d; }
    if (!prev) { d.textContent = "new"; d.classList.add("is-up"); return d; }
    var p = Math.round(((cur - prev) / prev) * 100);
    d.textContent = (p > 0 ? "▲ " : p < 0 ? "▼ " : "") + Math.abs(p) + "%";
    d.classList.add(p > 0 ? "is-up" : p < 0 ? "is-down" : "is-flat");
    return d;
  }
  function drawKpis() {
    var box = $("kpis");
    clear(box);
    var t = data.totals, p = data.previous;
    var rate = t.visitors ? Math.round((t.downloads / t.visitors) * 1000) / 10 : 0;
    var cards = [
      { label: "Visitors", value: fmt.format(t.visitors), cur: t.visitors, prev: p.visitors, series: data.daily.map(function (d) { return d.visitors; }), cls: "c1" },
      { label: "Page views", value: fmt.format(t.views), cur: t.views, prev: p.views, series: data.daily.map(function (d) { return d.views; }), cls: "c2" },
      { label: "Installer downloads", value: fmt.format(t.downloads), cur: t.downloads, prev: p.downloads, series: data.daily.map(function (d) { return d.downloads; }), cls: "c3", note: rate + "% of visitors" },
      { label: "Buy page visits", value: fmt.format(t.buy), cur: t.buy, prev: p.buy, series: null, cls: "c4", note: "People who opened /buy/" },
    ];
    cards.forEach(function (c) {
      var card = el("article", "sa-kpi");
      card.appendChild(el("span", "sa-kpi-label", c.label));
      var row = el("div", "sa-kpi-row");
      row.appendChild(el("strong", "sa-kpi-value", c.value));
      if (c.series) row.appendChild(sparkline(c.series, c.cls));
      card.appendChild(row);
      var foot = el("div", "sa-kpi-foot");
      foot.appendChild(delta(c.cur, c.prev));
      foot.appendChild(el("span", "sa-muted", c.note || "vs previous " + data.days + " days"));
      card.appendChild(foot);
      box.appendChild(card);
    });
  }

  /* ---------- main chart ---------- */
  var NAMES = { visitors: "Visitors", views: "Page views", downloads: "Downloads" };
  function niceMax(v) {
    if (v <= 4) return 4;
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / pow;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
  }
  function drawChart() {
    var host = $("chart");
    clear(host);
    var days = data.daily;
    var vals = days.map(function (d) { return d[metric]; });
    var W = 820, H = 300, L = 44, R = 14, T = 14, B = 30;
    var max = niceMax(Math.max.apply(null, vals));
    var iw = W - L - R, ih = H - T - B;
    var x = function (i) { return L + (days.length < 2 ? iw / 2 : (i * iw) / (days.length - 1)); };
    var y = function (v) { return T + ih - (v / max) * ih; };

    var s = svg("svg", { viewBox: "0 0 " + W + " " + H, "class": "sa-svg", role: "img", "aria-label": NAMES[metric] + " per day, last " + data.days + " days" });
    var grid = svg("g", { "class": "sa-grid" });
    for (var g = 0; g <= 4; g++) {
      var gv = (max / 4) * g, gy = y(gv);
      grid.appendChild(svg("line", { x1: L, x2: W - R, y1: gy, y2: gy }));
      var gt = svg("text", { x: L - 8, y: gy + 4, "text-anchor": "end" });
      gt.textContent = compact(Math.round(gv * 10) / 10);
      grid.appendChild(gt);
    }
    s.appendChild(grid);

    var ticks = Math.min(7, days.length), seen = {};
    for (var k = 0; k < ticks; k++) {
      var idx = Math.round((k * (days.length - 1)) / Math.max(1, ticks - 1));
      if (seen[idx]) continue;
      seen[idx] = 1;
      var xt = svg("text", { x: x(idx), y: H - 8, "text-anchor": idx === 0 ? "start" : idx === days.length - 1 ? "end" : "middle", "class": "sa-xl" });
      xt.textContent = dayLabel(days[idx].day);
      s.appendChild(xt);
    }

    var line = vals.map(function (v, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
    var area = line + " L" + x(days.length - 1).toFixed(1) + " " + (T + ih) + " L" + x(0).toFixed(1) + " " + (T + ih) + " Z";
    var defs = svg("defs", {});
    var grad = svg("linearGradient", { id: "sa-fill", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(svg("stop", { offset: "0%", "class": "sa-stop1" }));
    grad.appendChild(svg("stop", { offset: "100%", "class": "sa-stop2" }));
    defs.appendChild(grad);
    s.appendChild(defs);
    s.appendChild(svg("path", { d: area, fill: "url(#sa-fill)", "class": "sa-area" }));
    s.appendChild(svg("path", { d: line, "class": "sa-line", fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" }));

    var guide = svg("line", { "class": "sa-guide", y1: T, y2: T + ih, x1: 0, x2: 0, visibility: "hidden" });
    var dot = svg("circle", { "class": "sa-dot", r: "5", cx: 0, cy: 0, visibility: "hidden" });
    s.appendChild(guide);
    s.appendChild(dot);
    var hit = svg("rect", { x: L, y: T, width: iw, height: ih, fill: "transparent" });
    s.appendChild(hit);
    host.appendChild(s);

    var tip = el("div", "sa-tip");
    tip.hidden = true;
    host.appendChild(tip);

    function at(evt) {
      var r = s.getBoundingClientRect();
      var px = ((evt.clientX - r.left) / r.width) * W;
      var i = days.length < 2 ? 0 : Math.round(((px - L) / iw) * (days.length - 1));
      i = Math.max(0, Math.min(days.length - 1, i));
      var cx = x(i), cy = y(vals[i]);
      guide.setAttribute("x1", cx); guide.setAttribute("x2", cx); guide.setAttribute("visibility", "visible");
      dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
      clear(tip);
      tip.appendChild(el("b", null, dayLong(days[i].day)));
      tip.appendChild(el("span", null, NAMES[metric] + ": " + fmt.format(vals[i])));
      if (metric !== "views") tip.appendChild(el("small", null, "Page views: " + fmt.format(days[i].views)));
      tip.hidden = false;
      var left = (cx / W) * r.width;
      tip.style.left = Math.min(Math.max(left, 70), r.width - 70) + "px";
      tip.style.top = Math.max(0, (cy / H) * r.height - 62) + "px";
    }
    function off() { guide.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.hidden = true; }
    hit.addEventListener("mousemove", at);
    hit.addEventListener("touchstart", function (e) { at(e.touches[0]); }, { passive: true });
    hit.addEventListener("touchmove", function (e) { at(e.touches[0]); }, { passive: true });
    hit.addEventListener("mouseleave", off);
    hit.addEventListener("touchend", off);
  }

  /* ---------- ranked lists ---------- */
  function drawList(id, rows, label, emptyText) {
    var box = $(id);
    clear(box);
    if (!rows.length) { box.appendChild(el("p", "sa-empty", emptyText || "Nothing yet")); return; }
    var max = rows[0].n || 1;
    rows.forEach(function (r) {
      var item = el("div", "sa-li");
      var top = el("div", "sa-li-top");
      var name = el("span", "sa-li-name");
      label(name, r);
      top.appendChild(name);
      top.appendChild(el("b", null, fmt.format(r.n)));
      item.appendChild(top);
      var bar = el("div", "sa-bar");
      var fill = el("i");
      fill.style.width = Math.max(3, Math.round((r.n / max) * 100)) + "%";
      bar.appendChild(fill);
      item.appendChild(bar);
      box.appendChild(item);
    });
  }
  var plain = function (field) { return function (node, r) { node.textContent = r[field] || "Unknown"; node.title = r[field] || ""; }; };

  /* ---------- devices donut ---------- */
  function drawDonut() {
    var box = $("donut");
    clear(box);
    var rows = data.devices, total = rows.reduce(function (a, r) { return a + r.n; }, 0);
    if (!total) { box.appendChild(el("p", "sa-empty", "Nothing yet")); return; }
    var S = 140, C = S / 2, R = 52, circ = 2 * Math.PI * R, offset = 0;
    var s = svg("svg", { viewBox: "0 0 " + S + " " + S, "class": "sa-donut", role: "img", "aria-label": "Visitors by device" });
    s.appendChild(svg("circle", { cx: C, cy: C, r: R, "class": "sa-donut-bg", fill: "none", "stroke-width": "18" }));
    rows.forEach(function (r, i) {
      var len = (r.n / total) * circ;
      s.appendChild(svg("circle", {
        cx: C, cy: C, r: R, fill: "none", "stroke-width": "18", "class": "sa-dn d" + i,
        "stroke-dasharray": len.toFixed(2) + " " + (circ - len).toFixed(2),
        "stroke-dashoffset": (-offset).toFixed(2),
        transform: "rotate(-90 " + C + " " + C + ")",
      }));
      offset += len;
    });
    var tx = svg("text", { x: C, y: C - 2, "text-anchor": "middle", "class": "sa-dn-n" }); tx.textContent = compact(total); s.appendChild(tx);
    var ty = svg("text", { x: C, y: C + 16, "text-anchor": "middle", "class": "sa-dn-l" }); ty.textContent = "visitors"; s.appendChild(ty);
    box.appendChild(s);
    var legend = el("ul", "sa-legend");
    rows.forEach(function (r, i) {
      var li = el("li");
      li.appendChild(el("i", "d" + i));
      li.appendChild(el("span", null, r.k.charAt(0).toUpperCase() + r.k.slice(1)));
      li.appendChild(el("b", null, Math.round((r.n / total) * 100) + "%"));
      legend.appendChild(li);
    });
    box.appendChild(legend);
  }

  /* ---------- live feed ---------- */
  function drawFeed() {
    var ul = $("feed");
    clear(ul);
    $("live-note").textContent = fmt.format(data.liveViews) + " page view" + (data.liveViews === 1 ? "" : "s") + " in the last 30 min";
    if (!data.recent.length) { var li0 = el("li", "sa-empty", "Waiting for the first visitor"); ul.appendChild(li0); return; }
    data.recent.forEach(function (r) {
      var li = el("li");
      li.appendChild(el("span", "sa-ic " + (r.type === "download" ? "is-dl" : "is-view"), r.type === "download" ? "↓" : "●"));
      var mid = el("div", "sa-feed-mid");
      mid.appendChild(el("span", "sa-feed-path", (r.type === "download" ? "Downloaded " : "") + r.path));
      var meta = (r.country ? countryName(r.country) : "Unknown country") + " · " + (r.ref || "Direct") + (r.device ? " · " + r.device : "");
      mid.appendChild(el("small", null, meta));
      li.appendChild(mid);
      li.appendChild(el("time", null, ago(r.ts)));
      ul.appendChild(li);
    });
  }

  function drawAll() {
    var t = data.totals;
    $("empty").hidden = !(data.since === null);
    $("range-note").textContent = "Last " + data.days + " days (" + dayLabel(data.from) + " to today), compared with the " + data.days + " days before.";
    drawKpis();
    drawChart();
    drawList("l-pages", data.pages, plain("path"), "No page views yet");
    drawList("l-sources", data.sources, plain("k"), "No visitors yet");
    drawList("l-countries", data.countries, function (n, r) { n.appendChild(ccBadge(r.k)); n.appendChild(document.createTextNode(countryName(r.k))); n.title = countryName(r.k); }, "No visitors yet");
    drawDonut();
    drawList("l-browsers", data.browsers, plain("k"), "No data yet");
    drawList("l-systems", data.systems, plain("k"), "");
    drawList("l-downloads", data.downloads, function (n, r) { n.textContent = r.path.replace(/^\/downloads\//, ""); n.title = r.path; }, "No downloads yet");
    drawFeed();
    $("foot").textContent = (data.since ? "Counting since " + new Date(data.since * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) + ". " : "")
      + "Days follow India time (IST). Not counted: bots, visitors who send Do Not Track or Global Privacy Control, and you while signed in. "
      + "No cookies, IP addresses or browser strings are stored. Google Analytics runs separately on the public pages, so its numbers will differ from these.";
  }

  var loading = false;
  function load() {
    if (loading) return;
    loading = true;
    $("refresh").disabled = true;
    $("stats-err").textContent = "";
    api("/api/admin/stats?range=" + range)
      .then(function (d) { data = d; drawAll(); })
      .catch(function (e) { if (e.message !== "signed out") $("stats-err").textContent = "Could not load the statistics. " + e.message; })
      .then(function () { loading = false; $("refresh").disabled = false; });
  }
  setInterval(function () { if (!document.hidden && !$("tab-overview").hidden) load(); }, 60000);
  window.addEventListener("resize", function () { /* the SVG scales by itself; only the tooltip needs a reset */ var t = document.querySelector(".sa-tip"); if (t) t.hidden = true; });

  /* ---------- start ---------- */
  setActive("range", "data-range", range);
  setActive("metric", "data-metric", metric);
  fetch("/api/admin/session", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (s) {
      if (!s || !s.admin) { location.replace("/admin/login/"); return null; }
      $("panel").hidden = false;
      openTab(location.hash.slice(1));
      load();
      if (location.hash.slice(1) !== "comments") api("/api/admin/comments").then(function (d) { cmBadge(d.pending); }).catch(function () {});
      return api("/api/admin/maintenance").then(showState);
    })
    .catch(function (e) { if (e.message !== "signed out") { $("panel").hidden = false; $("err").textContent = "Could not load the current state. " + e.message; } });
})();
