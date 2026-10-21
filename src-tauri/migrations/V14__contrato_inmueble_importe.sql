-- ============================================================
-- V14 · Reparto de renta por inmueble en contratos con varios
--        inmuebles (p. ej. vivienda + garaje con precios distintos,
--        no necesariamente el total dividido a partes iguales)
-- ============================================================

PRAGMA foreign_keys = ON;

-- NULL cuando el contrato tiene un único inmueble (no hace falta repartir)
-- o cuando el reparto todavía no se ha configurado explícitamente — en ese
-- caso la facturación reparte el total a partes iguales como respaldo.
ALTER TABLE contrato_inmueble ADD COLUMN importe INTEGER;
