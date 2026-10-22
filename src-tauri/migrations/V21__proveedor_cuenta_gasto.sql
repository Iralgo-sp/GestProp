-- ============================================================
-- V21 · Cuenta de gasto por defecto de un proveedor, por titular.
-- ============================================================
-- El proveedor es global (compartido entre titulares), pero el plan de
-- cuentas es propio de cada titular — por eso la cuenta a usar para
-- contabilizar las facturas de un proveedor se guarda por (proveedor,
-- titular), no como una columna directa en `proveedor`.

CREATE TABLE proveedor_cuenta_contable (
    id                 INTEGER PRIMARY KEY,
    proveedor_id       INTEGER NOT NULL REFERENCES proveedor(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_contable_id INTEGER NOT NULL REFERENCES cuenta_contable(id),
    UNIQUE (proveedor_id, titular_id)
);
