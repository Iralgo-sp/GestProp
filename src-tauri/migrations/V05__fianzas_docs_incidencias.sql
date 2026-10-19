-- ============================================================
-- V05 · Fianzas, documentos e incidencias
-- ============================================================

PRAGMA foreign_keys = ON;

-- ── Organismos de depósito de fianza ─────────────────────────
CREATE TABLE organismo_deposito (
    id                      INTEGER PRIMARY KEY,
    comunidad_autonoma      TEXT    NOT NULL UNIQUE,
    nombre                  TEXT    NOT NULL,
    plazo_deposito_dias     INTEGER NOT NULL DEFAULT 30,
    notas                   TEXT
);

INSERT INTO organismo_deposito (comunidad_autonoma, nombre, plazo_deposito_dias) VALUES
    ('Andalucía',           'Agencia de la Vivienda y Rehabilitación de Andalucía (AVRA)', 60),
    ('Aragón',              'Instituto Aragonés de la Vivienda', 30),
    ('Asturias',            'VIPASA / Consejería de Vivienda', 30),
    ('Islas Baleares',      'Institut Balear de l''Habitatge (IBAVI)', 30),
    ('Canarias',            'Instituto Canario de la Vivienda', 30),
    ('Cantabria',           'Consejería de Obras Públicas y Vivienda', 30),
    ('Castilla-La Mancha',  'Instituto de la Vivienda de Castilla-La Mancha', 30),
    ('Castilla y León',     'Gerencia de Servicios Sociales / Vivienda', 30),
    ('Cataluña',            'INCASOL', 30),
    ('Comunitat Valenciana','AVSL / Agència Valenciana de la Vivenda', 30),
    ('Extremadura',         'Dirección General de Urbanismo y Ordenación del Territorio', 30),
    ('Galicia',             'Instituto Galego da Vivenda e Solo (IGVS)', 30),
    ('La Rioja',            'Consejería de Hacienda y Vivienda', 30),
    ('Comunidad de Madrid', 'Agencia de Vivienda Social (AVS)', 30),
    ('Región de Murcia',    'Instituto de Vivienda y Suelo', 30),
    ('Navarra',             'Nasuvinsa / Departamento de Vivienda', 30),
    ('País Vasco',          'Eskegi / Departamento de Vivienda', 30),
    ('Ceuta',               'Ciudad Autónoma de Ceuta', 30),
    ('Melilla',             'Ciudad Autónoma de Melilla', 30);

-- ── Fianza ────────────────────────────────────────────────────
CREATE TABLE fianza (
    id                      INTEGER PRIMARY KEY,
    contrato_id             INTEGER NOT NULL REFERENCES contrato(id),
    tipo                    TEXT    NOT NULL CHECK (tipo IN ('fianza_legal','garantia_adicional','aval_bancario','seguro_impago','otro')),
    importe_pactado         INTEGER NOT NULL,   -- céntimos
    mensualidades           REAL,
    organismo_id            INTEGER REFERENCES organismo_deposito(id),
    estado                  TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (estado IN ('pendiente','recibida','depositada','devuelta','cerrada')),
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Movimientos de fianza ─────────────────────────────────────
CREATE TABLE fianza_movimiento (
    id              INTEGER PRIMARY KEY,
    fianza_id       INTEGER NOT NULL REFERENCES fianza(id),
    tipo            TEXT    NOT NULL CHECK (tipo IN (
                        'recibida_inquilino','depositada_organismo',
                        'recuperada_organismo','devuelta_inquilino','retenida')),
    fecha           TEXT    NOT NULL,
    importe         INTEGER NOT NULL,   -- céntimos
    motivo          TEXT,
    documento_id    INTEGER,
    creado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Documento ─────────────────────────────────────────────────
CREATE TABLE documento (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo                TEXT    NOT NULL,   -- valor libre + categoría
    categoria_id        INTEGER REFERENCES categoria(id),
    nombre              TEXT    NOT NULL,
    fecha_documento     TEXT,
    fecha_caducidad     TEXT,
    fecha_incorporacion TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    ruta                TEXT,
    hash_archivo        TEXT,
    sustituido_por_id   INTEGER REFERENCES documento(id),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Vínculo documento ↔ cualquier entidad ────────────────────
CREATE TABLE documento_vinculo (
    id              INTEGER PRIMARY KEY,
    documento_id    INTEGER NOT NULL REFERENCES documento(id),
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN (
                        'inmueble','contrato','factura','cobro','gasto','pago',
                        'fianza','titular','arrendatario','proveedor','incidencia')),
    entidad_id      INTEGER NOT NULL,
    UNIQUE (documento_id, entidad_tipo, entidad_id)
);

-- ── Incidencia ────────────────────────────────────────────────
CREATE TABLE incidencia (
    id              INTEGER PRIMARY KEY,
    codigo          TEXT    NOT NULL UNIQUE,
    inmueble_id     INTEGER NOT NULL REFERENCES inmueble(id),
    fecha_apertura  TEXT    NOT NULL,
    descripcion     TEXT    NOT NULL,
    prioridad       TEXT    NOT NULL DEFAULT 'normal' CHECK (prioridad IN ('baja','normal','alta','urgente')),
    estado          TEXT    NOT NULL DEFAULT 'abierta'
                        CHECK (estado IN ('abierta','en_curso','pendiente_tercero','resuelta','cerrada')),
    proveedor_id    INTEGER REFERENCES proveedor(id),
    fecha_resolucion TEXT,
    resolucion      TEXT,
    notas           TEXT,
    creado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Vínculo incidencia ↔ gastos/documentos ───────────────────
CREATE TABLE incidencia_vinculo (
    id              INTEGER PRIMARY KEY,
    incidencia_id   INTEGER NOT NULL REFERENCES incidencia(id),
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN ('gasto','documento')),
    entidad_id      INTEGER NOT NULL,
    UNIQUE (incidencia_id, entidad_tipo, entidad_id)
);
