/// Incidencias de un inmueble (Especificación funcional §15.2).
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct IncidenciaItem {
    pub id:               i64,
    pub codigo:           String,
    pub inmueble_id:      i64,
    pub fecha_apertura:   String,
    pub descripcion:      String,
    pub prioridad:        String,
    pub estado:           String,
    pub proveedor_nombre: Option<String>,
    pub fecha_resolucion: Option<String>,
    pub resolucion:       Option<String>,
    pub notas:            Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct IncidenciaInput {
    pub inmueble_id:    i64,
    pub fecha_apertura: String,
    pub descripcion:    String,
    pub prioridad:      String,
    pub proveedor_id:   Option<i64>,
    pub notas:          Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct IncidenciaUpdate {
    pub descripcion:      Option<String>,
    pub prioridad:        Option<String>,
    pub estado:           Option<String>,
    pub proveedor_id:     Option<i64>,
    pub fecha_resolucion: Option<String>,
    pub resolucion:       Option<String>,
    pub notas:            Option<String>,
}

#[tauri::command]
pub fn listar_incidencias(inmueble_id: Option<i64>, state: State<DbState>) -> Result<Vec<IncidenciaItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(iid) = inmueble_id { format!("WHERE i.inmueble_id = {}", iid) } else { String::new() };
    let sql = format!("
        SELECT i.id, i.codigo, i.inmueble_id, i.fecha_apertura, i.descripcion, i.prioridad, i.estado,
               p.nombre, i.fecha_resolucion, i.resolucion, i.notas
        FROM incidencia i
        LEFT JOIN proveedor p ON p.id = i.proveedor_id
        {}
        ORDER BY (i.estado IN ('resuelta','cerrada')) ASC, i.fecha_apertura DESC
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(IncidenciaItem {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        inmueble_id:      row.get(2)?,
        fecha_apertura:   row.get(3)?,
        descripcion:      row.get(4)?,
        prioridad:        row.get(5)?,
        estado:           row.get(6)?,
        proveedor_nombre: row.get(7)?,
        fecha_resolucion: row.get(8)?,
        resolucion:       row.get(9)?,
        notas:            row.get(10)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn crear_incidencia(data: IncidenciaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "INC", "incidencia")?;
    conn.execute(
        "INSERT INTO incidencia (codigo, inmueble_id, fecha_apertura, descripcion, prioridad, proveedor_id, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,'abierta',?7)",
        params![codigo, data.inmueble_id, data.fecha_apertura, data.descripcion, data.prioridad, data.proveedor_id, data.notas],
    )?;
    Ok(())
}

#[tauri::command]
pub fn actualizar_incidencia(id: i64, data: IncidenciaUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE incidencia SET
             descripcion      = COALESCE(?2, descripcion),
             prioridad        = COALESCE(?3, prioridad),
             estado           = COALESCE(?4, estado),
             proveedor_id     = COALESCE(?5, proveedor_id),
             fecha_resolucion = COALESCE(?6, fecha_resolucion),
             resolucion       = COALESCE(?7, resolucion),
             notas            = COALESCE(?8, notas),
             modificado_en    = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, data.descripcion, data.prioridad, data.estado, data.proveedor_id, data.fecha_resolucion, data.resolucion, data.notas],
    )?;
    Ok(())
}
