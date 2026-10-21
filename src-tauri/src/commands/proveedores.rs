use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Proveedor {
    pub id:               i64,
    pub codigo:           String,
    pub tipo:             String,
    pub nombre:           String,
    pub nif:              Option<String>,
    pub nombre_comercial: Option<String>,
    pub telefono:         Option<String>,
    pub email:            Option<String>,
    pub direccion:        Option<String>,
    pub cp:               Option<String>,
    pub municipio:        Option<String>,
    pub provincia:        Option<String>,
    pub domicilio_fiscal: Option<String>,
    pub pais_residencia:  String,
    pub plazo_pago_dias:  i64,
    pub forma_pago:       String,
    pub iban:             Option<String>,
    pub estado:           String,
    pub notas:            Option<String>,
    pub creado_en:        String,
    pub modificado_en:    String,
    pub archivado_en:     Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ProveedorInput {
    pub tipo:             Option<String>,
    pub nombre:           String,
    pub nif:              Option<String>,
    pub nombre_comercial: Option<String>,
    pub telefono:         Option<String>,
    pub email:            Option<String>,
    pub direccion:        Option<String>,
    pub cp:               Option<String>,
    pub municipio:        Option<String>,
    pub provincia:        Option<String>,
    pub domicilio_fiscal: Option<String>,
    pub pais_residencia:  Option<String>,
    pub plazo_pago_dias:  Option<i64>,
    pub forma_pago:       Option<String>,
    pub iban:             Option<String>,
    pub notas:            Option<String>,
}

const SELECT_COLS: &str =
    "id, codigo, tipo, nombre, nif, nombre_comercial, telefono, email, direccion,
     cp, municipio, provincia, domicilio_fiscal, pais_residencia, plazo_pago_dias,
     forma_pago, iban, estado, notas, creado_en, modificado_en, archivado_en";

fn map_proveedor(row: &rusqlite::Row) -> rusqlite::Result<Proveedor> {
    Ok(Proveedor {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        tipo:             row.get(2)?,
        nombre:           row.get(3)?,
        nif:              row.get(4)?,
        nombre_comercial: row.get(5)?,
        telefono:         row.get(6)?,
        email:            row.get(7)?,
        direccion:        row.get(8)?,
        cp:               row.get(9)?,
        municipio:        row.get(10)?,
        provincia:        row.get(11)?,
        domicilio_fiscal: row.get(12)?,
        pais_residencia:  row.get(13)?,
        plazo_pago_dias:  row.get(14)?,
        forma_pago:       row.get(15)?,
        iban:             row.get(16)?,
        estado:           row.get(17)?,
        notas:            row.get(18)?,
        creado_en:        row.get(19)?,
        modificado_en:    row.get(20)?,
        archivado_en:     row.get(21)?,
    })
}

fn fetch_proveedor(conn: &rusqlite::Connection, id: i64) -> rusqlite::Result<Proveedor> {
    conn.query_row(
        &format!("SELECT {} FROM proveedor WHERE id = ?1", SELECT_COLS),
        params![id],
        map_proveedor,
    )
}

#[tauri::command]
pub fn listar_proveedores(state: State<DbState>) -> Result<Vec<Proveedor>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM proveedor WHERE archivado_en IS NULL ORDER BY nombre", SELECT_COLS
    ))?;
    let rows = stmt.query_map([], map_proveedor)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_proveedor(id: i64, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(fetch_proveedor(&conn, id)?)
}

#[tauri::command]
pub fn crear_proveedor(data: ProveedorInput, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "PRV", "proveedor")?;
    conn.execute(
        "INSERT INTO proveedor (codigo, tipo, nombre, nif, nombre_comercial, telefono, email,
             direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia,
             plazo_pago_dias, forma_pago, iban, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
        params![
            codigo,
            data.tipo.unwrap_or_else(|| "empresa".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.telefono, data.email, data.direccion,
            data.cp, data.municipio, data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.notas,
        ],
    )?;
    Ok(fetch_proveedor(&conn, conn.last_insert_rowid())?)
}

#[tauri::command]
pub fn actualizar_proveedor(id: i64, data: ProveedorInput, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE proveedor SET tipo=?1, nombre=?2, nif=?3, nombre_comercial=?4,
             telefono=?5, email=?6, direccion=?7, cp=?8, municipio=?9, provincia=?10,
             domicilio_fiscal=?11, pais_residencia=?12, plazo_pago_dias=?13,
             forma_pago=?14, iban=?15, notas=?16,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?17",
        params![
            data.tipo.unwrap_or_else(|| "empresa".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.telefono, data.email, data.direccion,
            data.cp, data.municipio, data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.notas, id,
        ],
    )?;
    Ok(fetch_proveedor(&conn, id)?)
}

#[tauri::command]
pub fn archivar_proveedor(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE proveedor SET estado='archivado',
             archivado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1",
        params![id],
    )?;
    Ok(())
}
