-- ============================================================
-- V11 · Tipo de documento fiscal explícito por contrato
-- ============================================================
-- Antes se deducía de inmueble.uso_fiscal al emitir; ahora el propio
-- contrato lo fija explícitamente (recibo sin IVA / factura con IVA y
-- retención configurables), por si el titular quiere tratarlo distinto
-- al valor por defecto del inmueble.

ALTER TABLE contrato ADD COLUMN tipo_documento_fiscal TEXT NOT NULL DEFAULT 'recibo';

UPDATE contrato SET tipo_documento_fiscal = 'factura'
WHERE id IN (
    SELECT ci.contrato_id FROM contrato_inmueble ci
    JOIN inmueble i ON i.id = ci.inmueble_id
    WHERE ci.es_principal = 1 AND i.uso_fiscal = 'no_vivienda'
);
