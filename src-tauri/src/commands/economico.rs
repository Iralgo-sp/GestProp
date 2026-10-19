/// Comandos básicos de facturación, cobros y gastos (lista + registro rápido)
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

// ── Facturación ──────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct FacturaListItem {
    pub id:              i64,
    pub codigo:          String,
    pub numero_completo: Option<String>,
    pub estado:          String,
    pub fecha_emision:   Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub total:           i64,
    pub pendiente:       i64,
    pub arrendatario_nombre: Option<String>,
    pub inmueble_direccion:  Option<String>,
}

#[tauri::command]
pub fn listar_facturas(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<FacturaListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(tid) = titular_id {
        format!(
            "AND EXISTS (SELECT 1 FROM titularidad t WHERE t.inmueble_id = f.inmueble_id AND t.fecha_fin IS NULL AND t.titular_id = {})",
            tid
        )
    } else { String::new() };
    let sql = format!("
        SELECT f.id, f.codigo, f.numero_completo, f.estado,
               f.fecha_emision, f.fecha_vencimiento, f.total,
               f.total - COALESCE((
                 SELECT SUM(ca.importe) FROM cobro_asignacion ca
                 WHERE ca.factura_id = f.id AND ca.anulada = 0
               ), 0) AS pendiente,
               a.nombre,
               i.direccion
        FROM factura f
        LEFT JOIN factura_destinatario fd ON fd.factura_id = f.id
        LEFT JOIN arrendatario a ON a.id = fd.arrendatario_id
        LEFT JOIN inmueble i ON i.id = f.inmueble_id
        WHERE f.estado != 'anulada' {}
        ORDER BY f.fecha_emision DESC NULLS LAST, f.id DESC
        LIMIT 200
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(FacturaListItem {
        id:                  row.get(0)?,
        codigo:              row.get(1)?,
        numero_completo:     row.get(2)?,
        estado:              row.get(3)?,
        fecha_emision:       row.get(4)?,
        fecha_vencimiento:   row.get(5)?,
        total:               row.get(6)?,
        pendiente:           row.get(7)?,
        arrendatario_nombre: row.get(8)?,
        inmueble_direccion:  row.get(9)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

// ── Cobros ───────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct CobroListItem {
    pub id:               i64,
    pub codigo:           String,
    pub fecha:            String,
    pub importe:          i64,
    pub medio:            String,
    pub referencia:       Option<String>,
    pub estado:           String,
    pub asignado:         i64,
    pub pendiente:        i64,
    pub arrendatario_nombre: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CobroInput {
    pub fecha:           String,
    pub importe:         i64,    // céntimos
    pub medio:           String,
    pub referencia:      Option<String>,
    pub arrendatario_id: Option<i64>,
    pub titular_id:      i64,
    pub notas:           Option<String>,
}

#[tauri::command]
pub fn listar_cobros(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<CobroListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(tid) = titular_id {
        format!("AND c.titular_id = {}", tid)
    } else { String::new() };
    let sql = format!("
        SELECT c.id, c.codigo, c.fecha, c.importe, c.medio, c.referencia, c.estado,
               COALESCE((SELECT SUM(ca.importe) FROM cobro_asignacion ca
                         WHERE ca.cobro_id = c.id AND ca.anulada = 0), 0) AS asignado,
               c.importe - COALESCE((SELECT SUM(ca.importe) FROM cobro_asignacion ca
                                     WHERE ca.cobro_id = c.id AND ca.anulada = 0), 0) AS pendiente,
               a.nombre
        FROM cobro c
        LEFT JOIN arrendatario a ON a.id = c.arrendatario_id
        WHERE c.estado != 'anulado' {}
        ORDER BY c.fecha DESC, c.id DESC
        LIMIT 200
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(CobroListItem {
        id:                  row.get(0)?,
        codigo:              row.get(1)?,
        fecha:               row.get(2)?,
        importe:             row.get(3)?,
        medio:               row.get(4)?,
        referencia:          row.get(5)?,
        estado:              row.get(6)?,
        asignado:            row.get(7)?,
        pendiente:           row.get(8)?,
        arrendatario_nombre: row.get(9)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_cobro(data: CobroInput, state: State<DbState>) -> Result<CobroListItem, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "COB", "cobro")?;
    conn.execute(
        "INSERT INTO cobro (codigo, fecha, importe, medio, referencia,
             arrendatario_id, titular_id, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'sin_asignar',?8)",
        params![
            codigo, data.fecha, data.importe, data.medio,
            data.referencia, data.arrendatario_id, data.titular_id, data.notas,
        ],
    )?;
    let id = conn.last_insert_rowid();
    Ok(CobroListItem {
        id,
        codigo,
        fecha: data.fecha,
        importe: data.importe,
        medio: data.medio,
        referencia: data.referencia,
        estado: "sin_asignar".into(),
        asignado: 0,
        pendiente: data.importe,
        arrendatario_nombre: None,
    })
}

// ── Gastos ───────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct GastoListItem {
    pub id:              i64,
    pub codigo:          String,
    pub fecha_documento: Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub descripcion:     Option<String>,
    pub total:           i64,
    pub estado:          String,
    pub pagado:          i64,
    pub pendiente:       i64,
    pub proveedor_nombre: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GastoInput {
    pub tipo_documento:  String,
    pub proveedor_id:    Option<i64>,
    pub numero_documento: Option<String>,
    pub fecha_documento: Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub descripcion:     Option<String>,
    pub titular_id:      i64,
    pub base:            i64,   // céntimos
    pub cuota_iva:       Option<i64>,
    pub retencion:       Option<i64>,
    pub notas:           Option<String>,
}

#[tauri::command]
pub fn listar_gastos(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<GastoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(tid) = titular_id {
        format!("AND g.titular_id = {}", tid)
    } else { String::new() };
    let sql = format!("
        SELECT g.id, g.codigo, g.fecha_documento, g.fecha_vencimiento, g.descripcion,
               g.total, g.estado,
               COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                         WHERE pa.gasto_id = g.id AND pa.anulada = 0), 0) AS pagado,
               g.total - COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                                   WHERE pa.gasto_id = g.id AND pa.anulada = 0), 0) AS pendiente,
               p.nombre
        FROM gasto g
        LEFT JOIN proveedor p ON p.id = g.proveedor_id
        WHERE g.estado != 'anulado' {}
        ORDER BY g.fecha_documento DESC NULLS LAST, g.id DESC
        LIMIT 200
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(GastoListItem {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        fecha_documento:  row.get(2)?,
        fecha_vencimiento: row.get(3)?,
        descripcion:      row.get(4)?,
        total:            row.get(5)?,
        estado:           row.get(6)?,
        pagado:           row.get(7)?,
        pendiente:        row.get(8)?,
        proveedor_nombre: row.get(9)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_gasto(data: GastoInput, state: State<DbState>) -> Result<GastoListItem, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "GAS", "gasto")?;
    let iva     = data.cuota_iva.unwrap_or(0);
    let ret     = data.retencion.unwrap_or(0);
    let total   = data.base + iva - ret;
    conn.execute(
        "INSERT INTO gasto (codigo, tipo_documento, proveedor_id, numero_documento,
             fecha_documento, fecha_vencimiento, descripcion, titular_id,
             base, cuota_iva, otros_impuestos, retencion, total,
             iva_deducible, iva_no_deducible, revision_fiscal, repercutible, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,0,?11,?12,?10,0,'pendiente','revisar','registrado',?13)",
        params![
            codigo, data.tipo_documento, data.proveedor_id, data.numero_documento,
            data.fecha_documento, data.fecha_vencimiento, data.descripcion,
            data.titular_id, data.base, iva, ret, total, data.notas,
        ],
    )?;
    let id = conn.last_insert_rowid();
    Ok(GastoListItem {
        id,
        codigo,
        fecha_documento: data.fecha_documento,
        fecha_vencimiento: data.fecha_vencimiento,
        descripcion: data.descripcion,
        total,
        estado: "registrado".into(),
        pagado: 0,
        pendiente: total,
        proveedor_nombre: None,
    })
}
