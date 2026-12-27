-- Format of a post: 'normal' (written in the editor) or 'html' (a whole page with
-- its own CSS and JavaScript). Every existing row is normal.
-- Safe to run twice.

ALTER TABLE blogs ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'normal';

ALTER TABLE blogs DROP CONSTRAINT IF EXISTS blogs_format_check;
ALTER TABLE blogs ADD CONSTRAINT blogs_format_check
  CHECK (format IN ('normal', 'html'));
