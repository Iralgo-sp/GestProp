use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Arrendatario {
    pub id:                i64,
    pub codigo:            String,
    pub tipo_persona:      String,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub es_empresario:     bool,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   String,
    pub idioma:            String,
    pub email_facturacion: Option<String>,
    pub estado:            String,
    pub notas:             Option<String>,
    pub creado_en:         String,
    pub modificado_en:     String,
    pub archivado_en:      Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ArrendatarioInput {
    pub tipo_persona:      Option<String>,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub es_empresario:     Option<bool>,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   Option<String>,
    pub idioma:            Option<String>,
    pub email_facturacion: Option<String>,
    pub notas:             Option<String>,
}

const SELECT_COLS: &str =
    "id, codigo, tipo_persona, nombre, nif, nombre_comercial, es_empresario,
     telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia, idioma,
     email_facturacion, estado, notas, creado_en, modificado_en, archivado_en";

fn map_arrendatario(row: &rusqlite::Row) -> rusqlite::Result<Arrendatario> {
    Ok(Arrendatario {
        id:                row.get(0)?,
        codigo:            row.get(1)?,
        tipo_persona:      row.get(2)?,
        nombre:            row.get(3)?,
        nif:               row.get(4)?,
        nombre_comercial:  row.get(5)?,
        es_empresario:     row.get(6)?,
        telefono:          row.get(7)?,
        email:             row.get(8)?,
        direccion:         row.get(9)?,
        cp:                row.get(10)?,
        municipio:         row.get(11)?,
        provincia:         row.get(12)?,
        domicilio_fiscal:  row.get(13)?,
        pais_residencia:   row.get(14)?,
        idioma:            row.get(15)?,
        email_facturacion: row.get(16)?,
        estado:            row.get(17)?,
        notas:             row.get(18)?,
        creado_en:         row.get(19)?,
        modificado_en:     row.get(20)?,
        archivado_en:      row.get(21)?,
    })
}

fn fetch_arrendatario(conn: &rusqlite::Connection, id: i64) -> rusqlite::Result<Arrendatario> {
    conn.query_row(
        &format!("SELECT {} FROM arrendatario WHERE id = ?1", SELECT_COLS),
        params![id],
        map_arrendatario,
    )
}

#[tauri::command]
pub fn listar_arrendatarios(state: State<DbState>) -> Result<Vec<Arrendatario>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM arrendatario WHERE archivado_en IS NULL ORDER BY nombre", SELECT_COLS
    ))?;
    let rows = stmt.query_map([], map_arrendatario)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_arrendatario(id: i64, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn crear_arrendatario(data: ArrendatarioInput, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "ARR", "arrendatario")?;

    conn.execute(
        "INSERT INTO arrendatario (codigo, tipo_persona, nombre, nif, nombre_comercial,
             es_empresario, telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal,
             pais_residencia, idioma, email_facturacion, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
        params![
            codigo,
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.es_empresario.unwrap_or(false),
            data.telefono, data.email, data.direccion, data.cp, data.municipio, data.provincia, data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.idioma.unwrap_or_else(|| "es".into()),
            data.email_facturacion, data.notas,
        ],
    )?;

    let id = conn.last_insert_rowid();
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn actualizar_arrendatario(id: i64, data: ArrendatarioInput, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE arrendatario SET tipo_persona=?1, nombre=?2, nif=?3, nombre_comercial=?4,
             es_empresario=?5, telefono=?6, email=?7, direccion=?8, cp=?9, municipio=?10, provincia=?11,
             domicilio_fiscal=?12, pais_residencia=?13, idioma=?14, email_facturacion=?15, notas=?16,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?17",
        params![
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.es_empresario.unwrap_or(false),
            data.telefono, data.email, data.direccion, data.cp, data.municipio, data.provincia, data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.idioma.unwrap_or_else(|| "es".into()),
            data.email_facturacion, data.notas, id,
        ],
    )?;
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn archivar_arrendatario(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE arrendatario SET estado = 'archivado',
             archivado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_arrendatario(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match conn.execute("DELETE FROM arrendatario WHERE id = ?1", params![id]) {
        Ok(_) => Ok(()),
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el arrendatario tiene contratos o cobros vinculados. Archívalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}
