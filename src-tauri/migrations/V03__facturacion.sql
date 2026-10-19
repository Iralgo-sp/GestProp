-- ============================================================
-- V03 · Facturación y cobros
-- ============================================================

PRAGMA foreign_keys = ON;

-- ── Factura ───────────────────────────────────────────────────
CREATE TABLE factura (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL UNIQUE,
    serie_id                INTEGER REFERENCES serie_factura(id),
    numero                  INTEGER,
    numero_completo         TEXT    UNIQUE,     -- asignado al emitir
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
    factura_rectificada_id  INTEGER REFERENCES factura(id),
    motivo_rectificacion    TEXT,
    snapshot_emisor         TEXT,   -- JSON al emitir
    snapshot_destinatario   TEXT,   -- JSON al emitir (factura individual)
    base_total              INTEGER NOT NULL DEFAULT 0,         -- céntimos
    cuota_iva_total         INTEGER NOT NULL DEFAULT 0,         -- céntimos
    retencion_total         INTEGER NOT NULL DEFAULT 0,         -- céntimos
    total                   INTEGER NOT NULL DEFAULT 0,         -- céntimos
    pdf_ruta                TEXT,
    pdf_hash                TEXT,
    hash_registro           TEXT,   -- reservado para Verifactu
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Destinatarios (factura conjunta puede tener varios) ───────
CREATE TABLE factura_destinatario (
    id                  INTEGER PRIMARY KEY,
    factura_id          INTEGER NOT NULL REFERENCES factura(id),
    arrendatario_id     INTEGER NOT NULL REFERENCES arrendatario(id),
    porcentaje          INTEGER NOT NULL,   -- centésimas
    snapshot_datos      TEXT    NOT NULL,   -- JSON fijo al emitir
    UNIQUE (factura_id, arrendatario_id)
);

-- ── Líneas de factura ────────────────────────────────────────
CREATE TABLE factura_linea (
    id                  INTEGER PRIMARY KEY,
    factura_id          INTEGER NOT NULL REFERENCES factura(id),
    orden               INTEGER NOT NULL DEFAULT 1,
    concepto            TEXT    NOT NULL CHECK (concepto IN ('renta','gasto_repercutido','ajuste','descuento','otro')),
    descripcion         TEXT,
    periodo_desde       TEXT,
    periodo_hasta       TEXT,
    cantidad            INTEGER NOT NULL DEFAULT 1,     -- en centésimas para decimales
    precio_unitario     INTEGER NOT NULL DEFAULT 0,     -- céntimos
    base                INTEGER NOT NULL DEFAULT 0,     -- céntimos
    tipo_iva            INTEGER NOT NULL DEFAULT 0,     -- centésimas
    cuota_iva           INTEGER NOT NULL DEFAULT 0,     -- céntimos
    calificacion_iva    TEXT    NOT NULL DEFAULT 'gravada' CHECK (calificacion_iva IN ('gravada','exenta','no_sujeta','otro')),
    tipo_retencion      INTEGER NOT NULL DEFAULT 0,     -- centésimas
    cuota_retencion     INTEGER NOT NULL DEFAULT 0,     -- céntimos
    condicion_id        INTEGER REFERENCES contrato_condicion(id),
    gasto_repercusion_id INTEGER,   -- FK a gasto_repercusion, se añade en V04
    UNIQUE (factura_id, orden)
);

-- ── Cobros ────────────────────────────────────────────────────
CREATE TABLE cobro (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    fecha               TEXT    NOT NULL,
    importe             INTEGER NOT NULL,   -- céntimos
    medio               TEXT    NOT NULL DEFAULT 'transferencia'
                            CHECK (medio IN ('transferencia','recibo','efectivo','bizum','cheque','otro')),
    referencia          TEXT,
    arrendatario_id     INTEGER REFERENCES arrendatario(id),
    titular_id          INTEGER NOT NULL REFERENCES titular(id),
    estado              TEXT    NOT NULL DEFAULT 'sin_asignar'
                            CHECK (estado IN ('sin_asignar','parcial','asignado','anulado')),
    motivo_anulacion    TEXT,
    documento_id        INTEGER,
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Asignaciones cobro ↔ factura ──────────────────────────────
CREATE TABLE cobro_asignacion (
    id          INTEGER PRIMARY KEY,
    cobro_id    INTEGER NOT NULL REFERENCES cobro(id),
    factura_id  INTEGER NOT NULL REFERENCES factura(id),
    importe     INTEGER NOT NULL,   -- céntimos
    fecha       TEXT    NOT NULL,
    anulada     INTEGER NOT NULL DEFAULT 0 CHECK (anulada IN (0,1)),
    motivo      TEXT,
    creado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
