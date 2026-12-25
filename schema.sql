-- D1 schema for the family tree. One row holds the whole tree as JSON,
-- matching the shape the app has always used.
CREATE TABLE IF NOT EXISTS trees (
  id         TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
