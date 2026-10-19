use rusqlite::params;
use serde::Serialize;
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct ResumenDashboard {
    pub inmuebles_ocupados:          i64,
    pub inmuebles_disponibles:       i64,
    pub inmuebles_no_disponibles:    i64,
    pub facturas_vencidas:           i64,
    pub facturas_vencidas_importe:   i64,
    pub facturas_pendientes:         i64,
    pub facturas_pendientes_importe: i64,
    pub gastos_vencidos:             i64,
    pub gastos_vencidos_importe:     i64,
    pub gastos_pendientes:           i64,
    pub gastos_pendientes_importe:   i64,
    pub revisiones_proximas:         i64,
    pub contratos_por_vencer:        i64,
    pub previsiones_pendientes:      i64,
}

#[tauri::command]
pub fn resumen_dashboard(state: State<DbState>) -> Result<ResumenDashboard, AppError> {
    let conn = state.0.lock().unwrap();

    let inmuebles_ocupados: i64 = conn.query_row(
        "SELECT COUNT(*) FROM inmueble i
         WHERE i.archivado_en IS NULL AND i.estado_manual IS NULL
           AND EXISTS (
             SELECT 1 FROM contrato_inmueble ci
             JOIN contrato c ON c.id = ci.contrato_id
             WHERE ci.inmueble_id = i.id AND c.estado = 'activo'
               AND ci.fecha_inicio <= date('now')
               AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= date('now'))
           )",
        [],
        |r| r.get(0),
    )?;

    let inmuebles_disponibles: i64 = conn.query_row(
        "SELECT COUNT(*) FROM inmueble i
         WHERE i.archivado_en IS NULL AND i.estado_manual IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM contrato_inmueble ci
             JOIN contrato c ON c.id = ci.contrato_id
             WHERE ci.inmueble_id = i.id AND c.estado = 'activo'
               AND ci.fecha_inicio <= date('now')
               AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= date('now'))
           )",
        [],
        |r| r.get(0),
    )?;

    let inmuebles_no_disponibles: i64 = conn.query_row(
        "SELECT COUNT(*) FROM inmueble WHERE estado_manual IN ('reservado','no_disponible')",
        [],
        |r| r.get(0),
    )?;

    // Facturas con saldo pendiente
    let (facturas_vencidas, facturas_vencidas_importe): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(f.total - COALESCE(ca.asignado,0)), 0)
         FROM factura f
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS asignado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         WHERE f.estado IN ('emitida','cobro_parcial')
           AND f.fecha_vencimiento < date('now')
           AND (f.total - COALESCE(ca.asignado,0)) > 0",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (facturas_pendientes, facturas_pendientes_importe): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(f.total - COALESCE(ca.asignado,0)), 0)
         FROM factura f
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS asignado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         WHERE f.estado IN ('emitida','cobro_parcial')
           AND (f.fecha_vencimiento IS NULL OR f.fecha_vencimiento >= date('now'))
           AND (f.total - COALESCE(ca.asignado,0)) > 0",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    // Gastos con saldo pendiente
    let (gastos_vencidos, gastos_vencidos_importe): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(g.total - COALESCE(pa.pagado,0)), 0)
         FROM gasto g
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND g.fecha_vencimiento < date('now')
           AND (g.total - COALESCE(pa.pagado,0)) > 0",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (gastos_pendientes, gastos_pendientes_importe): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(g.total - COALESCE(pa.pagado,0)), 0)
         FROM gasto g
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND (g.fecha_vencimiento IS NULL OR g.fecha_vencimiento >= date('now'))
           AND (g.total - COALESCE(pa.pagado,0)) > 0",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    // Días de aviso desde configuración
    let dias_revision: i64 = conn.query_row(
        "SELECT CAST(valor AS INTEGER) FROM configuracion WHERE clave = 'dias_aviso_revision_renta'",
        [],
        |r| r.get(0),
    ).unwrap_or(30);

    let dias_vencimiento: i64 = conn.query_row(
        "SELECT CAST(valor AS INTEGER) FROM configuracion WHERE clave = 'dias_aviso_vencimiento_contrato'",
        [],
        |r| r.get(0),
    ).unwrap_or(60);

    let revisiones_proximas: i64 = conn.query_row(
        "SELECT COUNT(*) FROM revision_renta
         WHERE estado = 'pendiente'
           AND fecha_prevista <= date('now', '+' || ?1 || ' days')",
        params![dias_revision],
        |r| r.get(0),
    )?;

    let contratos_por_vencer: i64 = conn.query_row(
        "SELECT COUNT(*) FROM contrato
         WHERE estado = 'activo'
           AND fecha_fin_prevista IS NOT NULL
           AND fecha_fin_prevista <= date('now', '+' || ?1 || ' days')",
        params![dias_vencimiento],
        |r| r.get(0),
    )?;

    let previsiones_pendientes: i64 = conn.query_row(
        "SELECT COUNT(*) FROM prevision_ocurrencia
         WHERE estado = 'pendiente'
           AND fecha_prevista <= date('now')",
        [],
        |r| r.get(0),
    )?;

    Ok(ResumenDashboard {
        inmuebles_ocupados,
        inmuebles_disponibles,
        inmuebles_no_disponibles,
        facturas_vencidas,
        facturas_vencidas_importe,
        facturas_pendientes,
        facturas_pendientes_importe,
        gastos_vencidos,
        gastos_vencidos_importe,
        gastos_pendientes,
        gastos_pendientes_importe,
        revisiones_proximas,
        contratos_por_vencer,
        previsiones_pendientes,
    })
}
