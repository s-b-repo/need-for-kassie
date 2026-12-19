-- Need for Kassie sponsor views (src/index.js). Apply with:
--   npx wrangler d1 execute kassie-ads --remote --file=schema.sql
-- Nothing here names a player: a run is a random id the game makes for one play session, and an address
-- is kept only as a hash salted with a secret and the day, so it cannot be read back or followed across days.

-- Views and seconds in view per day, advert and run.
CREATE TABLE IF NOT EXISTS views (
  day      TEXT    NOT NULL,
  creative TEXT    NOT NULL,
  session  TEXT    NOT NULL,
  views    INTEGER NOT NULL DEFAULT 0,
  seconds  REAL    NOT NULL DEFAULT 0,
  PRIMARY KEY (day, creative, session)
);

-- One row per run and day: what it was credited with, when it last reported, and which address hash sent it.
CREATE TABLE IF NOT EXISTS runs (
  day     TEXT    NOT NULL,
  session TEXT    NOT NULL,
  who     TEXT    NOT NULL,
  views   INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  last    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, session)
);

-- One row per address hash and day: views credited to all its runs together.
CREATE TABLE IF NOT EXISTS sources (
  day     TEXT    NOT NULL,
  who     TEXT    NOT NULL,
  views   INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, who)
);

-- Views that were not credited, and why: 'unknown' (no such advert running that day), 'run' (over the
-- daily cap for one run), 'address' (over the daily cap for one address).
CREATE TABLE IF NOT EXISTS refused (
  day      TEXT    NOT NULL,
  creative TEXT    NOT NULL,
  why      TEXT    NOT NULL,
  views    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, creative, why)
);
