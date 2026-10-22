/// Fianzas y garantías de contrato — separadas de la renta ordinaria.
/// El estado y los saldos se calculan siempre a partir de los movimientos
/// (ver Modelo de datos · fianza / fianza_movimiento).
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct FianzaListItem {
    pub id:               i64,
    pub contrato_id:      i64,
    pub tipo:             String,
    pub importe_pactado:  i64,
    pub mensualidades:    Option<f64>,
    pub organismo_nombre: Option<String>,
    pub estado:           String,
    pub saldo_inquilino:  i64,
    pub saldo_organismo:  i64,
    pub notas:            Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct FianzaInput {
    pub contrato_id:     i64,
    pub tipo:            String,
    pub importe_pactado: i64,  // céntimos
    pub mensualidades:   Option<f64>,
    pub notas:           Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct FianzaUpdate {
    pub tipo:            String,
    pub importe_pactado: i64,  // céntimos
    pub mensualidades:   Option<f64>,
    pub notas:           Option<String>,
}

#[derive(Debug, Serialize)]
pub struct FianzaMovimientoItem {
    pub id:      i64,
    pub tipo:    String,
    pub fecha:   String,
    pub importe: i64,
    pub motivo:  Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct MovimientoFianzaInput {
    pub fianza_id: i64,
    pub tipo:      String,
    pub fecha:     String,
    pub importe:   i64,  // céntimos
    pub motivo:    Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct MovimientoFianzaUpdate {
    pub tipo:    String,
    pub fecha:   String,
    pub importe: i64,  // céntimos
    pub motivo:  Option<String>,
}

fn recalcular_estado_fianza(conn: &Connection, fianza_id: i64) -> rusqlite::Result<()> {
    let recibido: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM fianza_movimiento WHERE fianza_id=?1 AND tipo='recibida_inquilino'",
        params![fianza_id], |r| r.get(0),
    )?;
    let devuelto: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM fianza_movimiento WHERE fianza_id=?1 AND tipo IN ('devuelta_inquilino','retenida')",
        params![fianza_id], |r| r.get(0),
    )?;
    let depositado: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM fianza_movimiento WHERE fianza_id=?1 AND tipo='depositada_organismo'",
        params![fianza_id], |r| r.get(0),
    )?;
    let saldo_inquilino = recibido - devuelto;

    let estado = if recibido == 0 {
        "pendiente"
    } else if devuelto > 0 && saldo_inquilino <= 0 {
        "cerrada"
    } else if depositado > 0 {
        "depositada"
    } else {
        "recibida"
    };

    conn.execute(
        "UPDATE fianza SET estado = ?2, modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![fianza_id, estado],
    )?;
    Ok(())
}

#[tauri::command]
pub fn listar_fianzas_contrato(contrato_id: i64, state: State<DbState>) -> Result<Vec<FianzaListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT f.id, f.contrato_id, f.tipo, f.importe_pactado, f.mensualidades, od.nombre, f.estado,
                COALESCE((SELECT SUM(importe) FROM fianza_movimiento WHERE fianza_id=f.id AND tipo='recibida_inquilino'),0)
                  - COALESCE((SELECT SUM(importe) FROM fianza_movimiento WHERE fianza_id=f.id AND tipo IN ('devuelta_inquilino','retenida')),0),
                COALESCE((SELECT SUM(importe) FROM fianza_movimiento WHERE fianza_id=f.id AND tipo='depositada_organismo'),0)
                  - COALESCE((SELECT SUM(importe) FROM fianza_movimiento WHERE fianza_id=f.id AND tipo='recuperada_organismo'),0),
                f.notas
         FROM fianza f
         LEFT JOIN organismo_deposito od ON od.id = f.organismo_id
         WHERE f.contrato_id = ?1
         ORDER BY f.id DESC",
    )?;
    let rows = stmt.query_map(params![contrato_id], |row| Ok(FianzaListItem {
        id:               row.get(0)?,
        contrato_id:      row.get(1)?,
        tipo:             row.get(2)?,
        importe_pactado:  row.get(3)?,
        mensualidades:    row.get(4)?,
        organismo_nombre: row.get(5)?,
        estado:           row.get(6)?,
        saldo_inquilino:  row.get(7)?,
        saldo_organismo:  row.get(8)?,
        notas:            row.get(9)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn crear_fianza(data: FianzaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let organismo_id: Option<i64> = conn.query_row(
        "SELECT od.id FROM contrato_inmueble ci
         JOIN inmueble i ON i.id = ci.inmueble_id
         JOIN organismo_deposito od ON od.comunidad_autonoma = i.comunidad_autonoma
         WHERE ci.contrato_id = ?1 AND ci.es_principal = 1",
        params![data.contrato_id], |r| r.get(0),
    ).ok();
    conn.execute(
        "INSERT INTO fianza (contrato_id, tipo, importe_pactado, mensualidades, organismo_id, estado, notas)
         VALUES (?1,?2,?3,?4,?5,'pendiente',?6)",
        params![data.contrato_id, data.tipo, data.importe_pactado, data.mensualidades, organismo_id, data.notas],
    )?;
    Ok(())
}

#[tauri::command]
pub fn actualizar_fianza(id: i64, data: FianzaUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE fianza SET tipo = ?2, importe_pactado = ?3, mensualidades = ?4, notas = ?5,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, data.tipo, data.importe_pactado, data.mensualidades, data.notas],
    )?;
    Ok(())
}

#[tauri::command]
pub fn listar_movimientos_fianza(fianza_id: i64, state: State<DbState>) -> Result<Vec<FianzaMovimientoItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, tipo, fecha, importe, motivo FROM fianza_movimiento WHERE fianza_id = ?1 ORDER BY fecha DESC, id DESC",
    )?;
    let rows = stmt.query_map(params![fianza_id], |row| Ok(FianzaMovimientoItem {
        id: row.get(0)?, tipo: row.get(1)?, fecha: row.get(2)?, importe: row.get(3)?, motivo: row.get(4)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_movimiento_fianza(data: MovimientoFianzaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "INSERT INTO fianza_movimiento (fianza_id, tipo, fecha, importe, motivo) VALUES (?1,?2,?3,?4,?5)",
        params![data.fianza_id, data.tipo, data.fecha, data.importe, data.motivo],
    )?;
    recalcular_estado_fianza(&conn, data.fianza_id)?;
    Ok(())
}

#[tauri::command]
pub fn actualizar_movimiento_fianza(id: i64, data: MovimientoFianzaUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let fianza_id: i64 = conn.query_row(
        "SELECT fianza_id FROM fianza_movimiento WHERE id = ?1", params![id], |r| r.get(0),
    )?;
    conn.execute(
        "UPDATE fianza_movimiento SET tipo = ?2, fecha = ?3, importe = ?4, motivo = ?5 WHERE id = ?1",
        params![id, data.tipo, data.fecha, data.importe, data.motivo],
    )?;
    recalcular_estado_fianza(&conn, fianza_id)?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_movimiento_fianza(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let fianza_id: i64 = conn.query_row(
        "SELECT fianza_id FROM fianza_movimiento WHERE id = ?1", params![id], |r| r.get(0),
    )?;
    conn.execute("DELETE FROM fianza_movimiento WHERE id = ?1", params![id])?;
    recalcular_estado_fianza(&conn, fianza_id)?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_fianza(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM fianza_movimiento WHERE fianza_id = ?1", params![id])?;
    tx.execute("DELETE FROM fianza WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(())
}
