-- ============================================================
-- V10 · Varias cuentas bancarias por titular, asignables por contrato
-- ============================================================
-- Permite que distintos inquilinos paguen en cuentas distintas del mismo
-- titular: cada contrato puede fijar su propia cuenta de cobro; si no se
-- fija ninguna, se usa la cuenta predeterminada del titular.

CREATE TABLE cuenta_bancaria (
    id               INTEGER PRIMARY KEY,
    titular_id       INTEGER NOT NULL REFERENCES titular(id),
    alias            TEXT    NOT NULL,
    iban             TEXT    NOT NULL,
    es_predeterminada INTEGER NOT NULL DEFAULT 0 CHECK (es_predeterminada IN (0,1)),
    notas            TEXT,
    creado_en        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

ALTER TABLE contrato ADD COLUMN cuenta_bancaria_id INTEGER REFERENCES cuenta_bancaria(id);
