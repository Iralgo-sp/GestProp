use rusqlite::{Connection, Result, params};
use std::path::Path;
use std::sync::Mutex;

pub struct DbState(pub Mutex<Connection>);

const MIGRATIONS: &[(&str, &str)] = &[
    ("V01__nucleo",                   include_str!("../../migrations/V01__nucleo.sql")),
    ("V02__contratos",                include_str!("../../migrations/V02__contratos.sql")),
    ("V03__facturacion",              include_str!("../../migrations/V03__facturacion.sql")),
    ("V04__gastos_pagos",             include_str!("../../migrations/V04__gastos_pagos.sql")),
    ("V05__fianzas_docs_incidencias", include_str!("../../migrations/V05__fianzas_docs_incidencias.sql")),
    ("V06__indices",                  include_str!("../../migrations/V06__indices.sql")),
    ("V07__titular_direccion_estructurada", include_str!("../../migrations/V07__titular_direccion_estructurada.sql")),
    ("V08__arrendatario_direccion_estructurada", include_str!("../../migrations/V08__arrendatario_direccion_estructurada.sql")),
    ("V09__series_configurables", include_str!("../../migrations/V09__series_configurables.sql")),
    ("V10__cuentas_bancarias", include_str!("../../migrations/V10__cuentas_bancarias.sql")),
    ("V11__contrato_tipo_documento_fiscal", include_str!("../../migrations/V11__contrato_tipo_documento_fiscal.sql")),
    ("V12__titular_carpeta_documentos", include_str!("../../migrations/V12__titular_carpeta_documentos.sql")),
    ("V13__superficie_util_y_adquisicion_extra", include_str!("../../migrations/V13__superficie_util_y_adquisicion_extra.sql")),
    ("V14__contrato_inmueble_importe", include_str!("../../migrations/V14__contrato_inmueble_importe.sql")),
    ("V15__inmueble_historico_rentabilidad", include_str!("../../migrations/V15__inmueble_historico_rentabilidad.sql")),
    ("V16__renta_milcentimos",              include_str!("../../migrations/V16__renta_milcentimos.sql")),
    ("V17__proveedor_direccion_estructurada", include_str!("../../migrations/V17__proveedor_direccion_estructurada.sql")),
    ("V18__gasto_lineas",                    include_str!("../../migrations/V18__gasto_lineas.sql")),
    ("V19__contabilidad",                    include_str!("../../migrations/V19__contabilidad.sql")),
    ("V20__contabilidad_rol_fiscal",         include_str!("../../migrations/V20__contabilidad_rol_fiscal.sql")),
    ("V21__proveedor_cuenta_gasto",          include_str!("../../migrations/V21__proveedor_cuenta_gasto.sql")),
    ("V22__cuentas_cliente_acreedor",        include_str!("../../migrations/V22__cuentas_cliente_acreedor.sql")),
    ("V23__forma_pago_cuentas",              include_str!("../../migrations/V23__forma_pago_cuentas.sql")),
    ("V24__iva_defecto",                     include_str!("../../migrations/V24__iva_defecto.sql")),
    ("V25__retencion_defecto_arrendatario",  include_str!("../../migrations/V25__retencion_defecto_arrendatario.sql")),
    ("V26__cuenta_bancaria_cuenta_contable", include_str!("../../migrations/V26__cuenta_bancaria_cuenta_contable.sql")),
    ("V27__categorias_gasto",               include_str!("../../migrations/V27__categorias_gasto.sql")),
    ("V28__contrato_cuenta_ingresos",       include_str!("../../migrations/V28__contrato_cuenta_ingresos.sql")),
    ("V29__contrato_titular_id",            include_str!("../../migrations/V29__contrato_titular_id.sql")),
    ("V30__fix_contratos_sin_titular",      include_str!("../../migrations/V30__fix_contratos_sin_titular.sql")),
    ("V31__gasto_imputacion_contrato",      include_str!("../../migrations/V31__gasto_imputacion_contrato.sql")),
    ("V32__backfill_concepto_apunte",       include_str!("../../migrations/V32__backfill_concepto_apunte.sql")),
    ("V33__proveedor_tipo_contable",        include_str!("../../migrations/V33__proveedor_tipo_contable.sql")),
];

pub fn abrir(ruta: &Path) -> Result<Connection> {
    let conn = Connection::open(ruta)?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS _migraciones (
            nombre      TEXT PRIMARY KEY,
            aplicada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        );",
    )?;
    for (nombre, sql) in MIGRATIONS {
        let aplicada: bool = conn.query_row(
            "SELECT COUNT(*) > 0 FROM _migraciones WHERE nombre = ?1",
            params![nombre],
            |row| row.get(0),
        )?;
        if !aplicada {
            conn.execute_batch(sql)?;
            conn.execute("INSERT INTO _migraciones (nombre) VALUES (?1)", params![nombre])?;
        }
    }
    Ok(conn)
}

pub fn siguiente_codigo(conn: &Connection, prefijo: &str, tabla: &str) -> Result<String> {
    let n: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM {}", tabla),
        [],
        |row| row.get::<_, i64>(0),
    )? + 1;
    Ok(format!("{}-{:04}", prefijo, n))
}

/// True si el error de rusqlite corresponde a una violación de clave foránea
/// (p. ej. al intentar borrar una fila todavía referenciada por otra tabla).
pub fn es_violacion_fk(e: &rusqlite::Error) -> bool {
    // 787 = SQLITE_CONSTRAINT_FOREIGNKEY (extended error code); más fiable que
    // comparar el mensaje de texto.
    matches!(e, rusqlite::Error::SqliteFailure(err, _) if err.extended_code == 787)
        || matches!(e, rusqlite::Error::SqliteFailure(_, Some(msg))
            if msg.to_ascii_lowercase().contains("foreign key"))
}

/// True si el error de rusqlite corresponde a una violación de restricción
/// UNIQUE (p. ej. al intentar dar de alta un código que ya existe).
pub fn es_violacion_unique(e: &rusqlite::Error) -> bool {
    matches!(
        e,
        rusqlite::Error::SqliteFailure(_, Some(msg)) if msg.contains("UNIQUE constraint failed")
    )
}
