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

/// Cuadro de mando — cada titular es independiente en todo, así que al
/// elegir uno en la barra lateral el resumen debe ceñirse a lo suyo
/// (inmuebles de los que es titular vigente, facturas y gastos emitidos a
/// su nombre, etc.). Con `titular_id = None` ("Todos los titulares") se
/// muestra el agregado de toda la cartera, como antes.
#[tauri::command]
pub fn resumen_dashboard(titular_id: Option<i64>, state: State<DbState>) -> Result<ResumenDashboard, AppError> {
    let conn = state.0.lock().unwrap();

    let filtro_inmueble = if let Some(tid) = titular_id {
        format!(
            "AND EXISTS (SELECT 1 FROM titularidad t WHERE t.inmueble_id = i.id AND t.fecha_fin IS NULL AND t.titular_id = {})",
            tid
        )
    } else { String::new() };

    let filtro_contrato_inmueble = if let Some(tid) = titular_id {
        format!(
            "AND EXISTS (
               SELECT 1 FROM contrato_inmueble ci2
               JOIN titularidad t2 ON t2.inmueble_id = ci2.inmueble_id AND t2.fecha_fin IS NULL
               WHERE ci2.contrato_id = {{tabla}}.contrato_id AND t2.titular_id = {}
             )",
            tid
        )
    } else { String::new() };

    let filtro_factura = if let Some(tid) = titular_id {
        format!("AND f.titular_id = {}", tid)
    } else { String::new() };

    let filtro_gasto = if let Some(tid) = titular_id {
        format!("AND g.titular_id = {}", tid)
    } else { String::new() };

    // Si se filtra por titular, las previsiones sin inmueble asignado (de
    // alcance general) no se le pueden atribuir a nadie en concreto: se
    // excluyen de la vista de un titular y solo cuentan en "Todos".
    let filtro_prevision = if let Some(tid) = titular_id {
        format!(
            "AND EXISTS (
               SELECT 1 FROM prevision_gasto pg
               JOIN titularidad t3 ON t3.inmueble_id = pg.inmueble_id AND t3.fecha_fin IS NULL
               WHERE pg.id = prevision_ocurrencia.prevision_id AND t3.titular_id = {}
             )",
            tid
        )
    } else { String::new() };

    let inmuebles_ocupados: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM inmueble i
         WHERE i.archivado_en IS NULL AND i.estado_manual IS NULL
           AND EXISTS (
             SELECT 1 FROM contrato_inmueble ci
             JOIN contrato c ON c.id = ci.contrato_id
             WHERE ci.inmueble_id = i.id AND c.estado = 'activo'
               AND ci.fecha_inicio <= date('now')
               AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= date('now'))
           )
           {}", filtro_inmueble),
        [],
        |r| r.get(0),
    )?;

    let inmuebles_disponibles: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM inmueble i
         WHERE i.archivado_en IS NULL AND i.estado_manual IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM contrato_inmueble ci
             JOIN contrato c ON c.id = ci.contrato_id
             WHERE ci.inmueble_id = i.id AND c.estado = 'activo'
               AND ci.fecha_inicio <= date('now')
               AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= date('now'))
           )
           {}", filtro_inmueble),
        [],
        |r| r.get(0),
    )?;

    let inmuebles_no_disponibles: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM inmueble i WHERE i.estado_manual IN ('reservado','no_disponible') {}", filtro_inmueble),
        [],
        |r| r.get(0),
    )?;

    // Facturas con saldo pendiente
    let (facturas_vencidas, facturas_vencidas_importe): (i64, i64) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM(f.total - COALESCE(ca.asignado,0)), 0)
         FROM factura f
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS asignado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         WHERE f.estado IN ('emitida','cobro_parcial')
           AND f.fecha_vencimiento < date('now')
           AND (f.total - COALESCE(ca.asignado,0)) > 0
           {}", filtro_factura),
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (facturas_pendientes, facturas_pendientes_importe): (i64, i64) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM(f.total - COALESCE(ca.asignado,0)), 0)
         FROM factura f
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS asignado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         WHERE f.estado IN ('emitida','cobro_parcial')
           AND (f.fecha_vencimiento IS NULL OR f.fecha_vencimiento >= date('now'))
           AND (f.total - COALESCE(ca.asignado,0)) > 0
           {}", filtro_factura),
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    // Gastos con saldo pendiente
    let (gastos_vencidos, gastos_vencidos_importe): (i64, i64) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM(g.total - COALESCE(pa.pagado,0)), 0)
         FROM gasto g
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND g.fecha_vencimiento < date('now')
           AND (g.total - COALESCE(pa.pagado,0)) > 0
           {}", filtro_gasto),
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (gastos_pendientes, gastos_pendientes_importe): (i64, i64) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM(g.total - COALESCE(pa.pagado,0)), 0)
         FROM gasto g
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND (g.fecha_vencimiento IS NULL OR g.fecha_vencimiento >= date('now'))
           AND (g.total - COALESCE(pa.pagado,0)) > 0
           {}", filtro_gasto),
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
        &format!("SELECT COUNT(*) FROM revision_renta
         WHERE estado = 'pendiente'
           AND fecha_prevista <= date('now', '+' || ?1 || ' days')
           {}", filtro_contrato_inmueble.replace("{tabla}", "revision_renta")),
        params![dias_revision],
        |r| r.get(0),
    )?;

    let contratos_por_vencer: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM contrato
         WHERE estado = 'activo'
           AND fecha_fin_prevista IS NOT NULL
           AND fecha_fin_prevista <= date('now', '+' || ?1 || ' days')
           {}", filtro_contrato_inmueble.replace("{tabla}.contrato_id", "contrato.id")),
        params![dias_vencimiento],
        |r| r.get(0),
    )?;

    let previsiones_pendientes: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM prevision_ocurrencia
         WHERE estado = 'pendiente'
           AND fecha_prevista <= date('now')
           {}", filtro_prevision),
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

#[derive(Debug, Serialize)]
pub struct ResumenPeriodo {
    pub ingresos_mes:    i64,
    pub ingresos_anno:   i64,
    pub num_cobros_mes:  i64,
    pub num_cobros_anno: i64,
    pub gastos_mes:      i64,
    pub gastos_anno:     i64,
    pub num_pagos_mes:   i64,
    pub num_pagos_anno:  i64,
    pub anno_mes:        String,
    pub anno:            String,
}

#[tauri::command]
pub fn resumen_periodo_dashboard(titular_id: Option<i64>, state: State<DbState>) -> Result<ResumenPeriodo, AppError> {
    let conn = state.0.lock().unwrap();

    let filtro = if let Some(tid) = titular_id {
        format!("AND titular_id = {}", tid)
    } else { String::new() };

    let (ingresos_mes, num_cobros_mes): (i64, i64) = conn.query_row(
        &format!("SELECT COALESCE(SUM(importe), 0), COUNT(*)
         FROM cobro WHERE estado != 'anulado'
           AND strftime('%Y-%m', fecha) = strftime('%Y-%m', 'now') {}", filtro),
        [], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (ingresos_anno, num_cobros_anno): (i64, i64) = conn.query_row(
        &format!("SELECT COALESCE(SUM(importe), 0), COUNT(*)
         FROM cobro WHERE estado != 'anulado'
           AND strftime('%Y', fecha) = strftime('%Y', 'now') {}", filtro),
        [], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (gastos_mes, num_pagos_mes): (i64, i64) = conn.query_row(
        &format!("SELECT COALESCE(SUM(importe), 0), COUNT(*)
         FROM pago WHERE estado != 'anulado'
           AND strftime('%Y-%m', fecha) = strftime('%Y-%m', 'now') {}", filtro),
        [], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let (gastos_anno, num_pagos_anno): (i64, i64) = conn.query_row(
        &format!("SELECT COALESCE(SUM(importe), 0), COUNT(*)
         FROM pago WHERE estado != 'anulado'
           AND strftime('%Y', fecha) = strftime('%Y', 'now') {}", filtro),
        [], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let anno_mes: String = conn.query_row(
        "SELECT strftime('%Y-%m', 'now')", [], |r| r.get(0),
    )?;
    let anno: String = conn.query_row(
        "SELECT strftime('%Y', 'now')", [], |r| r.get(0),
    )?;

    Ok(ResumenPeriodo {
        ingresos_mes, ingresos_anno, num_cobros_mes, num_cobros_anno,
        gastos_mes, gastos_anno, num_pagos_mes, num_pagos_anno,
        anno_mes, anno,
    })
}
