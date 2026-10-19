-- ============================================================
-- V04 · Proveedores, gastos, pagos, previsiones
-- ============================================================

PRAGMA foreign_keys = ON;

-- ── Proveedor ─────────────────────────────────────────────────
CREATE TABLE proveedor (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo                TEXT    NOT NULL DEFAULT 'empresa' CHECK (tipo IN ('empresa','profesional','particular','otro')),
    nombre              TEXT    NOT NULL,
    nif                 TEXT,
    nombre_comercial    TEXT,
    telefono            TEXT,
    email               TEXT,
    direccion           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    categorias          TEXT,   -- JSON array de categoría ids
    plazo_pago_dias     INTEGER NOT NULL DEFAULT 30,
    forma_pago          TEXT    NOT NULL DEFAULT 'transferencia',
    iban                TEXT,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Gasto ─────────────────────────────────────────────────────
CREATE TABLE gasto (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL UNIQUE,
    tipo_documento          TEXT    NOT NULL DEFAULT 'factura'
                                CHECK (tipo_documento IN ('factura','factura_simplificada','recibo','tributo','otro')),
    proveedor_id            INTEGER REFERENCES proveedor(id),
    snapshot_proveedor      TEXT,   -- JSON fijo al registrar
    numero_documento        TEXT,
    fecha_documento         TEXT,
    fecha_recepcion         TEXT,
    fecha_vencimiento       TEXT,
    periodo_desde           TEXT,
    periodo_hasta           TEXT,
    categoria_id            INTEGER REFERENCES categoria(id),
    descripcion             TEXT,
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    base                    INTEGER NOT NULL DEFAULT 0,     -- céntimos
    cuota_iva               INTEGER NOT NULL DEFAULT 0,     -- céntimos
    otros_impuestos         INTEGER NOT NULL DEFAULT 0,     -- céntimos
    retencion               INTEGER NOT NULL DEFAULT 0,     -- céntimos
    total                   INTEGER NOT NULL DEFAULT 0,     -- céntimos
    iva_deducible           INTEGER NOT NULL DEFAULT 0,     -- céntimos
    iva_no_deducible        INTEGER NOT NULL DEFAULT 0,     -- céntimos
    revision_fiscal         TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (revision_fiscal IN ('pendiente','revisado','consultar_asesor')),
    repercutible            TEXT    NOT NULL DEFAULT 'no' CHECK (repercutible IN ('no','si','revisar')),
    estado                  TEXT    NOT NULL DEFAULT 'borrador'
                                CHECK (estado IN ('borrador','registrado','anulado')),
    prevision_ocurrencia_id INTEGER,    -- FK añadida más abajo
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Imputación de gasto a inmuebles ──────────────────────────
CREATE TABLE gasto_imputacion (
    id          INTEGER PRIMARY KEY,
    gasto_id    INTEGER NOT NULL REFERENCES gasto(id),
    inmueble_id INTEGER NOT NULL REFERENCES inmueble(id),
    importe     INTEGER NOT NULL,   -- céntimos
    criterio    TEXT    NOT NULL DEFAULT 'fijo'
                    CHECK (criterio IN ('fijo','porcentaje','igualitario','superficie')),
    UNIQUE (gasto_id, inmueble_id)
);

-- ── Repercusión del gasto al arrendatario ────────────────────
CREATE TABLE gasto_repercusion (
    id                      INTEGER PRIMARY KEY,
    gasto_id                INTEGER NOT NULL REFERENCES gasto(id),
    contrato_id             INTEGER NOT NULL REFERENCES contrato(id),
    concepto                TEXT    NOT NULL,
    importe_repercutido     INTEGER NOT NULL,   -- céntimos
    importe_titular         INTEGER NOT NULL DEFAULT 0, -- parte que asume el titular
    fecha_prevista          TEXT,
    factura_linea_id        INTEGER REFERENCES factura_linea(id),
    estado                  TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (estado IN ('pendiente','facturado','descartado')),
    UNIQUE (gasto_id, factura_linea_id) -- una línea solo repercute un gasto
);

-- FK diferida: factura_linea.gasto_repercusion_id
-- (ya declarado en V03; en SQLite las FK deben estar en la tabla hija)

-- ── Pago a proveedor ─────────────────────────────────────────
CREATE TABLE pago (
    id              INTEGER PRIMARY KEY,
    codigo          TEXT    NOT NULL UNIQUE,
    fecha           TEXT    NOT NULL,
    importe         INTEGER NOT NULL,   -- céntimos
    medio           TEXT    NOT NULL DEFAULT 'transferencia'
                        CHECK (medio IN ('transferencia','recibo','efectivo','bizum','cheque','otro')),
    referencia      TEXT,
    proveedor_id    INTEGER REFERENCES proveedor(id),
    titular_id      INTEGER NOT NULL REFERENCES titular(id),
    estado          TEXT    NOT NULL DEFAULT 'sin_asignar'
                        CHECK (estado IN ('sin_asignar','parcial','asignado','anulado')),
    motivo_anulacion TEXT,
    documento_id    INTEGER,
    notas           TEXT,
    creado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Asignaciones pago ↔ gasto ────────────────────────────────
CREATE TABLE pago_asignacion (
    id          INTEGER PRIMARY KEY,
    pago_id     INTEGER NOT NULL REFERENCES pago(id),
    gasto_id    INTEGER NOT NULL REFERENCES gasto(id),
    importe     INTEGER NOT NULL,   -- céntimos
    fecha       TEXT    NOT NULL,
    anulada     INTEGER NOT NULL DEFAULT 0 CHECK (anulada IN (0,1)),
    motivo      TEXT,
    creado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Previsión de gasto recurrente ────────────────────────────
CREATE TABLE prevision_gasto (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    descripcion         TEXT    NOT NULL,
    proveedor_id        INTEGER REFERENCES proveedor(id),
    inmueble_id         INTEGER REFERENCES inmueble(id),
    categoria_id        INTEGER REFERENCES categoria(id),
    importe_estimado    INTEGER NOT NULL DEFAULT 0, -- céntimos
    fijo_o_variable     TEXT    NOT NULL DEFAULT 'fijo' CHECK (fijo_o_variable IN ('fijo','variable')),
    periodicidad        TEXT    NOT NULL CHECK (periodicidad IN ('mensual','trimestral','semestral','anual','puntual')),
    proxima_fecha       TEXT,
    fecha_inicio        TEXT,
    fecha_fin           TEXT,
    estado              TEXT    NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','pausada','finalizada')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Ocurrencias de previsión ─────────────────────────────────
CREATE TABLE prevision_ocurrencia (
    id                  INTEGER PRIMARY KEY,
    prevision_id        INTEGER NOT NULL REFERENCES prevision_gasto(id),
    fecha_prevista      TEXT    NOT NULL,
    estado              TEXT    NOT NULL DEFAULT 'pendiente'
                            CHECK (estado IN ('pendiente','pospuesta','confirmada','descartada')),
    fecha_nueva         TEXT,   -- si se pospone
    motivo              TEXT,
    gasto_id            INTEGER REFERENCES gasto(id),
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (prevision_id, fecha_prevista)
);

-- FK circular: gasto.prevision_ocurrencia_id
-- No la declaramos como FK en SQLite para evitar complejidad circular;
-- la integridad se garantiza en la capa de aplicación.
