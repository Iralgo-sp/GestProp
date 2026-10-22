-- ============================================================
-- V25 · Retención IRPF por defecto del arrendatario.
-- ============================================================
-- Centésimas de punto porcentual (1900 = 19,00 %), misma convención que
-- factura_linea.tipo_retencion / contrato.retencion_defecto. NULL = sin
-- indicar. Precarga el campo "Retención (%)" al crear un contrato con este
-- arrendatario, igual que iva_defecto (V24) precarga "IVA (%)" — ambos
-- acaban en contrato.iva_defecto/retencion_defecto, que es lo que
-- crear_borrador_factura usa para calcular cada factura emitida.

ALTER TABLE arrendatario ADD COLUMN retencion_defecto INTEGER;
