-- V32 · Backfill concepto_linea en apuntes existentes
-- Los apuntes generados antes del fix tenían concepto_linea = NULL.
-- Se rellena con el concepto del asiento cabecera para que los listados
-- contables muestren un concepto coherente en todas las líneas.

UPDATE apunte_contable
SET concepto_linea = (
    SELECT concepto FROM asiento_contable WHERE id = apunte_contable.asiento_id
)
WHERE concepto_linea IS NULL;
