use rusqlite::{Connection, Result, params};
use std::path::Path;
use std::sync::Mutex;

pub struct DbState(pub Mutex<Connection>);

const MIGRATIONS: &[(&str, &str)] = &[
    ("V01__schema", include_str!("../../migrations/V01__schema.sql")),
    ("V02__gasto_anulacion", include_str!("../../migrations/V02__gasto_anulacion.sql")),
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
