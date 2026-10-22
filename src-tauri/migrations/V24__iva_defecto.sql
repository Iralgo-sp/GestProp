-- ============================================================
-- V24 · Tipo de IVA por defecto de proveedores y arrendatarios.
-- ============================================================
-- Centésimas de punto porcentual (2100 = 21,00 %), igual convención que
-- factura_linea.tipo_iva / gasto_linea.tipo_iva. NULL = sin indicar.
--   - Proveedor: precarga el IVA de las líneas al registrar uno de sus gastos.
--   - Arrendatario: precarga el IVA por defecto al crear un contrato con él.

ALTER TABLE proveedor    ADD COLUMN iva_defecto INTEGER;
ALTER TABLE arrendatario ADD COLUMN iva_defecto INTEGER;
