-- ============================================================
-- V09 · Configuración de series de facturación por titular
-- ============================================================
-- Cuatro series por titular y año: factura/recibo × ordinaria/rectificativa.
-- "Factura" = inmuebles sujetos a IVA (locales, negocios);
-- "Recibo"  = vivienda (exenta de IVA).

CREATE TABLE serie_factura_config (
    id              INTEGER PRIMARY KEY,
    titular_id      INTEGER NOT NULL REFERENCES titular(id),
    documento       TEXT    NOT NULL CHECK (documento IN ('factura','recibo')),
    tipo            TEXT    NOT NULL CHECK (tipo IN ('ordinaria','rectificativa')),
    prefijo         TEXT    NOT NULL DEFAULT '',
    numero_inicial  INTEGER NOT NULL DEFAULT 1,
    UNIQUE (titular_id, documento, tipo)
);
