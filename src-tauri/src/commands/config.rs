use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize)]
pub struct Configuracion {
    pub clave:  String,
    pub valor:  String,
    pub notas:  Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Categoria {
    pub id:     i64,
    pub tipo:   String,
    pub codigo: String,
    pub nombre: String,
    pub activa: bool,
    pub orden:  i64,
}

#[tauri::command]
pub fn listar_configuracion(state: State<DbState>) -> Result<Vec<Configuracion>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT clave, valor, notas FROM configuracion ORDER BY clave"
    )?;
    let rows = stmt.query_map([], |row| Ok(Configuracion {
        clave: row.get(0)?,
        valor: row.get(1)?,
        notas: row.get(2)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_config(clave: String, state: State<DbState>) -> Result<Option<String>, AppError> {
    let conn = state.0.lock().unwrap();
    let result = conn.query_row(
        "SELECT valor FROM configuracion WHERE clave = ?1",
        params![clave],
        |row| row.get::<_, String>(0),
    );
    match result {
        Ok(v) => Ok(Some(v)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

#[tauri::command]
pub fn guardar_config(clave: String, valor: String, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "INSERT INTO configuracion (clave, valor) VALUES (?1, ?2)
         ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        params![clave, valor],
    )?;
    Ok(())
}

#[tauri::command]
pub fn listar_categorias(state: State<DbState>) -> Result<Vec<Categoria>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, tipo, codigo, nombre, activa, orden FROM categoria ORDER BY tipo, orden, nombre"
    )?;
    let rows = stmt.query_map([], |row| Ok(Categoria {
        id:     row.get(0)?,
        tipo:   row.get(1)?,
        codigo: row.get(2)?,
        nombre: row.get(3)?,
        activa: row.get(4)?,
        orden:  row.get(5)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}
