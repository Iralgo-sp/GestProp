-- ============================================================
-- V22 · Cuenta contable de "acreedor" del proveedor (400/410) y de
-- "cliente" del arrendatario (430), por titular — además de la cuenta
-- de gasto (6xx) del proveedor ya existente desde V21.
-- ============================================================
-- `proveedor_cuenta_contable` pasa a admitir varios roles por proveedor
-- y titular (gasto, acreedor); se recrea con una columna `rol` porque
-- SQLite no permite alterar un UNIQUE existente.

CREATE TABLE proveedor_cuenta_contable_v2 (
    id                 INTEGER PRIMARY KEY,
    proveedor_id       INTEGER NOT NULL REFERENCES proveedor(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    rol                TEXT    NOT NULL CHECK (rol IN ('gasto','acreedor')),
    cuenta_contable_id INTEGER NOT NULL REFERENCES cuenta_contable(id),
    UNIQUE (proveedor_id, titular_id, rol)
);

INSERT INTO proveedor_cuenta_contable_v2 (proveedor_id, titular_id, rol, cuenta_contable_id)
    SELECT proveedor_id, titular_id, 'gasto', cuenta_contable_id FROM proveedor_cuenta_contable;

DROP TABLE proveedor_cuenta_contable;
ALTER TABLE proveedor_cuenta_contable_v2 RENAME TO proveedor_cuenta_contable;

-- Cuenta de cliente (430) del arrendatario, por titular.
CREATE TABLE arrendatario_cuenta_contable (
    id                 INTEGER PRIMARY KEY,
    arrendatario_id    INTEGER NOT NULL REFERENCES arrendatario(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_contable_id INTEGER NOT NULL REFERENCES cuenta_contable(id),
    UNIQUE (arrendatario_id, titular_id)
);
