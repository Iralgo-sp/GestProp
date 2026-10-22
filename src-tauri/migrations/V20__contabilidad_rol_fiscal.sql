-- ============================================================
-- V20 · Rol fiscal de las cuentas contables (para modelos 111/303
-- en la Fase 2: el cálculo sumará los apuntes de las cuentas
-- marcadas con cada rol, en vez de derivarlo del código de cuenta).
-- ============================================================

ALTER TABLE cuenta_contable_plantilla ADD COLUMN rol_fiscal TEXT
    CHECK (rol_fiscal IN ('iva_repercutido','iva_soportado','retencion_practicada','retencion_soportada'));

ALTER TABLE cuenta_contable ADD COLUMN rol_fiscal TEXT
    CHECK (rol_fiscal IN ('iva_repercutido','iva_soportado','retencion_practicada','retencion_soportada'));

-- Etiquetar la plantilla, para que las próximas copias (al activar un
-- titular) ya vengan marcadas de serie.
UPDATE cuenta_contable_plantilla SET rol_fiscal = 'iva_repercutido'      WHERE codigo = '477';
UPDATE cuenta_contable_plantilla SET rol_fiscal = 'iva_soportado'        WHERE codigo = '472';
UPDATE cuenta_contable_plantilla SET rol_fiscal = 'retencion_practicada' WHERE codigo = '4751';
UPDATE cuenta_contable_plantilla SET rol_fiscal = 'retencion_soportada'  WHERE codigo = '473';

-- Backfill de los planes de cuentas ya copiados antes de esta migración.
UPDATE cuenta_contable SET rol_fiscal = 'iva_repercutido'      WHERE codigo = '477'  AND rol_fiscal IS NULL;
UPDATE cuenta_contable SET rol_fiscal = 'iva_soportado'        WHERE codigo = '472'  AND rol_fiscal IS NULL;
UPDATE cuenta_contable SET rol_fiscal = 'retencion_practicada' WHERE codigo = '4751' AND rol_fiscal IS NULL;
UPDATE cuenta_contable SET rol_fiscal = 'retencion_soportada'  WHERE codigo = '473'  AND rol_fiscal IS NULL;
