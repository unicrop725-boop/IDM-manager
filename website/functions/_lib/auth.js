// Admin sign-in for the BoltGrab site, running on Cloudflare Pages Functions.
// One owner account: whoever knows the ADMIN_ID and ADMIN_PASSWORD secrets. A signed, HttpOnly, SameSite=Strict cookie proves the sign-in.
// Secrets (set with `wrangler pages secret put`): ADMIN_ID, ADMIN_PASSWORD, SESSION_SECRET (random text that signs the cookie).
const enc = new TextEncoder();
export const COOKIE = "bg_admin";
export const SESSION_SECONDS = 12 * 3600;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

/** Compares two strings in time that does not depend on where they differ. */
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function secretMatches(given, expected) {
  // Hash both first, so the comparison always sees equal-length values whatever was typed.
  const a = toHex(await crypto.subtle.digest("SHA-256", enc.encode(String(given))));
  const b = toHex(await crypto.subtle.digest("SHA-256", enc.encode(String(expected))));
  return sameText(a, b);
}

/** Checks the Admin ID and the password together. Both are always compared, so a wrong answer never shows which one was wrong. */
export async function credentialsOk(env, id, password) {
  if (!env.ADMIN_PASSWORD || !env.ADMIN_ID) return false;
  const idOk = await secretMatches(String(id || "").trim(), env.ADMIN_ID);
  const pwOk = await secretMatches(password || "", env.ADMIN_PASSWORD);
  return idOk && pwOk;
}

export async function makeToken(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return `${exp}.${await hmac(env.SESSION_SECRET, `admin.${exp}`)}`;
}

async function tokenValid(env, token) {
  if (!token || !env.SESSION_SECRET) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return sameText(sig, await hmac(env.SESSION_SECRET, `admin.${exp}`));
}

export function isAdmin(request, env) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)bg_admin=([^;]+)/);
  return tokenValid(env, m ? m[1] : "");
}

export function sessionCookie(request, token, maxAge = SESSION_SECONDS) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}

/** Writes must come from this site's own pages: a browser always sends Origin on a cross-site POST. */
export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin) && origin === new URL(request.url).origin;
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
