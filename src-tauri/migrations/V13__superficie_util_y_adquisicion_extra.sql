-- ============================================================
-- V13 · Superficie útil del inmueble + notario/promotora de la
--        titularidad (datos de adquisición)
-- ============================================================

PRAGMA foreign_keys = ON;

-- inmueble.superficie_m2 pasa a representar la superficie CONSTRUIDA;
-- se añade la útil como campo independiente (ficha de inmueble, tab General).
ALTER TABLE inmueble    ADD COLUMN superficie_util_m2 REAL;

-- Datos adicionales de adquisición (ficha de inmueble, tab Adquisición).
ALTER TABLE titularidad ADD COLUMN notario    TEXT;
ALTER TABLE titularidad ADD COLUMN promotora  TEXT;
