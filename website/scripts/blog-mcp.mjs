#!/usr/bin/env node
/**
 * BoltGrab Blog & Admin MCP Server (stdio, JSON-RPC 2.0, zero external dependencies).
 *
 * Local Blog Tools (website/src/content/blog/):
 *   - list_blog_posts
 *   - read_blog_post
 *   - create_styled_blog_post (generates 1200x630 branded SVG cover + SEO frontmatter + markdown)
 *   - update_blog_post
 *   - delete_blog_post
 *   - build_website
 *
 * Remote Admin API Tools (BOLTGRAB_API_URL, requires BOLTGRAB_ADMIN_COOKIE env var):
 *   - admin_me
 *   - admin_stats
 *   - admin_list_users
 *   - admin_list_purchases
 *   - admin_set_license_status
 *   - admin_list_reviews
 *   - admin_moderate_review
 *   - admin_remote_blog (list | get | publish | delete)
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEBSITE_DIR = path.resolve(__dirname, "..");
const BLOG_DIR = path.join(WEBSITE_DIR, "src", "content", "blog");
const COVER_DIR = path.join(WEBSITE_DIR, "public", "img", "blog");

const API_BASE = (process.env.BOLTGRAB_API_URL || "https://api.boltgrab.online").replace(/\/$/, "");
const ADMIN_COOKIE = (process.env.BOLTGRAB_ADMIN_COOKIE || "").trim();

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);

const escXml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function wrapTitle(title, maxChars = 28, maxLines = 3) {
  const words = String(title).trim().split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if ((cur + " " + w).length <= maxChars) {
      cur += " " + w;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function makeBrandedCoverSvg({ title, tag = "BoltGrab Guide", subtitle = "Windows Download Manager" }) {
  const lines = wrapTitle(title, 26, 3);
  const startY = lines.length === 1 ? 305 : lines.length === 2 ? 265 : 230;
  const lineH = 74;
  const titleSvg = lines
    .map(
      (line, i) =>
        `<text x="80" y="${startY + i * lineH}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="60" font-weight="800" fill="#FFFFFF" letter-spacing="-1.5">${escXml(line)}</text>`
    )
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#08090E"/>
      <stop offset="100%" stop-color="#121622"/>
    </linearGradient>
    <radialGradient id="glow" cx="88%" cy="22%" r="48%">
      <stop offset="0%" stop-color="#B2D959" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#B2D959" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="0" y="0" width="1200" height="8" fill="#B2D959"/>

  <circle cx="1040" cy="170" r="190" stroke="#B2D959" stroke-opacity="0.16" stroke-width="2"/>
  <circle cx="1040" cy="170" r="125" stroke="#FED24F" stroke-opacity="0.22" stroke-width="2"/>
  <path d="M1052 105l-46 68h36l-8 56 46-68h-36z" fill="#B2D959" fill-opacity="0.88"/>

  <rect x="80" y="88" width="${Math.max(180, tag.length * 14 + 48)}" height="44" rx="22" fill="#1E2536" stroke="#B2D959" stroke-opacity="0.45"/>
  <text x="106" y="117" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700" fill="#B2D959" letter-spacing="1">${escXml(tag.toUpperCase())}</text>

  ${titleSvg}

  <line x1="80" y1="510" x2="1120" y2="510" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="2"/>
  <rect x="80" y="538" width="40" height="40" rx="10" fill="#B2D959"/>
  <path d="M103 546l-10 14h8l-2 12 10-14h-8z" fill="#08090E"/>
  <text x="134" y="566" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="24" font-weight="700" fill="#FFFFFF">BoltGrab</text>
  <text x="256" y="566" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" fill="#94A3B8">· ${escXml(subtitle)}</text>
  <text x="1120" y="566" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="22" font-weight="600" fill="#B2D959">boltgrab.online</text>
</svg>
`;
}

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.+)$/);
    if (kv) fm[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return fm;
}

async function adminFetch(endpoint, { method = "GET", body } = {}) {
  if (!ADMIN_COOKIE) {
    throw new Error(
      "BOLTGRAB_ADMIN_COOKIE is not set. Sign in at /admin/login/, copy your session cookie (e.g. 'fg_sess=...'), and set BOLTGRAB_ADMIN_COOKIE in the MCP server env."
    );
  }
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: {
      Cookie: ADMIN_COOKIE,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`Admin API ${res.status}: ${data.error || data.message || text}`);
  }
  return data;
}

const TOOLS = [
  {
    name: "list_blog_posts",
    description: "List all blog posts in website/src/content/blog with their slug, title, pubDate, tags, cover, and draft status.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "read_blog_post",
    description: "Read the full frontmatter and markdown content of a blog post by slug.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string", description: "Post slug (filename without .md)" } },
    },
  },
  {
    name: "create_styled_blog_post",
    description:
      "Create a designed, styled Astro blog post in website/src/content/blog/<slug>.md with a matching 1200x630 branded SVG cover image in website/public/img/blog/<slug>.svg.",
    inputSchema: {
      type: "object",
      required: ["title", "description", "body"],
      properties: {
        title: { type: "string", description: "Post title (50-65 chars recommended)" },
        description: { type: "string", description: "SEO meta description (120-160 chars)" },
        body: { type: "string", description: "Markdown body using ## headings for the table of contents" },
        tags: { type: "array", items: { type: "string" }, description: "Topic tags, e.g. ['speed', 'windows']" },
        slug: { type: "string", description: "Optional custom URL slug" },
        coverSubtitle: { type: "string", description: "Optional subtitle on the generated cover image" },
        faq: {
          type: "array",
          description: "Optional FAQ items rendered on the page and in FAQPage JSON-LD",
          items: {
            type: "object",
            required: ["q", "a"],
            properties: { q: { type: "string" }, a: { type: "string" } },
          },
        },
        draft: { type: "boolean", description: "Whether to save as draft (default false = published)" },
      },
    },
  },
  {
    name: "update_blog_post",
    description: "Update an existing blog post's markdown body, draft status, title, description, or updatedDate.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string", description: "Post slug (filename without .md)" },
        title: { type: "string" },
        description: { type: "string" },
        body: { type: "string" },
        draft: { type: "boolean" },
      },
    },
  },
  {
    name: "delete_blog_post",
    description: "Delete a blog post markdown file and its generated SVG cover (if present).",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "build_website",
    description: "Run Astro build (npm run build) in website/ with production API URL so new blog posts are compiled into website/dist/.",
    inputSchema: {
      type: "object",
      properties: {
        apiUrl: { type: "string", description: "Defaults to https://api.boltgrab.online" },
      },
    },
  },
  {
    name: "admin_me",
    description: "Check authenticated BoltGrab admin identity, publishing mode, and pending reviews count.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "admin_stats",
    description: "Get BoltGrab admin dashboard metrics (signups, revenue, licenses, daily series) for 7, 30, or 90 days.",
    inputSchema: {
      type: "object",
      properties: { days: { type: "number", enum: [7, 30, 90], description: "Lookback window (default 30)" } },
    },
  },
  {
    name: "admin_list_users",
    description: "Search or list registered BoltGrab users from the admin API.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "Search query (email or name)" },
        page: { type: "number", description: "Page number (default 1)" },
        all: { type: "boolean", description: "Return all users without pagination" },
      },
    },
  },
  {
    name: "admin_list_purchases",
    description: "List all BoltGrab Pro purchases and license keys from the admin API.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "admin_set_license_status",
    description: "Revoke or restore a user's BoltGrab Pro license key via the admin API.",
    inputSchema: {
      type: "object",
      required: ["keyId", "revoked"],
      properties: {
        keyId: { type: "string", description: "License key ID" },
        revoked: { type: "boolean", description: "true to revoke, false to restore" },
      },
    },
  },
  {
    name: "admin_list_reviews",
    description: "List all user reviews (pending first) from the admin API.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "admin_moderate_review",
    description: "Approve, reject, or delete a user review via the admin API.",
    inputSchema: {
      type: "object",
      required: ["id", "action"],
      properties: {
        id: { type: "string", description: "Review ID" },
        action: { type: "string", enum: ["approve", "reject", "delete"] },
      },
    },
  },
  {
    name: "admin_remote_blog",
    description: "Manage blog posts through the remote admin API (list, get, publish/update, or delete).",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["list", "get", "publish", "delete"] },
        slug: { type: "string", description: "Required for get, delete, or updating" },
        title: { type: "string" },
        description: { type: "string" },
        body: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        draft: { type: "boolean" },
        coverDataUrl: { type: "string", description: "Optional base64 image data URL for cover" },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  const jsonText = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });

  if (name === "list_blog_posts") {
    mkdirSync(BLOG_DIR, { recursive: true });
    const files = readdirSync(BLOG_DIR).filter((f) => /\.mdx?$/.test(f));
    const posts = files.map((f) => {
      const fm = parseFrontmatter(readFileSync(path.join(BLOG_DIR, f), "utf8"));
      return {
        slug: f.replace(/\.mdx?$/, ""),
        title: fm.title || "",
        pubDate: fm.pubDate || "",
        tags: fm.tags || "",
        cover: fm.cover || "",
        draft: fm.draft === "true",
      };
    });
    return jsonText(posts);
  }

  if (name === "read_blog_post") {
    const slug = slugify(args.slug);
    const mdPath = path.join(BLOG_DIR, `${slug}.md`);
    if (!existsSync(mdPath)) throw new Error(`Post "${slug}.md" not found.`);
    return { content: [{ type: "text", text: readFileSync(mdPath, "utf8") }] };
  }

  if (name === "create_styled_blog_post") {
    const slug = slugify(args.slug || args.title);
    if (!slug) throw new Error("Valid title or slug is required.");
    mkdirSync(BLOG_DIR, { recursive: true });
    mkdirSync(COVER_DIR, { recursive: true });

    const mdPath = path.join(BLOG_DIR, `${slug}.md`);
    if (existsSync(mdPath)) throw new Error(`Post "${slug}.md" already exists.`);

    const tags = Array.isArray(args.tags) && args.tags.length ? args.tags : ["windows", "downloads"];
    const coverRel = `/img/blog/${slug}.svg`;
    const coverPath = path.join(COVER_DIR, `${slug}.svg`);
    const svg = makeBrandedCoverSvg({
      title: args.title,
      tag: tags[0] || "BoltGrab",
      subtitle: args.coverSubtitle || "Windows Download Manager",
    });
    writeFileSync(coverPath, svg, "utf8");

    const now = new Date().toISOString();
    const faqLines =
      Array.isArray(args.faq) && args.faq.length
        ? "faq:\n" + args.faq.map((item) => `  - q: ${JSON.stringify(item.q)}\n    a: ${JSON.stringify(item.a)}`).join("\n") + "\n"
        : "";
    const draftLine = args.draft ? "draft: true\n" : "";

    const content = `---
title: ${JSON.stringify(args.title)}
description: ${JSON.stringify(args.description)}
pubDate: ${now}
tags: ${JSON.stringify(tags)}
cover: ${JSON.stringify(coverRel)}
coverAlt: ${JSON.stringify(`${args.title} — BoltGrab guide`)}
${draftLine}${faqLines}---

${String(args.body).trim()}
`;
    writeFileSync(mdPath, content, "utf8");
    return jsonText({ ok: true, slug, markdownPath: mdPath, coverPath, urlPath: `/blog/${slug}/`, draft: Boolean(args.draft) });
  }

  if (name === "update_blog_post") {
    const slug = slugify(args.slug);
    const mdPath = path.join(BLOG_DIR, `${slug}.md`);
    if (!existsSync(mdPath)) throw new Error(`Post "${slug}.md" not found.`);
    const raw = readFileSync(mdPath, "utf8");
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) throw new Error("Invalid frontmatter in existing post.");
    let fmText = m[1];
    const body = args.body !== undefined ? String(args.body).trim() : m[2].trim();

    if (args.title !== undefined) fmText = fmText.replace(/^title:.*$/m, `title: ${JSON.stringify(args.title)}`);
    if (args.description !== undefined) fmText = fmText.replace(/^description:.*$/m, `description: ${JSON.stringify(args.description)}`);
    if (args.draft !== undefined) {
      if (/^draft:.*$/m.test(fmText)) {
        fmText = args.draft ? fmText.replace(/^draft:.*$/m, "draft: true") : fmText.replace(/^draft:.*\r?\n?/m, "");
      } else if (args.draft) {
        fmText += "\ndraft: true";
      }
    }
    const now = new Date().toISOString();
    if (/^updatedDate:.*$/m.test(fmText)) {
      fmText = fmText.replace(/^updatedDate:.*$/m, `updatedDate: ${now}`);
    } else {
      fmText += `\nupdatedDate: ${now}`;
    }

    writeFileSync(mdPath, `---\n${fmText.trim()}\n---\n\n${body}\n`, "utf8");
    return jsonText({ ok: true, slug, updatedDate: now });
  }

  if (name === "delete_blog_post") {
    const slug = slugify(args.slug);
    const mdPath = path.join(BLOG_DIR, `${slug}.md`);
    if (!existsSync(mdPath)) throw new Error(`Post "${slug}.md" not found.`);
    unlinkSync(mdPath);
    const svgPath = path.join(COVER_DIR, `${slug}.svg`);
    if (existsSync(svgPath)) unlinkSync(svgPath);
    return jsonText({ ok: true, deleted: slug });
  }

  if (name === "build_website") {
    const apiUrl = args.apiUrl || "https://api.boltgrab.online";
    const res = spawnSync("npm", ["run", "build"], {
      cwd: WEBSITE_DIR,
      shell: true,
      encoding: "utf8",
      env: { ...process.env, PUBLIC_API_URL: apiUrl, ASTRO_TELEMETRY_DISABLED: "1" },
    });
    if (res.status !== 0) {
      throw new Error(`Build failed:\n${res.stdout}\n${res.stderr}`);
    }
    return { content: [{ type: "text", text: `Website built successfully.\n${res.stdout.slice(-1200)}` }] };
  }

  // ---- Remote Admin API tools ----
  if (name === "admin_me") return jsonText(await adminFetch("/api/admin/me"));
  if (name === "admin_stats") {
    const days = [7, 30, 90].includes(Number(args.days)) ? Number(args.days) : 30;
    return jsonText(await adminFetch(`/api/admin/stats?days=${days}`));
  }
  if (name === "admin_list_users") {
    const qs = new URLSearchParams();
    if (args.q) qs.set("q", String(args.q));
    if (args.page) qs.set("page", String(args.page));
    if (args.all) qs.set("all", "1");
    return jsonText(await adminFetch(`/api/admin/users?${qs.toString()}`));
  }
  if (name === "admin_list_purchases") return jsonText(await adminFetch("/api/admin/purchases"));
  if (name === "admin_set_license_status") {
    return jsonText(await adminFetch("/api/admin/license", { method: "POST", body: { keyId: args.keyId, revoked: Boolean(args.revoked) } }));
  }
  if (name === "admin_list_reviews") return jsonText(await adminFetch("/api/admin/reviews"));
  if (name === "admin_moderate_review") {
    return jsonText(await adminFetch("/api/admin/reviews", { method: "POST", body: { id: args.id, action: args.action } }));
  }
  if (name === "admin_remote_blog") {
    if (args.action === "list") return jsonText(await adminFetch("/api/admin/blog"));
    if (args.action === "get") return jsonText(await adminFetch(`/api/admin/blog/post?slug=${encodeURIComponent(args.slug || "")}`));
    if (args.action === "delete") return jsonText(await adminFetch("/api/admin/blog/delete", { method: "POST", body: { slug: args.slug } }));
    if (args.action === "publish") {
      return jsonText(
        await adminFetch("/api/admin/blog", {
          method: "POST",
          body: {
            slug: args.slug,
            title: args.title,
            description: args.description,
            body: args.body,
            tags: args.tags,
            draft: Boolean(args.draft),
            coverDataUrl: args.coverDataUrl,
          },
        })
      );
    }
    throw new Error(`Invalid admin_remote_blog action: ${args.action}`);
  }

  throw new Error(`Unknown tool: ${name}`);
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", async (chunk) => {
  buffer += chunk;
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop() || "";
  for (const line of lines) {
    if (!line.trim()) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch {
      continue;
    }
    const { id, method, params } = req;
    if (id === undefined) continue;
    try {
      if (method === "initialize") {
        send({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "boltgrab-blog-admin-mcp", version: "1.1.0" },
          },
        });
      } else if (method === "tools/list") {
        send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      } else if (method === "tools/call") {
        const result = await handleToolCall(params?.name, params?.arguments);
        send({ jsonrpc: "2.0", id, result });
      } else {
        send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
      }
    } catch (err) {
      send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: err.message }] } });
    }
  }
});

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}
