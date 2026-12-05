// Public comments and reviews: GET /api/comments?page=<home|blog/slug> and POST /api/comments.
// Storage: D1 binding STATS, table "comments" (schema/comments.sql). Every new comment starts as "pending" and is shown only after an
// admin approves it in /admin/. Text is stored and shown as plain text. Spam defences: same-site POSTs only, a hidden trap field,
// a minimum fill time, no links, rate limits per visitor, a cap on how many comments can wait for review.
import { sameOrigin, json } from "../_lib/auth.js";

const PAGE_RE = /^(home|blog\/[a-z0-9][a-z0-9-]{0,90})$/;
const MAX_PER_HOUR = 3;
const MAX_PER_DAY = 8;
const MAX_PENDING = 300;
const MIN_FILL_MS = 3000;
const LINKISH = /(https?:|ftp:|www\.|@[a-z0-9-]+\.|\b[a-z0-9-]+\.(com|net|org|io|co|ru|cn|xyz|top|info|biz|online|site|link|shop|app|dev|me|tv|cc|ly|click|club|store|tech)\b)/i;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** One-way code for rate limiting. It includes the date, so the same visitor gets a new code every day and cannot be followed. */
async function visitorCode(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const data = new TextEncoder().encode(`${ip}|${day}|${env.SESSION_SECRET || "boltgrab"}`);
  return toHex(await crypto.subtle.digest("SHA-256", data)).slice(0, 32);
}

/** Plain text only: control and direction-override characters removed, spaces tidied. */
function tidy(value, max, keepNewlines) {
  let s = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, "");
  s = keepNewlines ? s.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}

async function list(env, page) {
  const rows = await env.STATS.prepare("SELECT id, name, rating, body, created_at FROM comments WHERE page = ?1 AND status = 'approved' ORDER BY created_at DESC LIMIT 50").bind(page).all();
  const agg = await env.STATS.prepare("SELECT COUNT(*) AS n, AVG(rating) AS avg, COUNT(rating) AS rated FROM comments WHERE page = ?1 AND status = 'approved'").bind(page).first();
  const comments = (rows.results || []).map((r) => ({ name: r.name, rating: r.rating, text: r.body, at: r.created_at }));
  return { comments, count: agg?.n || 0, rated: agg?.rated || 0, average: agg?.rated ? Math.round(agg.avg * 10) / 10 : null };
}

async function submit(request, env) {
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  const raw = await request.text();
  if (raw.length > 8000) return json({ error: "That is too long." }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ error: "Please try again." }, 400); }
  if (!b || typeof b !== "object") return json({ error: "Please try again." }, 400);

  // Hidden field that real visitors never see or fill: answer "thanks" and store nothing.
  if (String(b.website || "") !== "") return json({ ok: true, message: "Thank you! Your comment will appear after we review it." });

  const page = String(b.page || "");
  if (!PAGE_RE.test(page)) return json({ error: "Unknown page." }, 400);
  if (!(Number(b.t) >= MIN_FILL_MS)) return json({ error: "That was very quick. Please read it over and send again." }, 400);

  const name = tidy(b.name, 40, false) || "Reader";
  const body = tidy(b.text, 1000, true);
  if (body.length < 10) return json({ error: "Please write at least 10 characters." }, 400);
  if (LINKISH.test(body) || LINKISH.test(name)) return json({ error: "Please leave out links and web addresses." }, 400);
  if (/(.)\1{9,}/.test(body)) return json({ error: "Please write it in normal sentences." }, 400);
  let rating = null;
  if (b.rating !== undefined && b.rating !== null && b.rating !== "") {
    rating = Number(b.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "The rating must be 1 to 5." }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const who = await visitorCode(request, env);
  const hour = await env.STATS.prepare("SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ?1 AND created_at > ?2").bind(who, now - 3600).first();
  const day = await env.STATS.prepare("SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ?1 AND created_at > ?2").bind(who, now - 86400).first();
  if ((hour?.n || 0) >= MAX_PER_HOUR || (day?.n || 0) >= MAX_PER_DAY) return json({ error: "You have sent several comments already. Please try again later." }, 429);
  const waiting = await env.STATS.prepare("SELECT COUNT(*) AS n FROM comments WHERE status = 'pending'").first();
  if ((waiting?.n || 0) >= MAX_PENDING) return json({ error: "Comments are paused for a moment. Please try again later." }, 503);
  const twin = await env.STATS.prepare("SELECT 1 AS x FROM comments WHERE page = ?1 AND body = ?2 AND created_at > ?3 LIMIT 1").bind(page, body, now - 86400).first();
  if (twin) return json({ ok: true, message: "Thank you! Your comment will appear after we review it." });

  await env.STATS.prepare("INSERT INTO comments (page, name, rating, body, status, created_at, ip_hash) VALUES (?1, ?2, ?3, ?4, 'pending', ?5, ?6)").bind(page, name, rating, body, now, who).run();
  return json({ ok: true, message: "Thank you! Your comment will appear after we review it." }, 201);
}

export async function onRequest({ request, env }) {
  if (!env.STATS) return json({ error: "Comments are not set up yet." }, 503);
  try {
    if (request.method === "GET") {
      const page = new URL(request.url).searchParams.get("page") || "";
      if (!PAGE_RE.test(page)) return json({ error: "Unknown page." }, 400);
      return json(await list(env, page), 200, { "Cache-Control": "public, max-age=60" });
    }
    if (request.method === "POST") return await submit(request, env);
    return json({ error: "Not found." }, 405, { Allow: "GET, POST" });
  } catch (e) {
    return json({ error: "Something went wrong. Please try again later." }, 500);
  }
}
