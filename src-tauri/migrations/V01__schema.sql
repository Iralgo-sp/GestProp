-- ============================================================
-- Schema inicial consolidado (sin módulo de Contabilidad)
-- Generado a partir de V01–V33 excluyendo tablas y columnas
-- contables (asiento, apunte, cuenta_contable, etc.)
-- ============================================================

-- ── Historial transversal ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS historial_cambios (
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
CREATE TABLE IF NOT EXISTS configuracion (
    clave   TEXT PRIMARY KEY,
    valor   TEXT NOT NULL,
    notas   TEXT
);

INSERT OR IGNORE INTO configuracion (clave, valor) VALUES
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
CREATE TABLE IF NOT EXISTS categoria (
    id          INTEGER PRIMARY KEY,
    tipo        TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto','documento','incidencia','servicio')),
    codigo      TEXT NOT NULL UNIQUE,
    nombre      TEXT NOT NULL,
    activa      INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    orden       INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO categoria (tipo, codigo, nombre, activa, orden) VALUES
    ('gasto', 'COMUNIDAD',    'Comunidad de propietarios',    1, 10),
    ('gasto', 'IBI',          'IBI y tasas municipales',      1, 20),
    ('gasto', 'SEGURO',       'Seguros',                      1, 30),
    ('gasto', 'MANTENIMIENTO','Mantenimiento y reparaciones',  1, 40),
    ('gasto', 'SUMINISTROS',  'Suministros',                  1, 50),
    ('gasto', 'GESTION',      'Gestión y administración',     1, 60),
    ('gasto', 'REFORMA',      'Obras y reformas',             1, 70),
    ('gasto', 'FINANCIERO',   'Gastos financieros',           1, 80),
    ('gasto', 'FISCAL',       'Gastos fiscales y legales',    1, 90),
    ('gasto', 'OTROS',        'Otros gastos',                 1, 100);

-- ── Titular ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS titular (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo_persona        TEXT    NOT NULL DEFAULT 'fisica' CHECK (tipo_persona IN ('fisica','juridica')),
    nombre              TEXT    NOT NULL,
    nif                 TEXT,
    nombre_comercial    TEXT,
    telefono            TEXT,
    email               TEXT,
    direccion           TEXT,
    cp                  TEXT,
    municipio           TEXT,
    provincia           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    regimen_iva         TEXT    NOT NULL DEFAULT 'general' CHECK (regimen_iva IN ('general','simplificado','recargo_equivalencia','exento','otro')),
    deducibilidad_iva   TEXT    NOT NULL DEFAULT 'total' CHECK (deducibilidad_iva IN ('total','no_deducible','prorrata','pendiente')),
    email_facturacion   TEXT,
    logotipo_ruta       TEXT,
    carpeta_documentos  TEXT,
    idioma              TEXT    NOT NULL DEFAULT 'es',
    plazo_pago_dias     INTEGER NOT NULL DEFAULT 30,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Prorrata por titular y ejercicio ─────────────────────────
CREATE TABLE IF NOT EXISTS prorrata_titular (
    id                      INTEGER PRIMARY KEY,
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    ejercicio               INTEGER NOT NULL,
    porcentaje_provisional  INTEGER NOT NULL DEFAULT 0,
    porcentaje_definitivo   INTEGER,
    notas                   TEXT,
    UNIQUE (titular_id, ejercicio)
);

-- ── Serie de factura ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS serie_factura (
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

-- ── Configuración de series de facturación por titular ────────
CREATE TABLE IF NOT EXISTS serie_factura_config (
    id              INTEGER PRIMARY KEY,
    titular_id      INTEGER NOT NULL REFERENCES titular(id),
    documento       TEXT    NOT NULL CHECK (documento IN ('factura','recibo')),
    tipo            TEXT    NOT NULL CHECK (tipo IN ('ordinaria','rectificativa')),
    prefijo         TEXT    NOT NULL DEFAULT '',
    numero_inicial  INTEGER NOT NULL DEFAULT 1,
    UNIQUE (titular_id, documento, tipo)
);

-- ── Cuentas bancarias del titular ─────────────────────────────
CREATE TABLE IF NOT EXISTS cuenta_bancaria (
    id                INTEGER PRIMARY KEY,
    titular_id        INTEGER NOT NULL REFERENCES titular(id),
    alias             TEXT    NOT NULL,
    iban              TEXT    NOT NULL,
    es_predeterminada INTEGER NOT NULL DEFAULT 0 CHECK (es_predeterminada IN (0,1)),
    notas             TEXT,
    creado_en         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Inmueble ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inmueble (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    nombre              TEXT,
    tipo                TEXT    NOT NULL CHECK (tipo IN ('vivienda','local','oficina','garaje','trastero','almacen','terreno','otro')),
    direccion           TEXT    NOT NULL,
    cp                  TEXT,
    municipio           TEXT,
    provincia           TEXT,
    comunidad_autonoma  TEXT,
    ref_catastral       TEXT,
    ref_registral       TEXT,
    superficie_m2       REAL,
    superficie_util_m2  REAL,
    descripcion         TEXT,
    uso_fiscal          TEXT    NOT NULL DEFAULT 'vivienda' CHECK (uso_fiscal IN ('vivienda','no_vivienda')),
    estado_manual       TEXT    CHECK (estado_manual IN ('reservado','no_disponible','archivado')),
    motivo_estado       TEXT,
    fecha_estado        TEXT,
    historico_ingresos  INTEGER,
    historico_gastos    INTEGER,
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Titularidad ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS titularidad (
    id                  INTEGER PRIMARY KEY,
    inmueble_id         INTEGER NOT NULL REFERENCES inmueble(id),
    titular_id          INTEGER NOT NULL REFERENCES titular(id),
    fecha_inicio        TEXT    NOT NULL,
    fecha_fin           TEXT,
    fecha_adquisicion   TEXT,
    precio_adquisicion  INTEGER,
    gastos_adquisicion  INTEGER,
    notario             TEXT,
    promotora           TEXT,
    notas               TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_titularidad_vigente
    ON titularidad (inmueble_id)
    WHERE fecha_fin IS NULL;

-- ── Arrendatario ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS arrendatario (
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
    cp                  TEXT,
    municipio           TEXT,
    provincia           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    idioma              TEXT    NOT NULL DEFAULT 'es',
    email_facturacion   TEXT,
    forma_pago          TEXT    NOT NULL DEFAULT 'transferencia',
    iban                TEXT,
    iva_defecto         INTEGER,
    retencion_defecto   INTEGER,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Cuenta bancaria propia por arrendatario ───────────────────
CREATE TABLE IF NOT EXISTS arrendatario_cuenta_bancaria (
    id                 INTEGER PRIMARY KEY,
    arrendatario_id    INTEGER NOT NULL REFERENCES arrendatario(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id INTEGER NOT NULL REFERENCES cuenta_bancaria(id),
    UNIQUE (arrendatario_id, titular_id)
);

-- ── Contacto adicional ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contacto (
    id              INTEGER PRIMARY KEY,
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN ('arrendatario','proveedor')),
    entidad_id      INTEGER NOT NULL,
    nombre          TEXT    NOT NULL,
    funcion         TEXT,
    telefono        TEXT,
    email           TEXT,
    notas           TEXT
);

-- ── Proveedor ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS proveedor (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo                TEXT    NOT NULL DEFAULT 'empresa' CHECK (tipo IN ('empresa','profesional','particular','otro')),
    nombre              TEXT    NOT NULL,
    nif                 TEXT,
    nombre_comercial    TEXT,
    telefono            TEXT,
    email               TEXT,
    direccion           TEXT,
    cp                  TEXT,
    municipio           TEXT,
    provincia           TEXT,
    domicilio_fiscal    TEXT,
    pais_residencia     TEXT    NOT NULL DEFAULT 'ES',
    categorias          TEXT,
    plazo_pago_dias     INTEGER NOT NULL DEFAULT 30,
    forma_pago          TEXT    NOT NULL DEFAULT 'transferencia',
    iban                TEXT,
    iva_defecto         INTEGER,
    estado              TEXT    NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','archivado')),
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archivado_en        TEXT
);

-- ── Cuenta bancaria propia por proveedor ─────────────────────
CREATE TABLE IF NOT EXISTS proveedor_cuenta_bancaria (
    id                 INTEGER PRIMARY KEY,
    proveedor_id       INTEGER NOT NULL REFERENCES proveedor(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id INTEGER NOT NULL REFERENCES cuenta_bancaria(id),
    UNIQUE (proveedor_id, titular_id)
);

-- ── Contrato ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contrato (
    id                          INTEGER PRIMARY KEY,
    codigo                      TEXT    NOT NULL UNIQUE,
    ref_externa                 TEXT,
    tipo                        TEXT    NOT NULL CHECK (tipo IN ('vivienda_habitual','temporada','uso_distinto','garaje','otro')),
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

-- ── Inmuebles del contrato ────────────────────────────────────
CREATE TABLE IF NOT EXISTS contrato_inmueble (
    id              INTEGER PRIMARY KEY,
    contrato_id     INTEGER NOT NULL REFERENCES contrato(id),
    inmueble_id     INTEGER NOT NULL REFERENCES inmueble(id),
    es_principal    INTEGER NOT NULL DEFAULT 1 CHECK (es_principal IN (0,1)),
    fecha_inicio    TEXT    NOT NULL,
    fecha_fin       TEXT,
    importe         INTEGER,
    notas           TEXT,
    UNIQUE (contrato_id, inmueble_id, fecha_inicio)
);

-- ── Participantes ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contrato_participante (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    arrendatario_id     INTEGER NOT NULL REFERENCES arrendatario(id),
    fecha_desde         TEXT    NOT NULL,
    fecha_hasta         TEXT,
    porcentaje          INTEGER NOT NULL,
    recibe_factura      INTEGER NOT NULL DEFAULT 1 CHECK (recibe_factura IN (0,1)),
    obligado_pago       INTEGER NOT NULL DEFAULT 1 CHECK (obligado_pago IN (0,1)),
    UNIQUE (contrato_id, arrendatario_id, fecha_desde)
);

-- ── Condiciones económicas ────────────────────────────────────
CREATE TABLE IF NOT EXISTS contrato_condicion (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    concepto            TEXT    NOT NULL CHECK (concepto IN ('renta','comunidad','ibi','suministros','otro')),
    descripcion         TEXT,
    importe             INTEGER NOT NULL,
    periodicidad        TEXT    NOT NULL DEFAULT 'mensual' CHECK (periodicidad IN ('mensual','trimestral','anual')),
    fecha_efecto        TEXT    NOT NULL,
    fecha_acuerdo       TEXT,
    criterio_reparto    TEXT    NOT NULL DEFAULT 'participacion' CHECK (criterio_reparto IN ('participacion','especifico')),
    motivo              TEXT,
    documento_id        INTEGER,
    UNIQUE (contrato_id, concepto, fecha_efecto)
);

-- ── Revisión de renta ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS revision_renta (
    id                  INTEGER PRIMARY KEY,
    contrato_id         INTEGER NOT NULL REFERENCES contrato(id),
    fecha_prevista      TEXT    NOT NULL,
    indice_referencia   TEXT,
    importe_propuesto   INTEGER,
    importe_confirmado  INTEGER,
    estado              TEXT    NOT NULL DEFAULT 'pendiente'
                            CHECK (estado IN ('pendiente','confirmada','descartada')),
    motivo              TEXT,
    condicion_id        INTEGER REFERENCES contrato_condicion(id),
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Factura ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS factura (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL UNIQUE,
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
    factura_rectificada_id  INTEGER REFERENCES factura(id),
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
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Destinatarios de factura ──────────────────────────────────
CREATE TABLE IF NOT EXISTS factura_destinatario (
    id                  INTEGER PRIMARY KEY,
    factura_id          INTEGER NOT NULL REFERENCES factura(id),
    arrendatario_id     INTEGER NOT NULL REFERENCES arrendatario(id),
    porcentaje          INTEGER NOT NULL,
    snapshot_datos      TEXT    NOT NULL,
    UNIQUE (factura_id, arrendatario_id)
);

-- ── Líneas de factura ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS factura_linea (
    id                   INTEGER PRIMARY KEY,
    factura_id           INTEGER NOT NULL REFERENCES factura(id),
    orden                INTEGER NOT NULL DEFAULT 1,
    concepto             TEXT    NOT NULL CHECK (concepto IN ('renta','gasto_repercutido','ajuste','descuento','otro')),
    descripcion          TEXT,
    periodo_desde        TEXT,
    periodo_hasta        TEXT,
    cantidad             INTEGER NOT NULL DEFAULT 1,
    precio_unitario      INTEGER NOT NULL DEFAULT 0,
    base                 INTEGER NOT NULL DEFAULT 0,
    tipo_iva             INTEGER NOT NULL DEFAULT 0,
    cuota_iva            INTEGER NOT NULL DEFAULT 0,
    calificacion_iva     TEXT    NOT NULL DEFAULT 'gravada' CHECK (calificacion_iva IN ('gravada','exenta','no_sujeta','otro')),
    tipo_retencion       INTEGER NOT NULL DEFAULT 0,
    cuota_retencion      INTEGER NOT NULL DEFAULT 0,
    condicion_id         INTEGER REFERENCES contrato_condicion(id),
    gasto_repercusion_id INTEGER,
    UNIQUE (factura_id, orden)
);

-- ── Cobros ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cobro (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    fecha               TEXT    NOT NULL,
    importe             INTEGER NOT NULL,
    medio               TEXT    NOT NULL DEFAULT 'transferencia'
                            CHECK (medio IN ('transferencia','recibo','efectivo','bizum','cheque','otro')),
    referencia          TEXT,
    arrendatario_id     INTEGER REFERENCES arrendatario(id),
    titular_id          INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id  INTEGER REFERENCES cuenta_bancaria(id),
    estado              TEXT    NOT NULL DEFAULT 'sin_asignar'
                            CHECK (estado IN ('sin_asignar','parcial','asignado','anulado')),
    motivo_anulacion    TEXT,
    documento_id        INTEGER,
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Asignaciones cobro ↔ factura ──────────────────────────────
CREATE TABLE IF NOT EXISTS cobro_asignacion (
    id          INTEGER PRIMARY KEY,
    cobro_id    INTEGER NOT NULL REFERENCES cobro(id),
    factura_id  INTEGER NOT NULL REFERENCES factura(id),
    importe     INTEGER NOT NULL,
    fecha       TEXT    NOT NULL,
    anulada     INTEGER NOT NULL DEFAULT 0 CHECK (anulada IN (0,1)),
    motivo      TEXT,
    creado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Gasto ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gasto (
    id                      INTEGER PRIMARY KEY,
    codigo                  TEXT    NOT NULL UNIQUE,
    tipo_documento          TEXT    NOT NULL DEFAULT 'factura'
                                CHECK (tipo_documento IN ('factura','factura_simplificada','recibo','tributo','otro')),
    proveedor_id            INTEGER REFERENCES proveedor(id),
    snapshot_proveedor      TEXT,
    numero_documento        TEXT,
    fecha_documento         TEXT,
    fecha_recepcion         TEXT,
    fecha_vencimiento       TEXT,
    periodo_desde           TEXT,
    periodo_hasta           TEXT,
    categoria_id            INTEGER REFERENCES categoria(id),
    descripcion             TEXT,
    titular_id              INTEGER NOT NULL REFERENCES titular(id),
    base                    INTEGER NOT NULL DEFAULT 0,
    cuota_iva               INTEGER NOT NULL DEFAULT 0,
    otros_impuestos         INTEGER NOT NULL DEFAULT 0,
    retencion               INTEGER NOT NULL DEFAULT 0,
    total                   INTEGER NOT NULL DEFAULT 0,
    iva_deducible           INTEGER NOT NULL DEFAULT 0,
    iva_no_deducible        INTEGER NOT NULL DEFAULT 0,
    revision_fiscal         TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (revision_fiscal IN ('pendiente','revisado','consultar_asesor')),
    repercutible            TEXT    NOT NULL DEFAULT 'no' CHECK (repercutible IN ('no','si','revisar')),
    estado                  TEXT    NOT NULL DEFAULT 'borrador'
                                CHECK (estado IN ('borrador','registrado','anulado')),
    prevision_ocurrencia_id INTEGER,
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Líneas de gasto (multi-IVA) ───────────────────────────────
CREATE TABLE IF NOT EXISTS gasto_linea (
    id        INTEGER PRIMARY KEY,
    gasto_id  INTEGER NOT NULL REFERENCES gasto(id) ON DELETE CASCADE,
    concepto  TEXT,
    base      INTEGER NOT NULL DEFAULT 0,
    tipo_iva  INTEGER NOT NULL DEFAULT 0,
    cuota_iva INTEGER NOT NULL DEFAULT 0,
    posicion  INTEGER NOT NULL DEFAULT 0
);

-- ── Imputación de gasto a inmuebles ──────────────────────────
CREATE TABLE IF NOT EXISTS gasto_imputacion (
    id          INTEGER PRIMARY KEY,
    gasto_id    INTEGER NOT NULL REFERENCES gasto(id),
    inmueble_id INTEGER NOT NULL REFERENCES inmueble(id),
    contrato_id INTEGER REFERENCES contrato(id),
    importe     INTEGER NOT NULL,
    criterio    TEXT    NOT NULL DEFAULT 'fijo'
                    CHECK (criterio IN ('fijo','porcentaje','igualitario','superficie')),
    UNIQUE (gasto_id, inmueble_id)
);

-- ── Repercusión del gasto ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS gasto_repercusion (
    id                      INTEGER PRIMARY KEY,
    gasto_id                INTEGER NOT NULL REFERENCES gasto(id),
    contrato_id             INTEGER NOT NULL REFERENCES contrato(id),
    concepto                TEXT    NOT NULL,
    importe_repercutido     INTEGER NOT NULL,
    importe_titular         INTEGER NOT NULL DEFAULT 0,
    fecha_prevista          TEXT,
    factura_linea_id        INTEGER REFERENCES factura_linea(id),
    estado                  TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (estado IN ('pendiente','facturado','descartado')),
    UNIQUE (gasto_id, factura_linea_id)
);

-- ── Pago ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pago (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    fecha               TEXT    NOT NULL,
    importe             INTEGER NOT NULL,
    medio               TEXT    NOT NULL DEFAULT 'transferencia'
                            CHECK (medio IN ('transferencia','recibo','efectivo','bizum','cheque','otro')),
    referencia          TEXT,
    proveedor_id        INTEGER REFERENCES proveedor(id),
    titular_id          INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id  INTEGER REFERENCES cuenta_bancaria(id),
    estado              TEXT    NOT NULL DEFAULT 'sin_asignar'
                            CHECK (estado IN ('sin_asignar','parcial','asignado','anulado')),
    motivo_anulacion    TEXT,
    documento_id        INTEGER,
    notas               TEXT,
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Asignaciones pago ↔ gasto ─────────────────────────────────
CREATE TABLE IF NOT EXISTS pago_asignacion (
    id          INTEGER PRIMARY KEY,
    pago_id     INTEGER NOT NULL REFERENCES pago(id),
    gasto_id    INTEGER NOT NULL REFERENCES gasto(id),
    importe     INTEGER NOT NULL,
    fecha       TEXT    NOT NULL,
    anulada     INTEGER NOT NULL DEFAULT 0 CHECK (anulada IN (0,1)),
    motivo      TEXT,
    creado_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Previsión de gasto recurrente ─────────────────────────────
CREATE TABLE IF NOT EXISTS prevision_gasto (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    descripcion         TEXT    NOT NULL,
    proveedor_id        INTEGER REFERENCES proveedor(id),
    inmueble_id         INTEGER REFERENCES inmueble(id),
    categoria_id        INTEGER REFERENCES categoria(id),
    importe_estimado    INTEGER NOT NULL DEFAULT 0,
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

-- ── Ocurrencias de previsión ──────────────────────────────────
CREATE TABLE IF NOT EXISTS prevision_ocurrencia (
    id                  INTEGER PRIMARY KEY,
    prevision_id        INTEGER NOT NULL REFERENCES prevision_gasto(id),
    fecha_prevista      TEXT    NOT NULL,
    estado              TEXT    NOT NULL DEFAULT 'pendiente'
                            CHECK (estado IN ('pendiente','pospuesta','confirmada','descartada')),
    fecha_nueva         TEXT,
    motivo              TEXT,
    gasto_id            INTEGER REFERENCES gasto(id),
    creado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (prevision_id, fecha_prevista)
);

-- ── Organismos de depósito de fianza ─────────────────────────
CREATE TABLE IF NOT EXISTS organismo_deposito (
    id                      INTEGER PRIMARY KEY,
    comunidad_autonoma      TEXT    NOT NULL UNIQUE,
    nombre                  TEXT    NOT NULL,
    plazo_deposito_dias     INTEGER NOT NULL DEFAULT 30,
    notas                   TEXT
);

INSERT OR IGNORE INTO organismo_deposito (comunidad_autonoma, nombre, plazo_deposito_dias) VALUES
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
CREATE TABLE IF NOT EXISTS fianza (
    id                      INTEGER PRIMARY KEY,
    contrato_id             INTEGER NOT NULL REFERENCES contrato(id),
    tipo                    TEXT    NOT NULL CHECK (tipo IN ('fianza_legal','garantia_adicional','aval_bancario','seguro_impago','otro')),
    importe_pactado         INTEGER NOT NULL,
    mensualidades           REAL,
    organismo_id            INTEGER REFERENCES organismo_deposito(id),
    estado                  TEXT    NOT NULL DEFAULT 'pendiente'
                                CHECK (estado IN ('pendiente','recibida','depositada','devuelta','cerrada')),
    notas                   TEXT,
    creado_en               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Movimientos de fianza ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS fianza_movimiento (
    id              INTEGER PRIMARY KEY,
    fianza_id       INTEGER NOT NULL REFERENCES fianza(id),
    tipo            TEXT    NOT NULL CHECK (tipo IN (
                        'recibida_inquilino','depositada_organismo',
                        'recuperada_organismo','devuelta_inquilino','retenida')),
    fecha           TEXT    NOT NULL,
    importe         INTEGER NOT NULL,
    motivo          TEXT,
    documento_id    INTEGER,
    creado_en       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Documento ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS documento (
    id                  INTEGER PRIMARY KEY,
    codigo              TEXT    NOT NULL UNIQUE,
    tipo                TEXT    NOT NULL,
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

-- ── Vínculo documento ↔ entidad ───────────────────────────────
CREATE TABLE IF NOT EXISTS documento_vinculo (
    id              INTEGER PRIMARY KEY,
    documento_id    INTEGER NOT NULL REFERENCES documento(id),
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN (
                        'inmueble','contrato','factura','cobro','gasto','pago',
                        'fianza','titular','arrendatario','proveedor','incidencia')),
    entidad_id      INTEGER NOT NULL,
    UNIQUE (documento_id, entidad_tipo, entidad_id)
);

-- ── Incidencia ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS incidencia (
    id               INTEGER PRIMARY KEY,
    codigo           TEXT    NOT NULL UNIQUE,
    inmueble_id      INTEGER NOT NULL REFERENCES inmueble(id),
    fecha_apertura   TEXT    NOT NULL,
    descripcion      TEXT    NOT NULL,
    prioridad        TEXT    NOT NULL DEFAULT 'normal' CHECK (prioridad IN ('baja','normal','alta','urgente')),
    estado           TEXT    NOT NULL DEFAULT 'abierta'
                         CHECK (estado IN ('abierta','en_curso','pendiente_tercero','resuelta','cerrada')),
    proveedor_id     INTEGER REFERENCES proveedor(id),
    fecha_resolucion TEXT,
    resolucion       TEXT,
    notas            TEXT,
    creado_en        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Vínculo incidencia ↔ gastos/documentos ────────────────────
CREATE TABLE IF NOT EXISTS incidencia_vinculo (
    id              INTEGER PRIMARY KEY,
    incidencia_id   INTEGER NOT NULL REFERENCES incidencia(id),
    entidad_tipo    TEXT    NOT NULL CHECK (entidad_tipo IN ('gasto','documento')),
    entidad_id      INTEGER NOT NULL,
    UNIQUE (incidencia_id, entidad_tipo, entidad_id)
);

-- ── Archivo reciente ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS archivo_reciente (
    ruta            TEXT    PRIMARY KEY,
    nombre          TEXT    NOT NULL,
    ultima_apertura TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    existe          INTEGER NOT NULL DEFAULT 1 CHECK (existe IN (0,1))
);

-- ── Índices ───────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS ix_historial_tabla_id        ON historial_cambios (tabla, registro_id);

CREATE INDEX IF NOT EXISTS ix_titularidad_inmueble       ON titularidad (inmueble_id);
CREATE INDEX IF NOT EXISTS ix_titularidad_titular        ON titularidad (titular_id);

CREATE INDEX IF NOT EXISTS ix_contrato_estado            ON contrato (estado);
CREATE INDEX IF NOT EXISTS ix_contrato_fecha_inicio      ON contrato (fecha_inicio);
CREATE INDEX IF NOT EXISTS ix_contrato_fecha_fin         ON contrato (fecha_fin_prevista);

CREATE INDEX IF NOT EXISTS ix_contrato_inmueble_contrato ON contrato_inmueble (contrato_id);
CREATE INDEX IF NOT EXISTS ix_contrato_inmueble_inmueble ON contrato_inmueble (inmueble_id);

CREATE INDEX IF NOT EXISTS ix_participante_contrato      ON contrato_participante (contrato_id);
CREATE INDEX IF NOT EXISTS ix_participante_arrendatario  ON contrato_participante (arrendatario_id);

CREATE INDEX IF NOT EXISTS ix_condicion_contrato         ON contrato_condicion (contrato_id);

CREATE INDEX IF NOT EXISTS ix_factura_titular            ON factura (titular_id);
CREATE INDEX IF NOT EXISTS ix_factura_contrato           ON factura (contrato_id);
CREATE INDEX IF NOT EXISTS ix_factura_estado             ON factura (estado);
CREATE INDEX IF NOT EXISTS ix_factura_vencimiento        ON factura (fecha_vencimiento);

CREATE INDEX IF NOT EXISTS ix_cobro_titular              ON cobro (titular_id);
CREATE INDEX IF NOT EXISTS ix_cobro_arrendatario         ON cobro (arrendatario_id);
CREATE INDEX IF NOT EXISTS ix_cobro_estado               ON cobro (estado);
CREATE INDEX IF NOT EXISTS ix_cobro_fecha                ON cobro (fecha);

CREATE INDEX IF NOT EXISTS ix_cobro_asig_cobro           ON cobro_asignacion (cobro_id);
CREATE INDEX IF NOT EXISTS ix_cobro_asig_factura         ON cobro_asignacion (factura_id);

CREATE INDEX IF NOT EXISTS ix_gasto_titular              ON gasto (titular_id);
CREATE INDEX IF NOT EXISTS ix_gasto_proveedor            ON gasto (proveedor_id);
CREATE INDEX IF NOT EXISTS ix_gasto_estado               ON gasto (estado);
CREATE INDEX IF NOT EXISTS ix_gasto_vencimiento          ON gasto (fecha_vencimiento);

CREATE INDEX IF NOT EXISTS ix_gasto_imp_gasto            ON gasto_imputacion (gasto_id);
CREATE INDEX IF NOT EXISTS ix_gasto_imp_inmueble         ON gasto_imputacion (inmueble_id);

CREATE INDEX IF NOT EXISTS ix_pago_titular               ON pago (titular_id);
CREATE INDEX IF NOT EXISTS ix_pago_proveedor             ON pago (proveedor_id);
CREATE INDEX IF NOT EXISTS ix_pago_estado                ON pago (estado);

CREATE INDEX IF NOT EXISTS ix_pago_asig_pago             ON pago_asignacion (pago_id);
CREATE INDEX IF NOT EXISTS ix_pago_asig_gasto            ON pago_asignacion (gasto_id);

CREATE INDEX IF NOT EXISTS ix_prevision_oc_prevision     ON prevision_ocurrencia (prevision_id);
CREATE INDEX IF NOT EXISTS ix_prevision_oc_fecha         ON prevision_ocurrencia (fecha_prevista);
CREATE INDEX IF NOT EXISTS ix_prevision_oc_estado        ON prevision_ocurrencia (estado);

CREATE INDEX IF NOT EXISTS ix_fianza_contrato            ON fianza (contrato_id);

CREATE INDEX IF NOT EXISTS ix_doc_vinculo_entidad        ON documento_vinculo (entidad_tipo, entidad_id);
CREATE INDEX IF NOT EXISTS ix_doc_vinculo_doc            ON documento_vinculo (documento_id);

CREATE INDEX IF NOT EXISTS ix_incidencia_inmueble        ON incidencia (inmueble_id);
CREATE INDEX IF NOT EXISTS ix_incidencia_estado          ON incidencia (estado);
