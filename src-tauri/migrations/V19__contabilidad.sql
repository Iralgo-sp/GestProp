-- ============================================================
-- V19 · Módulo de Contabilidad (Fase 1) — activable por titular
-- ============================================================
-- Partida doble según PGC-PYMES (RD 1515/2007). El plan de cuentas se
-- copia por titular desde una plantilla semilla (cuenta_contable_plantilla)
-- al activar el módulo, para que cada titular pueda editarlo sin afectar
-- a los demás — mismo criterio que la app ya aplica a snapshot_emisor /
-- snapshot_proveedor (copiar en vez de referenciar algo mutable compartido).

ALTER TABLE titular ADD COLUMN contabilidad_activa INTEGER NOT NULL DEFAULT 0
    CHECK (contabilidad_activa IN (0,1));

-- ── Plantilla PGC-PYMES (solo lectura, semilla) ──────────────
CREATE TABLE cuenta_contable_plantilla (
    id         INTEGER PRIMARY KEY,
    codigo     TEXT    NOT NULL UNIQUE,
    nombre     TEXT    NOT NULL,
    naturaleza TEXT    NOT NULL CHECK (naturaleza IN ('deudora','acreedora')),
    grupo      INTEGER NOT NULL,   -- primer dígito del código PGC
    orden      INTEGER NOT NULL DEFAULT 0
);

-- ── Plan de cuentas propio de cada titular ───────────────────
CREATE TABLE cuenta_contable (
    id           INTEGER PRIMARY KEY,
    titular_id   INTEGER NOT NULL REFERENCES titular(id),
    codigo       TEXT    NOT NULL,
    nombre       TEXT    NOT NULL,
    naturaleza   TEXT    NOT NULL CHECK (naturaleza IN ('deudora','acreedora')),
    grupo        INTEGER NOT NULL,
    plantilla_id INTEGER REFERENCES cuenta_contable_plantilla(id),
    activa       INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    UNIQUE (titular_id, codigo)
);

-- ── Numeración correlativa de asientos, por titular y ejercicio ──
-- Mismo patrón que serie_factura (V01__nucleo.sql): ultimo_numero se
-- incrementa atómicamente al confirmar un asiento.
CREATE TABLE serie_asiento (
    id            INTEGER PRIMARY KEY,
    titular_id    INTEGER NOT NULL REFERENCES titular(id),
    ejercicio     INTEGER NOT NULL,
    ultimo_numero INTEGER NOT NULL DEFAULT 0,
    UNIQUE (titular_id, ejercicio)
);

-- ── Cabecera del asiento contable ─────────────────────────────
CREATE TABLE asiento_contable (
    id                    INTEGER PRIMARY KEY,
    titular_id            INTEGER NOT NULL REFERENCES titular(id),
    ejercicio             INTEGER NOT NULL,
    numero                INTEGER,              -- NULL mientras es 'borrador'
    fecha                 TEXT    NOT NULL,
    concepto              TEXT    NOT NULL,
    origen                TEXT    NOT NULL DEFAULT 'manual'
                              CHECK (origen IN ('manual','factura','gasto','cobro','pago','reversa')),
    -- Polimórfico, sin FK real (puede apuntar a factura/gasto/cobro/pago/
    -- cobro_asignacion/pago_asignacion, y debe sobrevivir si esa fila se
    -- borra físicamente — ver eliminar_asientos_de_documento).
    documento_origen_tipo TEXT,
    documento_origen_id   INTEGER,
    estado                TEXT    NOT NULL DEFAULT 'borrador'
                              CHECK (estado IN ('borrador','confirmado','anulado')),
    motivo_anulacion      TEXT,
    asiento_reversa_de_id INTEGER REFERENCES asiento_contable(id),
    creado_en             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    modificado_en         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (titular_id, ejercicio, numero)
);

-- ── Apuntes (líneas) del asiento ───────────────────────────────
-- Importes en céntimos enteros. Exactamente uno de debe/haber es > 0.
CREATE TABLE apunte_contable (
    id             INTEGER PRIMARY KEY,
    asiento_id     INTEGER NOT NULL REFERENCES asiento_contable(id),
    cuenta_id      INTEGER NOT NULL REFERENCES cuenta_contable(id),
    debe           INTEGER NOT NULL DEFAULT 0,
    haber          INTEGER NOT NULL DEFAULT 0,
    concepto_linea TEXT,
    orden          INTEGER NOT NULL DEFAULT 0,
    CHECK ((debe > 0 AND haber = 0) OR (haber > 0 AND debe = 0))
);

CREATE INDEX idx_apunte_asiento        ON apunte_contable(asiento_id);
CREATE INDEX idx_apunte_cuenta         ON apunte_contable(cuenta_id);
CREATE INDEX idx_asiento_titular_fecha ON asiento_contable(titular_id, fecha);
CREATE INDEX idx_asiento_origen        ON asiento_contable(documento_origen_tipo, documento_origen_id);

-- Cuenta de gasto elegida por el usuario al registrar un gasto (opcional;
-- si se omite, el generador automático usa la cuenta 629 "Otros servicios").
-- No se deriva de `categoria_id` porque esa tabla no tiene alta en el
-- código actual (no hay ninguna fila ni comando para crear categorías).
ALTER TABLE gasto ADD COLUMN cuenta_contable_id INTEGER REFERENCES cuenta_contable(id);

-- ── Semilla de la plantilla PGC-PYMES (subconjunto para alquiler) ──
INSERT INTO cuenta_contable_plantilla (codigo, nombre, naturaleza, grupo, orden) VALUES
  ('100',  'Capital social',                                    'acreedora', 1, 10),
  ('129',  'Resultado del ejercicio',                           'acreedora', 1, 20),
  ('170',  'Deudas a largo plazo con entidades de crédito',     'acreedora', 1, 30),
  ('213',  'Construcciones',                                    'deudora',   2, 10),
  ('216',  'Mobiliario',                                        'deudora',   2, 20),
  ('281',  'Amortización acumulada del inmovilizado material',  'acreedora', 2, 30),
  ('400',  'Proveedores',                                       'acreedora', 4, 10),
  ('410',  'Acreedores por prestación de servicios',            'acreedora', 4, 20),
  ('430',  'Clientes',                                          'deudora',   4, 30),
  ('472',  'H.P. IVA soportado',                                'deudora',   4, 40),
  ('473',  'H.P. retenciones y pagos a cuenta',                 'deudora',   4, 50),
  ('4750', 'H.P. acreedora por IVA',                             'acreedora', 4, 60),
  ('4751', 'H.P. acreedora por retenciones practicadas',         'acreedora', 4, 70),
  ('477',  'H.P. IVA repercutido',                               'acreedora', 4, 80),
  ('521',  'Deudas a corto plazo con entidades de crédito',      'acreedora', 5, 10),
  ('555',  'Partidas pendientes de aplicación',                  'deudora',   5, 20),
  ('570',  'Caja, euros',                                        'deudora',   5, 30),
  ('572',  'Bancos, c/c vista',                                  'deudora',   5, 40),
  ('600',  'Compras',                                            'deudora',   6, 10),
  ('621',  'Arrendamientos y cánones',                           'deudora',   6, 20),
  ('622',  'Reparaciones y conservación',                        'deudora',   6, 30),
  ('623',  'Servicios de profesionales independientes',          'deudora',   6, 40),
  ('625',  'Primas de seguros',                                  'deudora',   6, 50),
  ('626',  'Servicios bancarios y similares',                    'deudora',   6, 60),
  ('628',  'Suministros',                                        'deudora',   6, 70),
  ('629',  'Otros servicios',                                    'deudora',   6, 80),
  ('631',  'Otros tributos',                                     'deudora',   6, 90),
  ('681',  'Amortización del inmovilizado material',             'deudora',   6, 100),
  ('700',  'Ventas de mercaderías',                               'acreedora', 7, 10),
  ('705',  'Prestación de servicios',                             'acreedora', 7, 20),
  ('752',  'Ingresos por arrendamientos',                         'acreedora', 7, 30);
