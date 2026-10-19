-- ============================================================
-- V02 · Contratos
-- ============================================================

PRAGMA foreign_keys = ON;

CREATE TABLE contrato (
    id                          INTEGER PRIMARY KEY,
    codigo                      TEXT    NOT NULL UNIQUE,
    ref_externa                 TEXT,
    tipo                        TEXT    NOT NULL CHECK (tipo IN ('vivienda_habitual','temporada','uso_distinto','garaje','otro')),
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
    primer_periodo_facturable   TEXT,
    prorratear_primer_mes       INTEGER NOT NULL DEFAULT 1 CHECK (prorratear_primer_mes IN (0,1)),
    iva_defecto                 INTEGER NOT NULL DEFAULT 0,        -- centésimas
    retencion_defecto           INTEGER NOT NULL DEFAULT 0,        -- centésimas
    notas                       TEXT,
    creado_en                   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Inmuebles del contrato (principal + accesorios) ───────────
CREATE TABLE contrato_inmueble (
    id              INTEGER PRIMARY KEY,
    contrato_id     INTEGER NOT NULL REFERENCES contrato(id),
    inmueble_id     INTEGER NOT NULL REFERENCES inmueble(id),
    es_principal    INTEGER NOT NULL DEFAULT 1 CHECK (es_principal IN (0,1)),
    fecha_inicio    TEXT    NOT NULL,
    fecha_fin       TEXT,
    notas           TEXT,
    UNIQUE (contrato_id, inmueble_id, fecha_inicio)
);

-- ── Participantes y repartos por periodo ─────────────────────
CREATE TABLE contrato_participante (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    arrendatario_id     INTEGER NOT NULL REFERENCES arrendatario(id),
    fecha_desde         TEXT    NOT NULL,
    fecha_hasta         TEXT,
    porcentaje          INTEGER NOT NULL,   -- centésimas; suma en cada día = 10000
    recibe_factura      INTEGER NOT NULL DEFAULT 1 CHECK (recibe_factura IN (0,1)),
    obligado_pago       INTEGER NOT NULL DEFAULT 1 CHECK (obligado_pago IN (0,1)),
    UNIQUE (contrato_id, arrendatario_id, fecha_desde)
);

-- ── Condiciones económicas por periodo ────────────────────────
CREATE TABLE contrato_condicion (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    concepto            TEXT    NOT NULL CHECK (concepto IN ('renta','comunidad','ibi','suministros','otro')),
    descripcion         TEXT,
    importe             INTEGER NOT NULL,   -- céntimos
    periodicidad        TEXT    NOT NULL DEFAULT 'mensual' CHECK (periodicidad IN ('mensual','trimestral','anual')),
    fecha_efecto        TEXT    NOT NULL,
    fecha_acuerdo       TEXT,
    criterio_reparto    TEXT    NOT NULL DEFAULT 'participacion' CHECK (criterio_reparto IN ('participacion','especifico')),
    motivo              TEXT,
    documento_id        INTEGER,            -- enlace opcional a documento
    UNIQUE (contrato_id, concepto, fecha_efecto)
);

-- ── Revisión de renta ────────────────────────────────────────
CREATE TABLE revision_renta (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    fecha_prevista      TEXT    NOT NULL,
    indice_referencia   TEXT,
    importe_propuesto   INTEGER,            -- céntimos
    importe_confirmado  INTEGER,            -- céntimos; se rellena al confirmar
    estado              TEXT    NOT NULL DEFAULT 'pendiente'
                            CHECK (estado IN ('pendiente','confirmada','descartada')),
    motivo              TEXT,
    condicion_id        INTEGER REFERENCES contrato_condicion(id),  -- fila creada al confirmar
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
