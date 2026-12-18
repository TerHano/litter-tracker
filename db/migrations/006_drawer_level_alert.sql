-- A waste drawer alert at a level the user picks.
--
-- Migration 005 left "drawer full" out because the Whisker app already pushes
-- it. That alert only fires once the drawer is completely full, though, and
-- by then emptying it is overdue. This one fires earlier, at whatever level
-- suits the household, so it adds something Whisker does not.

-- On the config row rather than in notification_settings: that table is a
-- plain kind -> enabled toggle, and one numeric setting does not justify
-- turning it into a key/value store. 10% floor because below that the
-- sensor's own noise would trip it on an empty drawer.
ALTER TABLE notification_config
    ADD COLUMN drawer_alert_percent integer NOT NULL DEFAULT 80
        CHECK (drawer_alert_percent BETWEEN 10 AND 100);

INSERT INTO notification_kinds (kind, label, description, severity, sort_order, default_enabled) VALUES
    ('drawer-level', 'Waste drawer filling up',
     'The waste drawer has reached the level you choose. Whisker only alerts once it is completely full; this gives you notice before that. Sends once per fill and resets when the drawer is emptied.',
     'warning', 85, true);
