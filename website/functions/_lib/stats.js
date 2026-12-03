// First-party visit counting for the admin dashboard. Needs the D1 binding STATS (schema/stats.sql).
// Privacy: no cookies, no IP address and no user-agent string is stored. To tell "same visitor again today" apart, a one-way
// fingerprint of (secret + day + IP + browser) is kept for the current day only and deleted after 2 days.
// Visitors who send Do Not Track or Global Privacy Control, bots, prefetches and the signed-in admin are not counted.

// Dashboard days follow this time zone (India: UTC+5:30). Change it here if the owner moves.
export const TZ_OFFSET_MIN = 330;

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pagespeed|gtmetrix|monitor|uptime|pingdom|curl|wget|python|java\/|go-http|axios|node-fetch|okhttp|httpclient|scrapy|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|reqwest|libwww/i;

export const dayOf = (tsSeconds) => new Date(tsSeconds * 1000 + TZ_OFFSET_MIN * 60000).toISOString().slice(0, 10);

function parseUA(ua) {
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone|ipod/i.test(ua) ? "mobile" : "desktop";
  let browser = "Other";
  if (/edg(e|a|ios)?\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/chrome|crios|chromium/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua)) browser = "Safari";
  let os = "Other";
  if (/windows/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/cros/i.test(ua)) os = "ChromeOS";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux|x11/i.test(ua)) os = "Linux";
  return { device, browser, os };
}

function referrerOf(request, url) {
  const q = (url.searchParams.get("utm_source") || url.searchParams.get("ref") || "").trim().toLowerCase();
  if (q) return q.slice(0, 60);
  const raw = request.headers.get("Referer");
  if (!raw) return "";
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
    return host === url.hostname.replace(/^www\./, "").toLowerCase() ? "" : host.slice(0, 60);
  } catch {
    return "";
  }
}

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function writeEvent(env, ev, fingerprintInput) {
  let isnew = 0;
  if (ev.type === "view") {
    const h = toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintInput))).slice(0, 32);
    const r = await env.STATS.prepare("INSERT OR IGNORE INTO seen (day, h) VALUES (?, ?)").bind(ev.day, h).run();
    isnew = r?.meta?.changes === 1 ? 1 : 0;
  }
  await env.STATS.prepare(
    "INSERT INTO events (ts, day, type, path, country, ref, device, browser, os, isnew) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(ev.ts, ev.day, ev.type, ev.path, ev.country, ev.ref, ev.device, ev.browser, ev.os, isnew)
    .run();
  if (Math.random() < 0.02) {
    await env.STATS.prepare("DELETE FROM seen WHERE day < ?").bind(dayOf(ev.ts - 2 * 86400)).run();
  }
}

/** Counts one visit if it qualifies. Never throws and never delays the response (work continues after it is sent). */
export function countVisit(context, response, pathname) {
  try {
    const { request, env } = context;
    if (!env.STATS || request.method !== "GET" || response.status !== 200) return;
    const h = request.headers;
    if (h.get("DNT") === "1" || h.get("Sec-GPC") === "1") return;
    if (/prefetch|prerender/i.test((h.get("Purpose") || "") + (h.get("Sec-Purpose") || ""))) return;
    if (/(?:^|;\s*)bg_admin=/.test(h.get("Cookie") || "")) return; // the owner's own visits
    const ua = h.get("User-Agent") || "";
    if (!ua || BOT.test(ua)) return;

    const ctype = response.headers.get("Content-Type") || "";
    const isDownload = /^\/downloads\/.+\.(exe|msi|zip|dmg)$/i.test(pathname);
    const isPage = ctype.includes("text/html");
    if (!isDownload && !isPage) return;
    if (isDownload) {
      const range = h.get("Range");
      if (range && !/^bytes=0-/.test(range)) return; // resumed or segmented downloads are not new downloads
    }

    const url = new URL(request.url);
    const ts = Math.floor(Date.now() / 1000);
    const ua2 = parseUA(ua);
    const ev = {
      ts,
      day: dayOf(ts),
      type: isDownload ? "download" : "view",
      path: (pathname.replace(/\/index\.html$/, "/") || "/").slice(0, 120),
      country: (request.cf && request.cf.country) || "",
      ref: referrerOf(request, url),
      ...ua2,
    };
    const ip = h.get("CF-Connecting-IP") || "";
    const input = `${env.SESSION_SECRET || "x"}|${ev.day}|${ip}|${ua}`;
    context.waitUntil(writeEvent(env, ev, input).catch(() => {}));
  } catch {
    /* counting must never break the site */
  }
}

const lastDays = (n) => {
  const out = [];
  const now = Math.floor(Date.now() / 1000);
  for (let i = n - 1; i >= 0; i--) out.push(dayOf(now - i * 86400));
  return out;
};

/** Everything the dashboard shows, for the last `days` days (and the same length before, for the % change). */
export async function readStats(env, days) {
  const now = Math.floor(Date.now() / 1000);
  const list = lastDays(days);
  const from = list[0];
  const prevFrom = dayOf(now - (2 * days - 1) * 86400);
  const q = (sql, ...b) => env.STATS.prepare(sql).bind(...b);

  const [series, pages, countries, sources, devices, browsers, systems, dls, recent, meta, live] = (
    await env.STATS.batch([
      q("SELECT day, SUM(type='view') views, SUM(isnew) visitors, SUM(type='download') downloads FROM events WHERE day >= ? GROUP BY day", prevFrom),
      q("SELECT path, COUNT(*) n FROM events WHERE type='view' AND day >= ? GROUP BY path ORDER BY n DESC LIMIT 10", from),
      q("SELECT country k, SUM(isnew) n FROM events WHERE type='view' AND day >= ? AND country <> '' GROUP BY country HAVING n > 0 ORDER BY n DESC LIMIT 10", from),
      q("SELECT ref k, SUM(isnew) n FROM events WHERE type='view' AND day >= ? GROUP BY ref HAVING n > 0 ORDER BY n DESC LIMIT 10", from),
      q("SELECT device k, SUM(isnew) n FROM events WHERE type='view' AND day >= ? GROUP BY device HAVING n > 0 ORDER BY n DESC", from),
      q("SELECT browser k, SUM(isnew) n FROM events WHERE type='view' AND day >= ? GROUP BY browser HAVING n > 0 ORDER BY n DESC LIMIT 6", from),
      q("SELECT os k, SUM(isnew) n FROM events WHERE type='view' AND day >= ? GROUP BY os HAVING n > 0 ORDER BY n DESC LIMIT 6", from),
      q("SELECT path, COUNT(*) n FROM events WHERE type='download' AND day >= ? GROUP BY path ORDER BY n DESC LIMIT 5", from),
      q("SELECT ts, type, path, country, ref, device FROM events ORDER BY id DESC LIMIT 15"),
      q("SELECT MIN(ts) since, COUNT(*) total FROM events"),
      q("SELECT COUNT(*) n FROM events WHERE type='view' AND ts >= ?", now - 1800),
    ])
  ).map((r) => r.results || []);

  const byDay = new Map(series.map((r) => [r.day, r]));
  const row = (d) => byDay.get(d) || { views: 0, visitors: 0, downloads: 0 };
  const daily = list.map((d) => ({ day: d, views: row(d).views | 0, visitors: row(d).visitors | 0, downloads: row(d).downloads | 0 }));

  const sum = (rows) => rows.reduce((a, r) => ({ views: a.views + (r.views | 0), visitors: a.visitors + (r.visitors | 0), downloads: a.downloads + (r.downloads | 0) }), { views: 0, visitors: 0, downloads: 0 });
  const cur = sum(daily);
  const prev = sum(series.filter((r) => r.day < from));

  const buy = (await q("SELECT COUNT(*) n FROM events WHERE type='view' AND path='/buy/' AND day >= ?", from).first())?.n | 0;
  const buyPrev = (await q("SELECT COUNT(*) n FROM events WHERE type='view' AND path='/buy/' AND day >= ? AND day < ?", prevFrom, from).first())?.n | 0;

  return {
    days,
    from,
    tz: "IST",
    totals: { ...cur, buy },
    previous: { ...prev, buy: buyPrev },
    daily,
    pages: pages.map((r) => ({ path: r.path, n: r.n })),
    countries: countries.map((r) => ({ k: r.k, n: r.n })),
    sources: sources.map((r) => ({ k: r.k || "Direct", n: r.n })),
    devices: devices.map((r) => ({ k: r.k, n: r.n })),
    browsers: browsers.map((r) => ({ k: r.k, n: r.n })),
    systems: systems.map((r) => ({ k: r.k, n: r.n })),
    downloads: dls.map((r) => ({ path: r.path, n: r.n })),
    recent: recent.map((r) => ({ ts: r.ts, type: r.type, path: r.path, country: r.country, ref: r.ref, device: r.device })),
    since: meta[0]?.since || null,
    liveViews: live[0]?.n | 0,
    now,
  };
}
