-- Autoriser les notifications de suivi, indépendantes d’une session.
-- Conserver les identifiants, dates et états de lecture déjà enregistrés.
DROP TRIGGER notify_shaka;
DROP TRIGGER remove_shaka_notification;
DROP TRIGGER notify_comment;
DROP TRIGGER notify_tag;
DROP TRIGGER remove_tag_notification;
DROP TRIGGER remove_answered_reminders;
DROP TRIGGER remove_unconsented_reminders;
CREATE TABLE notifications_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES surf_sessions(id) ON DELETE CASCADE,
    comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('shaka', 'comment', 'tag', 'health_reminder', 'follow')),
    reminder_hours INTEGER CHECK (reminder_hours IN (24, 48)),
    event_key TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    read_at TEXT,
    CHECK ((kind = 'health_reminder' AND actor_id IS NULL AND reminder_hours IS NOT NULL)
        OR (kind <> 'health_reminder' AND actor_id IS NOT NULL AND reminder_hours IS NULL)),
    CHECK ((kind = 'follow' AND session_id IS NULL AND comment_id IS NULL)
        OR (kind <> 'follow' AND session_id IS NOT NULL))
) STRICT;
INSERT INTO notifications_new SELECT * FROM notifications;
-- Garder aussi le compteur au-delà des notifications déjà supprimées.
INSERT INTO sqlite_sequence(name, seq)
SELECT 'notifications_new', seq FROM sqlite_sequence WHERE name = 'notifications'
  AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'notifications_new');
UPDATE sqlite_sequence SET seq = max(seq, coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'notifications'), 0))
WHERE name = 'notifications_new';
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX notifications_user ON notifications(user_id, id DESC);
CREATE INDEX notifications_unread ON notifications(user_id, id) WHERE read_at IS NULL;

CREATE TRIGGER notify_shaka AFTER INSERT ON shakas
WHEN NEW.user_id <> (SELECT user_id FROM surf_sessions WHERE id = NEW.session_id)
BEGIN
    INSERT OR IGNORE INTO notifications(user_id, actor_id, session_id, kind, event_key)
    SELECT user_id, NEW.user_id, id, 'shaka', 'shaka:' || id || ':' || NEW.user_id
    FROM surf_sessions WHERE id = NEW.session_id;
END;
CREATE TRIGGER remove_shaka_notification AFTER DELETE ON shakas BEGIN
    DELETE FROM notifications WHERE event_key = 'shaka:' || OLD.session_id || ':' || OLD.user_id;
END;
CREATE TRIGGER notify_comment AFTER INSERT ON comments
WHEN NEW.user_id <> (SELECT user_id FROM surf_sessions WHERE id = NEW.session_id)
BEGIN
    INSERT INTO notifications(user_id, actor_id, session_id, comment_id, kind, event_key)
    SELECT user_id, NEW.user_id, id, NEW.id, 'comment', 'comment:' || NEW.id
    FROM surf_sessions WHERE id = NEW.session_id;
END;
CREATE TRIGGER notify_tag AFTER INSERT ON session_tags
WHEN NEW.user_id <> (SELECT user_id FROM surf_sessions WHERE id = NEW.session_id)
BEGIN
    INSERT OR IGNORE INTO notifications(user_id, actor_id, session_id, kind, event_key)
    SELECT NEW.user_id, user_id, id, 'tag', 'tag:' || id || ':' || NEW.user_id
    FROM surf_sessions WHERE id = NEW.session_id;
END;
CREATE TRIGGER remove_tag_notification AFTER DELETE ON session_tags BEGIN
    DELETE FROM notifications WHERE event_key = 'tag:' || OLD.session_id || ':' || OLD.user_id;
END;
CREATE TRIGGER remove_answered_reminders AFTER UPDATE OF health_status ON surf_sessions
WHEN NEW.health_status IS NOT NULL BEGIN
    DELETE FROM notifications WHERE session_id = NEW.id AND kind = 'health_reminder';
END;
CREATE TRIGGER remove_unconsented_reminders AFTER UPDATE OF health_consent_at ON users
WHEN NEW.health_consent_at IS NULL BEGIN
    DELETE FROM notifications WHERE user_id = NEW.id AND kind = 'health_reminder';
END;

CREATE TRIGGER notify_follow AFTER INSERT ON follows BEGIN
    INSERT OR IGNORE INTO notifications(user_id, actor_id, kind, event_key)
    VALUES (NEW.followee_id, NEW.follower_id, 'follow', 'follow:' || NEW.follower_id || ':' || NEW.followee_id);
END;
CREATE TRIGGER remove_follow_notification AFTER DELETE ON follows BEGIN
    DELETE FROM notifications WHERE event_key = 'follow:' || OLD.follower_id || ':' || OLD.followee_id;
END;
