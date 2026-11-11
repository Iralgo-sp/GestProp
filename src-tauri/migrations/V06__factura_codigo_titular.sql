-- Cambia UNIQUE(codigo) a UNIQUE(titular_id, codigo) en la tabla factura,
-- de modo que cada titular tenga su propia secuencia independiente de códigos
-- (FAC-0001, FAC-0002, …) en lugar de un contador global compartido.
--
-- SQLite no permite DROP CONSTRAINT, así que se recrea la tabla.

PRAGMA foreign_keys = OFF;

CREATE TABLE factura_nueva (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL,
    serie_id                INTEGER REFERENCES serie_factura(id),
    numero                  INTEGER,
    numero_completo         TEXT    UNIQUE,
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    contrato_id             INTEGER REFERENCES contrato(id),
    inmueble_id             INTEGER REFERENCES inmueble(id),
    fecha_emision           TEXT,
    fecha_operacion         TEXT,
    periodo_desde           TEXT,
    periodo_hasta           TEXT,
    fecha_vencimiento       TEXT,
    estado                  TEXT    NOT NULL DEFAULT 'borrador'
                                CHECK (estado IN ('borrador','emitida','cobro_parcial','cobrada','rectificada','anulada')),
    es_rectificativa        INTEGER NOT NULL DEFAULT 0 CHECK (es_rectificativa IN (0,1)),
    factura_rectificada_id  INTEGER REFERENCES factura_nueva(id),
    motivo_rectificacion    TEXT,
    snapshot_emisor         TEXT,
    snapshot_destinatario   TEXT,
    base_total              INTEGER NOT NULL DEFAULT 0,
    cuota_iva_total         INTEGER NOT NULL DEFAULT 0,
    retencion_total         INTEGER NOT NULL DEFAULT 0,
    total                   INTEGER NOT NULL DEFAULT 0,
    pdf_ruta                TEXT,
    pdf_hash                TEXT,
    hash_registro           TEXT,
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    fecha_envio_email       TEXT,
    UNIQUE (titular_id, codigo)
);

INSERT INTO factura_nueva SELECT * FROM factura;

DROP TABLE factura;
ALTER TABLE factura_nueva RENAME TO factura;

PRAGMA foreign_keys = ON;
