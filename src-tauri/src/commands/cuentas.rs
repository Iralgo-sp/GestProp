/// Cuentas bancarias de cobro: un titular puede tener varias (p. ej. para
/// que distintos inquilinos paguen en cuentas distintas); cada contrato
/// puede fijar la suya, y si no, se usa la predeterminada del titular.
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct CuentaBancaria {
    pub id:                i64,
    pub titular_id:         i64,
    pub alias:              String,
    pub iban:                String,
    pub es_predeterminada:  bool,
    pub notas:              Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CuentaBancariaInput {
    pub titular_id:         i64,
    pub alias:              String,
    pub iban:                String,
    pub es_predeterminada:  bool,
    pub notas:              Option<String>,
}

#[tauri::command]
pub fn listar_cuentas_bancarias(titular_id: i64, state: State<DbState>) -> Result<Vec<CuentaBancaria>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, titular_id, alias, iban, es_predeterminada, notas
         FROM cuenta_bancaria WHERE titular_id = ?1
         ORDER BY es_predeterminada DESC, alias",
    )?;
    let rows = stmt.query_map(params![titular_id], |row| Ok(CuentaBancaria {
        id: row.get(0)?, titular_id: row.get(1)?, alias: row.get(2)?,
        iban: row.get(3)?, es_predeterminada: row.get(4)?, notas: row.get(5)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn crear_cuenta_bancaria(data: CuentaBancariaInput, state: State<DbState>) -> Result<CuentaBancaria, AppError> {
    let conn = state.0.lock().unwrap();
    if data.es_predeterminada {
        conn.execute("UPDATE cuenta_bancaria SET es_predeterminada = 0 WHERE titular_id = ?1", params![data.titular_id])?;
    }
    conn.execute(
        "INSERT INTO cuenta_bancaria (titular_id, alias, iban, es_predeterminada, notas) VALUES (?1,?2,?3,?4,?5)",
        params![data.titular_id, data.alias, data.iban, data.es_predeterminada, data.notas],
    )?;
    let id = conn.last_insert_rowid();
    Ok(CuentaBancaria {
        id, titular_id: data.titular_id, alias: data.alias, iban: data.iban,
        es_predeterminada: data.es_predeterminada, notas: data.notas,
    })
}

#[tauri::command]
pub fn actualizar_cuenta_bancaria(id: i64, data: CuentaBancariaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    if data.es_predeterminada {
        conn.execute("UPDATE cuenta_bancaria SET es_predeterminada = 0 WHERE titular_id = ?1 AND id != ?2", params![data.titular_id, id])?;
    }
    conn.execute(
        "UPDATE cuenta_bancaria SET alias = ?2, iban = ?3, es_predeterminada = ?4, notas = ?5 WHERE id = ?1",
        params![id, data.alias, data.iban, data.es_predeterminada, data.notas],
    )?;
    Ok(())
}


#[tauri::command]
pub fn eliminar_cuenta_bancaria(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match conn.execute("DELETE FROM cuenta_bancaria WHERE id = ?1", params![id]) {
        Ok(_) => Ok(()),
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: hay contratos, arrendatarios o proveedores que usan esta cuenta. Asígnales otra primero.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}
