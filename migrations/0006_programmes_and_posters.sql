PRAGMA foreign_keys=ON;
CREATE TABLE video_posters(
 video_id TEXT PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
 mime TEXT NOT NULL CHECK(mime IN ('image/webp','image/jpeg')),
 data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 98304),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE programmes(
 id TEXT PRIMARY KEY,
 video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
 starts_at INTEGER NOT NULL,
 ends_at INTEGER NOT NULL CHECK(ends_at>starts_at),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 140),
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN(0,1)),
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX programme_schedule ON programmes(cancelled,starts_at,ends_at);
