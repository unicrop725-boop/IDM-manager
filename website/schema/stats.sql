-- First-party visit counting for the admin dashboard (D1 database "boltgrab-stats", bound as STATS).
-- Apply: npx wrangler d1 execute boltgrab-stats --remote --file schema/stats.sql
-- No cookies, no IP addresses and no user-agent strings are stored. One row per page view or installer download.
CREATE TABLE IF NOT EXISTS events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      INTEGER NOT NULL,          -- unix seconds
  day     TEXT    NOT NULL,          -- YYYY-MM-DD (UTC)
  type    TEXT    NOT NULL,          -- 'view' or 'download'
  path    TEXT    NOT NULL,
  country TEXT    NOT NULL DEFAULT '',
  ref     TEXT    NOT NULL DEFAULT '',   -- referrer host or utm_source, '' = direct
  device  TEXT    NOT NULL DEFAULT '',   -- desktop / mobile / tablet
  browser TEXT    NOT NULL DEFAULT '',
  os      TEXT    NOT NULL DEFAULT '',
  isnew   INTEGER NOT NULL DEFAULT 0     -- 1 = first hit of this visitor today (counts as one visitor)
);
CREATE INDEX IF NOT EXISTS events_day  ON events (day, type);
CREATE INDEX IF NOT EXISTS events_ts   ON events (ts);

-- Daily-rotating anonymous visitor fingerprints, only to tell "same visitor again today". Deleted after 2 days.
CREATE TABLE IF NOT EXISTS seen (
  day TEXT NOT NULL,
  h   TEXT NOT NULL,
  PRIMARY KEY (day, h)
) WITHOUT ROWID;
