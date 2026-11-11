-- numero_completo era globalmente UNIQUE, pero las series son por-titular:
-- dos titulares distintos pueden tener su propio "R2026-0001" sin conflicto.
-- Cambiamos a UNIQUE(titular_id, numero_completo).
--
-- También corregimos contadores de serie_factura que pudieran haberse
-- desincronizado (emisiones fallidas anteriores al fix de transacción):
-- el ultimo_numero de cada serie se recalcula como el número máximo real
-- asignado a facturas emitidas en esa serie.

PRAGMA foreign_keys = OFF;

CREATE TABLE factura_v7 (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL,
    serie_id                INTEGER REFERENCES serie_factura(id),
    numero                  INTEGER,
    numero_completo         TEXT,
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
    factura_rectificada_id  INTEGER REFERENCES factura_v7(id),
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
    UNIQUE (titular_id, codigo),
    UNIQUE (titular_id, numero_completo)
);

INSERT INTO factura_v7 SELECT * FROM factura;

DROP TABLE factura;
ALTER TABLE factura_v7 RENAME TO factura;

-- Corregir contadores desincronizados: ultimo_numero debe coincidir con
-- el mayor número ya asignado en cada serie (0 si no hay ninguno emitido).
UPDATE serie_factura SET ultimo_numero = (
    SELECT COALESCE(MAX(numero), 0)
    FROM factura
    WHERE serie_id = serie_factura.id
      AND estado NOT IN ('borrador', 'anulada')
);

PRAGMA foreign_keys = ON;
