/// Previsión de gastos recurrentes: la previsión nunca es un gasto real;
/// solo al confirmar una ocurrencia se crea el gasto (ver Especificación
/// funcional §12 y Modelo de datos · prevision_gasto / prevision_ocurrencia).
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct PrevisionListItem {
    pub id:                 i64,
    pub codigo:             String,
    pub descripcion:        String,
    pub importe_estimado:   i64,
    pub periodicidad:       String,
    pub fijo_o_variable:    String,
    pub fecha_inicio:       String,
    pub fecha_fin:          Option<String>,
    pub estado:             String,
    pub proveedor_id:       Option<i64>,
    pub proveedor_nombre:   Option<String>,
    pub inmueble_id:        Option<i64>,
    pub inmueble_codigo:    Option<String>,
    pub categoria_id:       Option<i64>,
    pub categoria_nombre:   Option<String>,
    pub proxima_ocurrencia: Option<String>,
    pub notas:              Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PrevisionInput {
    pub descripcion:      String,
    pub proveedor_id:     Option<i64>,
    pub inmueble_id:      Option<i64>,
    pub categoria_id:     Option<i64>,
    pub importe_estimado: i64,     // céntimos
    pub fijo_o_variable:  String,
    pub periodicidad:     String,
    pub fecha_inicio:     String,
    pub fecha_fin:        Option<String>,
    pub notas:            Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PrevisionUpdate {
    pub descripcion:      Option<String>,
    pub importe_estimado: Option<i64>,
    pub periodicidad:     Option<String>,
    pub fecha_fin:        Option<String>,
    pub estado:           Option<String>,
    pub notas:            Option<String>,
}

#[derive(Debug, Serialize)]
pub struct OcurrenciaPendiente {
    pub id:               i64,
    pub prevision_id:     i64,
    pub fecha_prevista:   String,
    pub descripcion:      String,
    pub importe_estimado: i64,
    pub proveedor_nombre: Option<String>,
    pub inmueble_id:      Option<i64>,
    pub inmueble_codigo:  Option<String>,
}

/// Genera (si faltan) las ocurrencias de previsiones activas hasta hoy,
/// avanzando desde la última generada según la periodicidad. Idempotente
/// gracias al índice UNIQUE (prevision_id, fecha_prevista).
fn generar_ocurrencias_pendientes(conn: &Connection) -> rusqlite::Result<()> {
    let hoy: String = conn.query_row("SELECT date('now')", [], |r| r.get(0))?;
    let mut stmt = conn.prepare(
        "SELECT id, fecha_inicio, fecha_fin, periodicidad FROM prevision_gasto WHERE estado = 'activa'",
    )?;
    let previsiones: Vec<(i64, String, Option<String>, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (prevision_id, fecha_inicio, fecha_fin, periodicidad) in previsiones {
        let paso = match periodicidad.as_str() {
            "mensual"    => "+1 month",
            "trimestral" => "+3 months",
            "semestral"  => "+6 months",
            "anual"      => "+1 year",
            _            => "", // puntual: una sola ocurrencia, nunca se repite
        };
        let ultima: Option<String> = conn.query_row(
            "SELECT MAX(fecha_prevista) FROM prevision_ocurrencia WHERE prevision_id = ?1",
            params![prevision_id],
            |r| r.get(0),
        )?;
        let mut siguiente = match ultima {
            Some(u) => {
                if paso.is_empty() { continue; }
                conn.query_row(&format!("SELECT date(?1, '{}')", paso), params![u], |r| r.get::<_, String>(0))?
            }
            None => fecha_inicio.clone(),
        };
        loop {
            if siguiente.as_str() > hoy.as_str() { break; }
            if let Some(ref fin) = fecha_fin {
                if siguiente.as_str() > fin.as_str() { break; }
            }
            conn.execute(
                "INSERT OR IGNORE INTO prevision_ocurrencia (prevision_id, fecha_prevista, estado) VALUES (?1,?2,'pendiente')",
                params![prevision_id, siguiente],
            )?;
            if paso.is_empty() { break; }
            siguiente = conn.query_row(&format!("SELECT date(?1, '{}')", paso), params![siguiente], |r| r.get(0))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn listar_previsiones(state: State<DbState>) -> Result<Vec<PrevisionListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    generar_ocurrencias_pendientes(&conn)?;
    let mut stmt = conn.prepare(
        "SELECT pg.id, pg.codigo, pg.descripcion, pg.importe_estimado, pg.periodicidad,
                pg.fijo_o_variable, pg.fecha_inicio, pg.fecha_fin, pg.estado, pg.notas,
                pg.proveedor_id, pr.nombre, pg.inmueble_id, i.codigo,
                pg.categoria_id, c.nombre,
                (SELECT MIN(fecha_prevista) FROM prevision_ocurrencia WHERE prevision_id = pg.id AND estado = 'pendiente')
         FROM prevision_gasto pg
         LEFT JOIN proveedor pr ON pr.id = pg.proveedor_id
         LEFT JOIN inmueble i ON i.id = pg.inmueble_id
         LEFT JOIN categoria c ON c.id = pg.categoria_id
         ORDER BY (pg.estado = 'activa') DESC, pg.descripcion",
    )?;
    let rows = stmt.query_map([], |row| Ok(PrevisionListItem {
        id:                 row.get(0)?,
        codigo:             row.get(1)?,
        descripcion:        row.get(2)?,
        importe_estimado:   row.get(3)?,
        periodicidad:       row.get(4)?,
        fijo_o_variable:    row.get(5)?,
        fecha_inicio:       row.get(6)?,
        fecha_fin:          row.get(7)?,
        estado:             row.get(8)?,
        notas:              row.get(9)?,
        proveedor_id:       row.get(10)?,
        proveedor_nombre:   row.get(11)?,
        inmueble_id:        row.get(12)?,
        inmueble_codigo:    row.get(13)?,
        categoria_id:       row.get(14)?,
        categoria_nombre:   row.get(15)?,
        proxima_ocurrencia: row.get(16)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn crear_prevision(data: PrevisionInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "PREV", "prevision_gasto")?;
    conn.execute(
        "INSERT INTO prevision_gasto (codigo, descripcion, proveedor_id, inmueble_id, categoria_id,
             importe_estimado, fijo_o_variable, periodicidad, proxima_fecha, fecha_inicio, fecha_fin, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?9,?10,'activa',?11)",
        params![
            codigo, data.descripcion, data.proveedor_id, data.inmueble_id, data.categoria_id,
            data.importe_estimado, data.fijo_o_variable, data.periodicidad,
            data.fecha_inicio, data.fecha_fin, data.notas,
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub fn actualizar_prevision(id: i64, data: PrevisionUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE prevision_gasto SET
             descripcion      = COALESCE(?2, descripcion),
             importe_estimado = COALESCE(?3, importe_estimado),
             periodicidad     = COALESCE(?4, periodicidad),
             fecha_fin        = COALESCE(?5, fecha_fin),
             estado           = COALESCE(?6, estado),
             notas            = COALESCE(?7, notas),
             modificado_en    = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, data.descripcion, data.importe_estimado, data.periodicidad, data.fecha_fin, data.estado, data.notas],
    )?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct PrevisionEdicion {
    pub descripcion:      String,
    pub proveedor_id:     Option<i64>,
    pub inmueble_id:      Option<i64>,
    pub categoria_id:     Option<i64>,
    pub importe_estimado: i64,
    pub fijo_o_variable:  String,
    pub periodicidad:     String,
    pub fecha_inicio:     String,
    pub fecha_fin:        Option<String>,
    pub notas:            Option<String>,
}

#[tauri::command]
pub fn editar_prevision(id: i64, data: PrevisionEdicion, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let afectadas = conn.execute(
        "UPDATE prevision_gasto SET
             descripcion      = ?2,
             proveedor_id     = ?3,
             inmueble_id      = ?4,
             categoria_id     = ?5,
             importe_estimado = ?6,
             fijo_o_variable  = ?7,
             periodicidad     = ?8,
             fecha_inicio     = ?9,
             fecha_fin        = ?10,
             notas            = ?11,
             modificado_en    = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, data.descripcion, data.proveedor_id, data.inmueble_id, data.categoria_id,
                data.importe_estimado, data.fijo_o_variable, data.periodicidad,
                data.fecha_inicio, data.fecha_fin, data.notas],
    )?;
    if afectadas == 0 {
        return Err(AppError { codigo: "NO_ENCONTRADO".into(), mensaje: "Previsión no encontrada.".into() });
    }
    Ok(())
}

#[tauri::command]
pub fn listar_ocurrencias_pendientes(state: State<DbState>) -> Result<Vec<OcurrenciaPendiente>, AppError> {
    let conn = state.0.lock().unwrap();
    generar_ocurrencias_pendientes(&conn)?;
    let mut stmt = conn.prepare(
        "SELECT po.id, po.prevision_id, po.fecha_prevista, pg.descripcion, pg.importe_estimado,
                pr.nombre, pg.inmueble_id, i.codigo
         FROM prevision_ocurrencia po
         JOIN prevision_gasto pg ON pg.id = po.prevision_id
         LEFT JOIN proveedor pr ON pr.id = pg.proveedor_id
         LEFT JOIN inmueble i ON i.id = pg.inmueble_id
         WHERE po.estado = 'pendiente'
         ORDER BY po.fecha_prevista ASC",
    )?;
    let rows = stmt.query_map([], |row| Ok(OcurrenciaPendiente {
        id:               row.get(0)?,
        prevision_id:     row.get(1)?,
        fecha_prevista:   row.get(2)?,
        descripcion:      row.get(3)?,
        importe_estimado: row.get(4)?,
        proveedor_nombre: row.get(5)?,
        inmueble_id:      row.get(6)?,
        inmueble_codigo:  row.get(7)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn confirmar_ocurrencia(id: i64, titular_id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let (prevision_id, fecha_prevista, estado): (i64, String, String) = conn.query_row(
        "SELECT prevision_id, fecha_prevista, estado FROM prevision_ocurrencia WHERE id = ?1",
        params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    if estado != "pendiente" {
        return Err(AppError { codigo: "ESTADO_INVALIDO".into(), mensaje: "Solo se pueden confirmar ocurrencias pendientes.".into() });
    }
    let (descripcion, proveedor_id, inmueble_id, categoria_id, importe): (String, Option<i64>, Option<i64>, Option<i64>, i64) = conn.query_row(
        "SELECT descripcion, proveedor_id, inmueble_id, categoria_id, importe_estimado FROM prevision_gasto WHERE id = ?1",
        params![prevision_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;

    let codigo = crate::db::siguiente_codigo(&conn, "GAS", "gasto")?;
    conn.execute(
        "INSERT INTO gasto (codigo, tipo_documento, proveedor_id, fecha_documento, descripcion, titular_id,
             base, cuota_iva, otros_impuestos, retencion, total, iva_deducible, iva_no_deducible,
             revision_fiscal, repercutible, estado, prevision_ocurrencia_id, categoria_id)
         VALUES (?1,'otro',?2,?3,?4,?5,?6,0,0,0,?6,0,0,'pendiente','revisar','registrado',?7,?8)",
        params![codigo, proveedor_id, fecha_prevista, descripcion, titular_id, importe, id, categoria_id],
    )?;
    let gasto_id = conn.last_insert_rowid();

    conn.execute("UPDATE prevision_ocurrencia SET estado = 'confirmada', gasto_id = ?2 WHERE id = ?1", params![id, gasto_id])?;

    if let Some(inm) = inmueble_id {
        conn.execute(
            "INSERT INTO gasto_imputacion (gasto_id, inmueble_id, importe, criterio) VALUES (?1,?2,?3,'fijo')",
            params![gasto_id, inm, importe],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn posponer_ocurrencia(id: i64, fecha_nueva: String, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let prevision_id: i64 = conn.query_row(
        "SELECT prevision_id FROM prevision_ocurrencia WHERE id = ?1 AND estado = 'pendiente'",
        params![id], |r| r.get(0),
    ).map_err(|_| AppError { codigo: "ESTADO_INVALIDO".into(), mensaje: "Solo se pueden posponer ocurrencias pendientes.".into() })?;
    conn.execute(
        "UPDATE prevision_ocurrencia SET estado = 'pospuesta', fecha_nueva = ?2, motivo = ?3 WHERE id = ?1",
        params![id, fecha_nueva, motivo],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO prevision_ocurrencia (prevision_id, fecha_prevista, estado) VALUES (?1,?2,'pendiente')",
        params![prevision_id, fecha_nueva],
    )?;
    Ok(())
}

#[tauri::command]
pub fn descartar_ocurrencia(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE prevision_ocurrencia SET estado = 'descartada', motivo = ?2 WHERE id = ?1 AND estado = 'pendiente'",
        params![id, motivo],
    )?;
    Ok(())
}
