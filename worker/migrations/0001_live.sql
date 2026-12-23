-- What the Worker keeps (docs/LIVE_UPDATES_PLAN.md): videos and channels, nothing about a visitor.

-- The channels of scholars.json and shows.json, and how the last look at each went.
CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  -- The last time it was asked for, and the last time it answered; NULL before the first.
  tried TEXT NOT NULL,
  looked TEXT,
  error TEXT
);

-- Their videos of the last weeks, as YouTube's API gives them.
CREATE TABLE videos (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  title TEXT NOT NULL,
  published TEXT NOT NULL,
  -- When it came to Suhuf: what "new" goes by.
  added TEXT NOT NULL,
  seconds INTEGER,
  vertical INTEGER NOT NULL,
  embeds INTEGER NOT NULL,
  -- The last time YouTube said so: asked again within hours, never kept 30 days unasked.
  read TEXT NOT NULL
);

-- Those the owner took out (pnpm live:hide), for as long as they say.
CREATE TABLE hidden (
  id TEXT PRIMARY KEY,
  since TEXT NOT NULL
);

-- The answer to /latest.json, ready, in one row; gone when something changed, and made again.
CREATE TABLE ready (
  only INTEGER PRIMARY KEY CHECK (only = 1),
  body TEXT NOT NULL
);
