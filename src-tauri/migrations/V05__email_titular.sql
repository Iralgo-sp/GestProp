ALTER TABLE titular ADD COLUMN smtp_host        TEXT;
ALTER TABLE titular ADD COLUMN smtp_port        TEXT DEFAULT '587';
ALTER TABLE titular ADD COLUMN smtp_usuario     TEXT;
ALTER TABLE titular ADD COLUMN smtp_password    TEXT;
ALTER TABLE titular ADD COLUMN smtp_seguridad   TEXT DEFAULT 'starttls';
ALTER TABLE titular ADD COLUMN nombre_remitente TEXT;
ALTER TABLE titular ADD COLUMN email_remitente  TEXT;
