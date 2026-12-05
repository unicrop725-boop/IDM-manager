// Admin API: /api/admin/login, /logout, /session, /maintenance. See ../../_lib/auth.js for how sign-in works.
// KV binding STATE holds the maintenance switch ("maintenance") and wrong-password counters ("fail:<ip>").
import { isAdmin, makeToken, credentialsOk, sameOrigin, sessionCookie, json } from "../../_lib/auth.js";
import { readStats } from "../../_lib/stats.js";

const MAX_FAILURES = 5;
const LOCKOUT_SECONDS = 900;

async function readState(env) {
  try {
    const s = JSON.parse((await env.STATE.get("maintenance")) || "null");
    return { on: s?.on === true, message: typeof s?.message === "string" ? s.message : "", at: s?.at || null };
  } catch {
    return { on: false, message: "", at: null };
  }
}

export async function onRequest({ request, env, params }) {
  if (!env.SESSION_SECRET || !env.ADMIN_ID || !env.ADMIN_PASSWORD || !env.STATE) return json({ error: "Admin is not set up on the server yet." }, 503);
  const action = params.action;
  const method = request.method;

  if (action === "session" && method === "GET") return json({ admin: await isAdmin(request, env) });

  if (action === "login" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const failKey = `fail:${ip}`;
    const failures = parseInt((await env.STATE.get(failKey)) || "0", 10) || 0;
    if (failures >= MAX_FAILURES) return json({ error: "Too many wrong attempts. Try again in 15 minutes." }, 429);
    const body = await request.json().catch(() => ({}));
    if (!(await credentialsOk(env, body.id, body.password))) {
      await env.STATE.put(failKey, String(failures + 1), { expirationTtl: LOCKOUT_SECONDS });
      await new Promise((r) => setTimeout(r, 500));
      return json({ error: "Wrong ID or password." }, 401);
    }
    await env.STATE.delete(failKey);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, await makeToken(env)) });
  }

  if (action === "logout" && method === "POST") {
    if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
  }

  if (action === "stats" && method === "GET") {
    if (!(await isAdmin(request, env))) return json({ error: "Sign in first." }, 401);
    if (!env.STATS) return json({ error: "Visit statistics are not set up on the server yet." }, 503);
    const range = parseInt(new URL(request.url).searchParams.get("range") || "30", 10);
    const days = [7, 30, 90].includes(range) ? range : 30;
    try {
      return json(await readStats(env, days));
    } catch (e) {
      return json({ error: "Could not read the statistics." }, 500);
    }
  }

  if (action === "comments") {
    if (!(await isAdmin(request, env))) return json({ error: "Sign in first." }, 401);
    if (!env.STATS) return json({ error: "Comments are not set up on the server yet." }, 503);
    try {
      if (method === "GET") {
        const rows = await env.STATS.prepare("SELECT id, page, name, rating, body, status, created_at FROM comments ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 300").all();
        const comments = rows.results || [];
        return json({ comments, pending: comments.filter((c) => c.status === "pending").length });
      }
      if (method === "POST") {
        if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
        const body = await request.json().catch(() => ({}));
        const id = Number(body.id);
        if (!Number.isInteger(id) || id < 1) return json({ error: "Unknown comment." }, 400);
        if (body.action === "approve") await env.STATS.prepare("UPDATE comments SET status = 'approved' WHERE id = ?1").bind(id).run();
        else if (body.action === "unapprove") await env.STATS.prepare("UPDATE comments SET status = 'pending' WHERE id = ?1").bind(id).run();
        else if (body.action === "delete") await env.STATS.prepare("DELETE FROM comments WHERE id = ?1").bind(id).run();
        else return json({ error: "Unknown action." }, 400);
        return json({ ok: true });
      }
    } catch (e) {
      return json({ error: "Could not reach the comments table. Has schema/comments.sql been run?" }, 500);
    }
  }

  if (action === "maintenance") {
    if (!(await isAdmin(request, env))) return json({ error: "Sign in first." }, 401);
    if (method === "GET") return json(await readState(env));
    if (method === "POST") {
      if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
      const body = await request.json().catch(() => ({}));
      if (typeof body.on !== "boolean") return json({ error: "Send { on: true } or { on: false }." }, 400);
      const state = { on: body.on, message: String(body.message || "").slice(0, 280), at: Date.now() };
      await env.STATE.put("maintenance", JSON.stringify(state));
      return json(state);
    }
  }

  return json({ error: "Not found." }, 404);
}
