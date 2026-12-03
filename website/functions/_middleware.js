// "Hide the site" switch. When maintenance mode is on (set in /admin/), every page answers 503 "under maintenance",
// except the admin pages and a signed-in admin, who still sees the real site to check it before turning it off.
// If anything goes wrong here (no storage, bad data), the site simply stays up.
import { isAdmin } from "./_lib/auth.js";
import { countVisit } from "./_lib/stats.js";

const ALWAYS_OPEN = [/^\/admin(\/|$)/, /^\/api\/admin(\/|$)/, /^\/robots\.txt$/, /^\/favicon\.ico$/];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function maintenancePage(message) {
  const note = message ? `<p class="note">${esc(message)}</p>` : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>BoltGrab is under maintenance</title>
<style>
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#fafafa;color:#18181b}
main{max-width:460px;text-align:center}
img{width:56px;height:56px;border-radius:14px;margin-bottom:18px}
h1{font-size:28px;letter-spacing:-.02em;margin:0 0 10px}
p{margin:0 0 10px;line-height:1.55;color:#52525b}
.note{color:#18181b;font-weight:500}
@media (prefers-color-scheme:dark){body{background:#111113;color:#f4f4f5}p{color:#a1a1aa}.note{color:#f4f4f5}}
</style></head><body><main>
<img src="/img/icon-128.png" alt="" width="56" height="56">
<h1>We'll be right back</h1>
<p>BoltGrab is under maintenance. Please check back soon.</p>${note}
</main></body></html>`;
  return new Response(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Retry-After": "3600",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'",
    },
  });
}

/** null = site is live; "admin" = hidden but this visitor is the signed-in admin; a Response = the maintenance page to show. */
async function maintenanceGate(request, env) {
  if (!env.STATE) return null;
  // cacheTtl 30: each location re-reads the switch at most every 30 seconds, so a flip takes effect within a minute.
  const raw = await env.STATE.get("maintenance", { cacheTtl: 30 });
  if (!raw) return null;
  let state;
  try { state = JSON.parse(raw); } catch { return null; }
  if (!state || state.on !== true) return null;
  if (await isAdmin(request, env)) return "admin";
  return maintenancePage(state.message);
}

export async function onRequest(context) {
  const { request, env, next } = context;
  let pathname = "";
  let gate = null;
  try {
    pathname = new URL(request.url).pathname;
    if (ALWAYS_OPEN.some((re) => re.test(pathname))) return await next();
    gate = await maintenanceGate(request, env);
  } catch {
    gate = null; // anything wrong here: the site simply stays up
  }
  if (gate instanceof Response) return gate;
  const res = await next();
  if (gate === "admin") {
    const out = new Response(res.body, res);
    out.headers.set("X-Maintenance", "on; shown because you are signed in as admin");
    return out;
  }
  countVisit(context, res, pathname);
  return res;
}
