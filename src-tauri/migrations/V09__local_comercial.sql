-- Renombrar el tipo de contrato 'uso_distinto' a 'local_comercial'
-- SQLite no permite modificar CHECK constraints con ALTER TABLE;
-- se recrea la tabla con el nuevo valor en la restricción.

PRAGMA foreign_keys = OFF;

CREATE TABLE contrato_new (
    id                          INTEGER PRIMARY KEY,
    codigo                      TEXT    NOT NULL UNIQUE,
    ref_externa                 TEXT,
    tipo                        TEXT    NOT NULL CHECK (tipo IN ('vivienda_habitual','temporada','local_comercial','garaje','otro')),
    titular_id                  INTEGER REFERENCES titular(id),
    fecha_firma                 TEXT,
    fecha_inicio                TEXT    NOT NULL,
    fecha_fin_prevista          TEXT,
    fecha_posesion              TEXT,
    fecha_fin_real              TEXT,
    motivo_fin                  TEXT,
    estado                      TEXT    NOT NULL DEFAULT 'borrador'
                                    CHECK (estado IN ('borrador','pendiente_inicio','activo','finalizado','resuelto','cancelado')),
    modalidad_factura           TEXT    NOT NULL DEFAULT 'individual' CHECK (modalidad_factura IN ('conjunta','individual')),
    serie_factura_id            INTEGER REFERENCES serie_factura(id),
    dia_vencimiento             INTEGER NOT NULL DEFAULT 1 CHECK (dia_vencimiento BETWEEN 1 AND 28),
    plazo_pago_dias             INTEGER NOT NULL DEFAULT 30,
    forma_pago                  TEXT    NOT NULL DEFAULT 'transferencia',
    cuenta_bancaria_id          INTEGER REFERENCES cuenta_bancaria(id),
    primer_periodo_facturable   TEXT,
    prorratear_primer_mes       INTEGER NOT NULL DEFAULT 1 CHECK (prorratear_primer_mes IN (0,1)),
    tipo_documento_fiscal       TEXT    NOT NULL DEFAULT 'recibo',
    iva_defecto                 INTEGER NOT NULL DEFAULT 0,
    retencion_defecto           INTEGER NOT NULL DEFAULT 0,
    notas                       TEXT,
    creado_en                   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO contrato_new
    SELECT
        id, codigo, ref_externa,
        CASE WHEN tipo = 'uso_distinto' THEN 'local_comercial' ELSE tipo END,
        titular_id, fecha_firma, fecha_inicio, fecha_fin_prevista, fecha_posesion,
        fecha_fin_real, motivo_fin, estado, modalidad_factura, serie_factura_id,
        dia_vencimiento, plazo_pago_dias, forma_pago, cuenta_bancaria_id,
        primer_periodo_facturable, prorratear_primer_mes, tipo_documento_fiscal,
        iva_defecto, retencion_defecto, notas, creado_en, modificado_en
    FROM contrato;

DROP TABLE contrato;
ALTER TABLE contrato_new RENAME TO contrato;

PRAGMA foreign_keys = ON;
