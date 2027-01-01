-- Bounded free-tier preview storage. Objects are owned by videos and cascade on deletion.
CREATE TABLE media_objects(
  object_key TEXT PRIMARY KEY,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 4194304),
  created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE media_chunks(
  object_key TEXT NOT NULL REFERENCES media_objects(object_key) ON DELETE CASCADE,
  chunk_no INTEGER NOT NULL CHECK(chunk_no BETWEEN 0 AND 31),
  data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 131072),
  PRIMARY KEY(object_key,chunk_no)
);
CREATE INDEX media_object_video ON media_objects(video_id);
