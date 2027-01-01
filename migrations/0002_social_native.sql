CREATE TABLE feed_dismissals(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,created_at INTEGER NOT NULL DEFAULT(unixepoch()),PRIMARY KEY(user_id,video_id));
CREATE TABLE direct_messages(id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL,created_at INTEGER NOT NULL DEFAULT(unixepoch()),read_at INTEGER, CHECK(sender_id<>recipient_id),CHECK(length(body) BETWEEN 1 AND 2000));
CREATE INDEX dm_sender ON direct_messages(sender_id,recipient_id,created_at DESC);
CREATE INDEX dm_recipient ON direct_messages(recipient_id,sender_id,created_at DESC);
CREATE TABLE message_reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),created_at INTEGER NOT NULL DEFAULT(unixepoch()),UNIQUE(reporter_id,message_id));
CREATE INDEX message_reports_queue ON message_reports(status,created_at DESC);
