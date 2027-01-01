-- New streaming upload storage. Keep legacy D1 media tables intact for existing video playback.
CREATE TABLE media_uploads(
 object_key TEXT PRIMARY KEY,
 video_id TEXT NOT NULL UNIQUE REFERENCES videos(id) ON DELETE CASCADE,
 size INTEGER NOT NULL CHECK(size > 0 AND size <= 268435456),
 mime TEXT,
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE media_segments(
 object_key TEXT NOT NULL REFERENCES media_uploads(object_key) ON DELETE CASCADE,
 chunk_no INTEGER NOT NULL CHECK(chunk_no BETWEEN 0 AND 255),
 data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 1048576),
 PRIMARY KEY(object_key,chunk_no)
);
CREATE INDEX media_uploads_created ON media_uploads(created_at);

CREATE INDEX views_viewer_day ON views(viewer, day);
