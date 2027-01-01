-- Profile pictures are independent of the video reservation budget and are cleaned with the account.
CREATE TABLE IF NOT EXISTS user_avatars (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 mime TEXT NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 524288),
 updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
