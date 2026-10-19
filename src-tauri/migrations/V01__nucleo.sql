-- ============================================================
-- V01 · Núcleo: titular, inmueble, titularidad, arrendatario, contacto
-- ============================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ── Historial transversal ─────────────────────────────────────
CREATE TABLE historial_cambios (
    id              INTEGER PRIMARY KEY,
    tabla           TEXT    NOT NULL,
    registro_id     INTEGER NOT NULL,
    campo           TEXT    NOT NULL,
    valor_anterior  TEXT,
    valor_nuevo     TEXT,
    fecha           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    motivo          TEXT
);

-- ── Configuración general ─────────────────────────────────────
CREATE TABLE configuracion (
    clave   TEXT PRIMARY KEY,
    valor   TEXT NOT NULL,
    notas   TEXT
);

INSERT INTO configuracion (clave, valor) VALUES
    ('dias_aviso_vencimiento_contrato', '60'),
    ('dias_aviso_revision_renta', '30'),
    ('dias_aviso_factura_pendiente', '7'),
    ('dias_aviso_prevision_gasto', '7'),
    ('carpeta_copia_seguridad', ''),
    ('carpeta_documentos', ''),
    ('iva_vivienda_porcentaje', '0'),
    ('iva_local_porcentaje', '2100'),
    ('retencion_local_porcentaje', '1900'),
    ('formato_fecha', 'DD/MM/YYYY');

-- ── Categorías ────────────────────────────────────────────────
CREATE TABLE categoria (
    id          INTEGER PRIMARY KEY,
    tipo        TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto','documento','incidencia','servicio')),
    codigo      TEXT NOT NULL UNIQUE,
    nombre      TEXT NOT NULL,
    activa      INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    orden       INTEGER NOT NULL DEFAULT 0
);

-- ── Titular ──────────────────────────────────────────────────
CREATE TABLE titular (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo_persona        TEXT    NOT NULL DEFAULT 'fisica' CHECK (tipo_persona IN ('fisica','juridica')),
    nombre              TEXT    NOT NULL,
    nif                 TEXT,
    nombre_comercial    TEXT,
    telefono            TEXT,
    email               TEXT,
    direccion           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    regimen_iva         TEXT    NOT NULL DEFAULT 'general' CHECK (regimen_iva IN ('general','simplificado','recargo_equivalencia','exento','otro')),
    deducibilidad_iva   TEXT    NOT NULL DEFAULT 'total' CHECK (deducibilidad_iva IN ('total','no_deducible','prorrata','pendiente')),
    email_facturacion   TEXT,
    logotipo_ruta       TEXT,
    idioma              TEXT    NOT NULL DEFAULT 'es',
    plazo_pago_dias     INTEGER NOT NULL DEFAULT 30,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Prorrata por titular y ejercicio ─────────────────────────
CREATE TABLE prorrata_titular (
    id                      INTEGER PRIMARY KEY,
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    ejercicio               INTEGER NOT NULL,
    porcentaje_provisional  INTEGER NOT NULL DEFAULT 0,  -- centésimas
    porcentaje_definitivo   INTEGER,
    notas                   TEXT,
    UNIQUE (titular_id, ejercicio)
);

-- ── Serie de factura ─────────────────────────────────────────
CREATE TABLE serie_factura (
    id              INTEGER PRIMARY KEY,
    titular_id      INTEGER NOT NULL REFERENCES titular(id),
    codigo          TEXT    NOT NULL,
    prefijo         TEXT    NOT NULL,
    tipo            TEXT    NOT NULL DEFAULT 'ordinaria' CHECK (tipo IN ('ordinaria','rectificativa')),
    ejercicio       INTEGER NOT NULL,
    ultimo_numero   INTEGER NOT NULL DEFAULT 0,
    activa          INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    UNIQUE (titular_id, codigo, ejercicio)
);

-- ── Inmueble ─────────────────────────────────────────────────
CREATE TABLE inmueble (
    id              INTEGER PRIMARY KEY,
    codigo          TEXT    NOT NULL UNIQUE,
    nombre          TEXT,
    tipo            TEXT    NOT NULL CHECK (tipo IN ('vivienda','local','oficina','garaje','trastero','almacen','terreno','otro')),
    direccion       TEXT    NOT NULL,
    cp              TEXT,
    municipio       TEXT,
    provincia       TEXT,
    comunidad_autonoma TEXT,
    ref_catastral   TEXT,
    ref_registral   TEXT,
    superficie_m2   REAL,
    descripcion     TEXT,
    uso_fiscal      TEXT    NOT NULL DEFAULT 'vivienda' CHECK (uso_fiscal IN ('vivienda','no_vivienda')),
    estado_manual   TEXT    CHECK (estado_manual IN ('reservado','no_disponible','archivado')),
    motivo_estado   TEXT,
    fecha_estado    TEXT,
    notas           TEXT,
    creado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en    TEXT
);

-- ── Titularidad (historial propietarios de un inmueble) ───────
CREATE TABLE titularidad (
    id                      INTEGER PRIMARY KEY,
    inmueble_id             INTEGER NOT NULL REFERENCES inmueble(id),
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    fecha_inicio            TEXT    NOT NULL,
    fecha_fin               TEXT,
    fecha_adquisicion       TEXT,
    precio_adquisicion      INTEGER,  -- céntimos
    gastos_adquisicion      INTEGER,  -- céntimos
    notas                   TEXT
);

-- No pueden solapar dos titularidades del mismo inmueble
CREATE UNIQUE INDEX ux_titularidad_vigente
    ON titularidad (inmueble_id)
    WHERE fecha_fin IS NULL;

-- ── Arrendatario ─────────────────────────────────────────────
CREATE TABLE arrendatario (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo_persona        TEXT    NOT NULL DEFAULT 'fisica' CHECK (tipo_persona IN ('fisica','juridica')),
    nombre              TEXT    NOT NULL,
    nif                 TEXT,
    nombre_comercial    TEXT,
    es_empresario       INTEGER NOT NULL DEFAULT 0 CHECK (es_empresario IN (0,1)),
    telefono            TEXT,
    email               TEXT,
    direccion           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    idioma              TEXT    NOT NULL DEFAULT 'es',
    email_facturacion   TEXT,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Contacto adicional (arrendatario o proveedor) ────────────
CREATE TABLE contacto (
    id              INTEGER PRIMARY KEY,
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN ('arrendatario','proveedor')),
    entidad_id      INTEGER NOT NULL,
    nombre          TEXT    NOT NULL,
    funcion         TEXT,
    telefono        TEXT,
    email           TEXT,
    notas           TEXT
);
