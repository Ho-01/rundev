-- Keep the original markdown intact; load it as the first tab until first save.
ALTER TABLE local_notepad ADD COLUMN document TEXT;
