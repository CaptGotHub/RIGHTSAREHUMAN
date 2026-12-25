-- One reminder for people who signed but never clicked their confirmation link.
ALTER TABLE signatures ADD COLUMN reminder_sent_at TEXT;
