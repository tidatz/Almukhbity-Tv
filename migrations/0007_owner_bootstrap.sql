-- A claim is a reference only; it can never grant a role over HTTP.
-- Foreign keys tie each request to a currently authenticated session. Promotion
-- is a separate operator action with independent owner verification.
CREATE TABLE owner_bootstrap_claims (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 expires_at INTEGER NOT NULL
);
CREATE INDEX owner_claim_expiry ON owner_bootstrap_claims(expires_at);
CREATE TRIGGER audit_verified_owner_bootstrap AFTER UPDATE OF role ON users
WHEN OLD.role <> 'super_admin' AND NEW.role='super_admin'
 AND EXISTS(SELECT 1 FROM owner_bootstrap_claims c JOIN sessions s ON s.token_hash=c.session_hash AND s.user_id=c.user_id WHERE c.user_id=NEW.id AND c.expires_at>unixepoch() AND s.expires_at>unixepoch())
BEGIN
 INSERT INTO audit(id,actor_id,action,target_type,target_id,reason)
 VALUES(lower(hex(randomblob(16))),NEW.id,'owner_bootstrap','user',NEW.id,'Owner session claim verified by authorized database operator');
 DELETE FROM sessions WHERE user_id=NEW.id;
 DELETE FROM owner_bootstrap_claims;
END;
