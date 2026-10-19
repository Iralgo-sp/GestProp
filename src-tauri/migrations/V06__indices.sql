-- ============================================================
-- V06 · Índices de rendimiento
-- ============================================================

-- historial
CREATE INDEX ix_historial_tabla_id ON historial_cambios (tabla, registro_id);

-- titularidad
CREATE INDEX ix_titularidad_inmueble ON titularidad (inmueble_id);
CREATE INDEX ix_titularidad_titular  ON titularidad (titular_id);

-- contrato
CREATE INDEX ix_contrato_estado      ON contrato (estado);
CREATE INDEX ix_contrato_fecha_inicio ON contrato (fecha_inicio);
CREATE INDEX ix_contrato_fecha_fin   ON contrato (fecha_fin_prevista);

-- contrato_inmueble
CREATE INDEX ix_contrato_inmueble_contrato ON contrato_inmueble (contrato_id);
CREATE INDEX ix_contrato_inmueble_inmueble ON contrato_inmueble (inmueble_id);

-- contrato_participante
CREATE INDEX ix_participante_contrato     ON contrato_participante (contrato_id);
CREATE INDEX ix_participante_arrendatario ON contrato_participante (arrendatario_id);

-- contrato_condicion
CREATE INDEX ix_condicion_contrato ON contrato_condicion (contrato_id);

-- factura
CREATE INDEX ix_factura_titular  ON factura (titular_id);
CREATE INDEX ix_factura_contrato ON factura (contrato_id);
CREATE INDEX ix_factura_estado   ON factura (estado);
CREATE INDEX ix_factura_vencimiento ON factura (fecha_vencimiento);

-- cobro
CREATE INDEX ix_cobro_titular     ON cobro (titular_id);
CREATE INDEX ix_cobro_arrendatario ON cobro (arrendatario_id);
CREATE INDEX ix_cobro_estado      ON cobro (estado);
CREATE INDEX ix_cobro_fecha       ON cobro (fecha);

-- cobro_asignacion
CREATE INDEX ix_cobro_asig_cobro   ON cobro_asignacion (cobro_id);
CREATE INDEX ix_cobro_asig_factura ON cobro_asignacion (factura_id);

-- gasto
CREATE INDEX ix_gasto_titular    ON gasto (titular_id);
CREATE INDEX ix_gasto_proveedor  ON gasto (proveedor_id);
CREATE INDEX ix_gasto_estado     ON gasto (estado);
CREATE INDEX ix_gasto_vencimiento ON gasto (fecha_vencimiento);

-- gasto_imputacion
CREATE INDEX ix_gasto_imp_gasto   ON gasto_imputacion (gasto_id);
CREATE INDEX ix_gasto_imp_inmueble ON gasto_imputacion (inmueble_id);

-- pago
CREATE INDEX ix_pago_titular   ON pago (titular_id);
CREATE INDEX ix_pago_proveedor ON pago (proveedor_id);
CREATE INDEX ix_pago_estado    ON pago (estado);

-- pago_asignacion
CREATE INDEX ix_pago_asig_pago  ON pago_asignacion (pago_id);
CREATE INDEX ix_pago_asig_gasto ON pago_asignacion (gasto_id);

-- prevision_ocurrencia
CREATE INDEX ix_prevision_oc_prevision ON prevision_ocurrencia (prevision_id);
CREATE INDEX ix_prevision_oc_fecha     ON prevision_ocurrencia (fecha_prevista);
CREATE INDEX ix_prevision_oc_estado    ON prevision_ocurrencia (estado);

-- fianza
CREATE INDEX ix_fianza_contrato ON fianza (contrato_id);

-- documento_vinculo
CREATE INDEX ix_doc_vinculo_entidad ON documento_vinculo (entidad_tipo, entidad_id);
CREATE INDEX ix_doc_vinculo_doc     ON documento_vinculo (documento_id);

-- incidencia
CREATE INDEX ix_incidencia_inmueble ON incidencia (inmueble_id);
CREATE INDEX ix_incidencia_estado   ON incidencia (estado);
