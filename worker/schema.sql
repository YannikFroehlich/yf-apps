-- Download counts of the store's APKs (D1 database yf-apps-stats, binding STATS). No IPs, no cookies:
-- one row per repo/package/version with a counter. Apply: npx wrangler d1 execute yf-apps-stats --remote --file schema.sql
CREATE TABLE IF NOT EXISTS downloads (
  repo TEXT NOT NULL,          -- 'public' or 'private'
  pkg TEXT NOT NULL,
  version_code INTEGER NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (repo, pkg, version_code)
);
