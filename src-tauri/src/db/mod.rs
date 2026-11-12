use rusqlite::{Connection, Result, params};
use std::path::Path;
use std::sync::Mutex;

pub struct DbState(pub Mutex<Connection>);

const MIGRATIONS: &[(&str, &str)] = &[
    ("V01__schema", include_str!("../../migrations/V01__schema.sql")),
    ("V02__gasto_anulacion", include_str!("../../migrations/V02__gasto_anulacion.sql")),
    ("V03__email", include_str!("../../migrations/V03__email.sql")),
    ("V04__recibe_factura", include_str!("../../migrations/V04__recibe_factura.sql")),
    ("V05__email_titular", include_str!("../../migrations/V05__email_titular.sql")),
    ("V06__factura_codigo_titular", include_str!("../../migrations/V06__factura_codigo_titular.sql")),
    ("V07__numero_completo_por_titular", include_str!("../../migrations/V07__numero_completo_por_titular.sql")),
    ("V08__cuerpo_email", include_str!("../../migrations/V08__cuerpo_email.sql")),
    ("V09__local_comercial", include_str!("../../migrations/V09__local_comercial.sql")),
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
    // MAX sobre el número extraído del código evita colisiones cuando se borra
    // una fila del medio (COUNT daría un código ya existente).
    let sql = format!(
        "SELECT COALESCE(MAX(CAST(SUBSTR(codigo, {}) AS INTEGER)), 0) FROM {}",
        prefijo.len() + 2,  // skip "PREFIX-"
        tabla
    );
    let max: i64 = conn.query_row(&sql, [], |row| row.get(0))?;
    Ok(format!("{}-{:04}", prefijo, max + 1))
}

/// Como `siguiente_codigo` pero filtrando por `titular_id`, para que cada
/// titular tenga su propia secuencia independiente (FAC-0001, FAC-0002 …).
pub fn siguiente_codigo_titular(conn: &Connection, prefijo: &str, tabla: &str, titular_id: i64) -> Result<String> {
    let sql = format!(
        "SELECT COALESCE(MAX(CAST(SUBSTR(codigo, {}) AS INTEGER)), 0) FROM {} WHERE titular_id = ?1",
        prefijo.len() + 2,
        tabla
    );
    let max: i64 = conn.query_row(&sql, params![titular_id], |row| row.get(0))?;
    Ok(format!("{}-{:04}", prefijo, max + 1))
}

/// True si el error corresponde a una violación de restricción UNIQUE.
pub fn es_violacion_unique(e: &rusqlite::Error) -> bool {
    // 2067 = SQLITE_CONSTRAINT_UNIQUE (extended error code)
    matches!(e, rusqlite::Error::SqliteFailure(err, _) if err.extended_code == 2067)
        || matches!(e, rusqlite::Error::SqliteFailure(_, Some(msg))
            if msg.to_ascii_lowercase().contains("unique"))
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
