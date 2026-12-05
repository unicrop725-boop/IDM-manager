-- Reader comments and reviews (functions/api/comments.js). Run once against the same D1 database as the visit counter:
--   npx wrangler d1 execute boltgrab-stats --remote --file schema/comments.sql
-- Nothing shows on the site until an admin approves it in /admin/ (status "approved").
CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  page       TEXT    NOT NULL,                    -- "home" or "blog/<post-slug>"
  name       TEXT    NOT NULL,                    -- display name, max 40 characters
  rating     INTEGER,                             -- 1 to 5, or NULL when the reader gave none
  body       TEXT    NOT NULL,                    -- plain text, max 1000 characters
  status     TEXT    NOT NULL DEFAULT 'pending',  -- pending | approved
  created_at INTEGER NOT NULL,                    -- unix seconds
  ip_hash    TEXT                                 -- one-way code of the visitor, for rate limits only; changes daily
);
CREATE INDEX IF NOT EXISTS idx_comments_page ON comments (page, status, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_ip ON comments (ip_hash, created_at);
