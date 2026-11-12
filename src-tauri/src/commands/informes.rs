/// Informe de facturación: resumen de facturas emitidas/cobradas/pendientes
/// por período, con desglose por inmueble y por arrendatario. Las facturas
/// en borrador y las anuladas no representan ingresos reales y quedan
/// excluidas; las rectificativas sí se incluyen (igual que la factura
/// original rectificada), ya que ambas son movimientos reales — el efecto
/// de la corrección queda reflejado al sumar las dos.
use chrono::NaiveDate;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::HashMap;
use tauri::{Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::db::DbState;
use crate::error::AppError;

const ESTADOS_INCLUIDOS: &str = "('emitida','cobro_parcial','cobrada','rectificada')";

#[derive(Debug, Serialize)]
pub struct InformeFacturacionResumen {
    pub num_facturas:    i64,
    pub total_facturado: i64,
    pub total_cobrado:   i64,
    pub total_pendiente: i64,
}

#[derive(Debug, Serialize)]
pub struct InformeFacturacionInmueble {
    pub inmueble_id: i64,
    pub codigo:      String,
    pub direccion:   Option<String>,
    pub num_facturas: i64,
    pub facturado:   i64,
    pub cobrado:     i64,
    pub pendiente:   i64,
}

#[derive(Debug, Serialize)]
pub struct InformeFacturacionArrendatario {
    pub arrendatario_id: i64,
    pub nombre:          String,
    pub num_facturas:    i64,
    pub facturado:       i64,
    pub cobrado:         i64,
    pub pendiente:       i64,
}

#[derive(Debug, Serialize)]
pub struct InformeFacturacion {
    pub resumen:          InformeFacturacionResumen,
    pub por_inmueble:     Vec<InformeFacturacionInmueble>,
    pub por_arrendatario: Vec<InformeFacturacionArrendatario>,
}

pub fn calcular_informe_facturacion(
    conn: &Connection,
    titular_id: Option<i64>,
    desde: Option<&str>,
    hasta: Option<&str>,
) -> Result<InformeFacturacion, AppError> {
    let resumen: InformeFacturacionResumen = conn.query_row(
        &format!(
            "SELECT COUNT(*),
                    COALESCE(SUM(f.total), 0),
                    COALESCE(SUM(COALESCE(ca.cobrado, 0)), 0),
                    COALESCE(SUM(f.total - COALESCE(ca.cobrado, 0)), 0)
             FROM factura f
             LEFT JOIN (
               SELECT factura_id, SUM(importe) AS cobrado
               FROM cobro_asignacion WHERE anulada = 0
               GROUP BY factura_id
             ) ca ON ca.factura_id = f.id
             WHERE f.estado IN {}
               AND (?1 IS NULL OR f.titular_id = ?1)
               AND (?2 IS NULL OR f.fecha_emision >= ?2)
               AND (?3 IS NULL OR f.fecha_emision <= ?3)",
            ESTADOS_INCLUIDOS
        ),
        params![titular_id, desde, hasta],
        |r| Ok(InformeFacturacionResumen {
            num_facturas:    r.get(0)?,
            total_facturado: r.get(1)?,
            total_cobrado:   r.get(2)?,
            total_pendiente: r.get(3)?,
        }),
    )?;

    let mut stmt_inm = conn.prepare(&format!(
        "SELECT i.id, i.codigo, i.direccion,
                COUNT(*),
                COALESCE(SUM(f.total), 0),
                COALESCE(SUM(COALESCE(ca.cobrado, 0)), 0),
                COALESCE(SUM(f.total - COALESCE(ca.cobrado, 0)), 0)
         FROM factura f
         JOIN inmueble i ON i.id = f.inmueble_id
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS cobrado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         WHERE f.estado IN {}
           AND (?1 IS NULL OR f.titular_id = ?1)
           AND (?2 IS NULL OR f.fecha_emision >= ?2)
           AND (?3 IS NULL OR f.fecha_emision <= ?3)
         GROUP BY i.id, i.codigo, i.direccion
         ORDER BY SUM(f.total) DESC",
        ESTADOS_INCLUIDOS
    ))?;
    let por_inmueble: Vec<InformeFacturacionInmueble> = stmt_inm
        .query_map(params![titular_id, desde, hasta], |r| Ok(InformeFacturacionInmueble {
            inmueble_id:  r.get(0)?,
            codigo:       r.get(1)?,
            direccion:    r.get(2)?,
            num_facturas: r.get(3)?,
            facturado:    r.get(4)?,
            cobrado:      r.get(5)?,
            pendiente:    r.get(6)?,
        }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    // Arrendatario "principal" de la factura: el primero de factura_destinatario.
    // Una factura conjunta reparte el importe entre varios, pero a efectos de
    // este informe (agrupación simple) se atribuye entera al primero — igual
    // que ya hace pdf.rs para el bloque de destinatario del PDF individual.
    let mut stmt_arr = conn.prepare(&format!(
        "SELECT a.id, a.nombre,
                COUNT(*),
                COALESCE(SUM(f.total), 0),
                COALESCE(SUM(COALESCE(ca.cobrado, 0)), 0),
                COALESCE(SUM(f.total - COALESCE(ca.cobrado, 0)), 0)
         FROM factura f
         LEFT JOIN (
           SELECT factura_id, SUM(importe) AS cobrado
           FROM cobro_asignacion WHERE anulada = 0
           GROUP BY factura_id
         ) ca ON ca.factura_id = f.id
         JOIN arrendatario a ON a.id = (
           SELECT fd.arrendatario_id FROM factura_destinatario fd
           WHERE fd.factura_id = f.id ORDER BY fd.id LIMIT 1
         )
         WHERE f.estado IN {}
           AND (?1 IS NULL OR f.titular_id = ?1)
           AND (?2 IS NULL OR f.fecha_emision >= ?2)
           AND (?3 IS NULL OR f.fecha_emision <= ?3)
         GROUP BY a.id, a.nombre
         ORDER BY SUM(f.total) DESC",
        ESTADOS_INCLUIDOS
    ))?;
    let por_arrendatario: Vec<InformeFacturacionArrendatario> = stmt_arr
        .query_map(params![titular_id, desde, hasta], |r| Ok(InformeFacturacionArrendatario {
            arrendatario_id: r.get(0)?,
            nombre:          r.get(1)?,
            num_facturas:    r.get(2)?,
            facturado:       r.get(3)?,
            cobrado:         r.get(4)?,
            pendiente:       r.get(5)?,
        }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(InformeFacturacion { resumen, por_inmueble, por_arrendatario })
}

#[tauri::command]
pub fn informe_facturacion(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    state: State<DbState>,
) -> Result<InformeFacturacion, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_informe_facturacion(&conn, titular_id, desde.as_deref(), hasta.as_deref())
}

// ── Flujo de caja mensual ───────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct FlujoCajaMes {
    pub mes:             i64, // 1-12
    pub cobros:          i64,
    pub pagos:           i64,
    pub neto:            i64,
    pub saldo_acumulado: i64, // acumulado dentro del ejercicio (anio)
}

#[derive(Debug, Serialize)]
pub struct FlujoCajaMensual {
    pub anio:         i64,
    pub total_cobros: i64,
    pub total_pagos:  i64,
    pub total_neto:   i64,
    pub meses:        Vec<FlujoCajaMes>,
}

/// Cobros y pagos reales (no "pendientes de asignar a factura/gasto": lo que
/// cuenta aquí es que el dinero se recibió/pagó, independientemente de a qué
/// factura o gasto se haya asignado después) agrupados por mes del año dado.
/// Un cobro/pago anulado nunca representa un movimiento de caja real.
pub fn calcular_flujo_caja_mensual(
    conn: &Connection,
    titular_id: Option<i64>,
    anio: i64,
) -> Result<FlujoCajaMensual, AppError> {
    let desde = format!("{:04}-01-01", anio);
    let hasta = format!("{:04}-12-31", anio);

    let mut cobros_por_mes = [0i64; 12];
    let mut stmt = conn.prepare(
        "SELECT CAST(strftime('%m', fecha) AS INTEGER), COALESCE(SUM(importe), 0)
         FROM cobro
         WHERE estado != 'anulado'
           AND fecha >= ?1 AND fecha <= ?2
           AND (?3 IS NULL OR titular_id = ?3)
         GROUP BY 1",
    )?;
    for fila in stmt.query_map(params![desde, hasta, titular_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
        let (mes, total) = fila?;
        if (1..=12).contains(&mes) { cobros_por_mes[(mes - 1) as usize] = total; }
    }

    let mut pagos_por_mes = [0i64; 12];
    let mut stmt2 = conn.prepare(
        "SELECT CAST(strftime('%m', fecha) AS INTEGER), COALESCE(SUM(importe), 0)
         FROM pago
         WHERE estado != 'anulado'
           AND fecha >= ?1 AND fecha <= ?2
           AND (?3 IS NULL OR titular_id = ?3)
         GROUP BY 1",
    )?;
    for fila in stmt2.query_map(params![desde, hasta, titular_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
        let (mes, total) = fila?;
        if (1..=12).contains(&mes) { pagos_por_mes[(mes - 1) as usize] = total; }
    }

    let mut meses = Vec::with_capacity(12);
    let mut acumulado = 0i64;
    let mut total_cobros = 0i64;
    let mut total_pagos = 0i64;
    for i in 0..12 {
        let cobros = cobros_por_mes[i];
        let pagos = pagos_por_mes[i];
        let neto = cobros - pagos;
        acumulado += neto;
        total_cobros += cobros;
        total_pagos += pagos;
        meses.push(FlujoCajaMes { mes: (i + 1) as i64, cobros, pagos, neto, saldo_acumulado: acumulado });
    }

    Ok(FlujoCajaMensual { anio, total_cobros, total_pagos, total_neto: total_cobros - total_pagos, meses })
}

#[tauri::command]
pub fn informe_flujo_caja(
    titular_id: Option<i64>,
    anio: i64,
    state: State<DbState>,
) -> Result<FlujoCajaMensual, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_flujo_caja_mensual(&conn, titular_id, anio)
}

#[tauri::command]
pub fn exportar_informe_flujo_caja_pdf(
    titular_id: Option<i64>,
    anio: i64,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let informe = calcular_flujo_caja_mensual(&conn, titular_id, anio)?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_flujo_caja(&informe, titular_nombre.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Gastos por categoría ─────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct InformeGastosResumen {
    pub num_gastos:     i64,
    pub total_gastado:  i64,
    pub total_pagado:   i64,
    pub total_pendiente: i64,
}

#[derive(Debug, Serialize)]
pub struct InformeGastosCategoria {
    pub categoria_id: Option<i64>,
    pub nombre:       String, // "Sin categoría" si categoria_id es None
    pub num_gastos:   i64,
    pub total:        i64,
    pub pagado:       i64,
    pub pendiente:    i64,
}

#[derive(Debug, Serialize)]
pub struct InformeGastos {
    pub resumen:        InformeGastosResumen,
    pub por_categoria:  Vec<InformeGastosCategoria>,
}

/// Distribución de gastos por categoría. Solo cuentan los gastos ya
/// `registrado` (los `borrador` no son reales todavía y los `anulado` se
/// cancelaron); fecha de referencia: `fecha_documento` (igual que el listado
/// de Gastos). Los gastos sin categoría asignada se agrupan como "Sin categoría".
pub fn calcular_informe_gastos(
    conn: &Connection,
    titular_id: Option<i64>,
    desde: Option<&str>,
    hasta: Option<&str>,
) -> Result<InformeGastos, AppError> {
    let resumen: InformeGastosResumen = conn.query_row(
        "SELECT COUNT(*),
                COALESCE(SUM(g.total), 0),
                COALESCE(SUM(COALESCE(pa.pagado, 0)), 0),
                COALESCE(SUM(g.total - COALESCE(pa.pagado, 0)), 0)
         FROM gasto g
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND (?1 IS NULL OR g.titular_id = ?1)
           AND (?2 IS NULL OR g.fecha_documento >= ?2)
           AND (?3 IS NULL OR g.fecha_documento <= ?3)",
        params![titular_id, desde, hasta],
        |r| Ok(InformeGastosResumen {
            num_gastos:      r.get(0)?,
            total_gastado:   r.get(1)?,
            total_pagado:    r.get(2)?,
            total_pendiente: r.get(3)?,
        }),
    )?;

    let mut stmt = conn.prepare(
        "SELECT c.id, COALESCE(c.nombre, 'Sin categoría'),
                COUNT(*),
                COALESCE(SUM(g.total), 0),
                COALESCE(SUM(COALESCE(pa.pagado, 0)), 0),
                COALESCE(SUM(g.total - COALESCE(pa.pagado, 0)), 0)
         FROM gasto g
         LEFT JOIN categoria c ON c.id = g.categoria_id
         LEFT JOIN (
           SELECT gasto_id, SUM(importe) AS pagado
           FROM pago_asignacion WHERE anulada = 0
           GROUP BY gasto_id
         ) pa ON pa.gasto_id = g.id
         WHERE g.estado = 'registrado'
           AND (?1 IS NULL OR g.titular_id = ?1)
           AND (?2 IS NULL OR g.fecha_documento >= ?2)
           AND (?3 IS NULL OR g.fecha_documento <= ?3)
         GROUP BY c.id
         ORDER BY SUM(g.total) DESC",
    )?;
    let por_categoria: Vec<InformeGastosCategoria> = stmt
        .query_map(params![titular_id, desde, hasta], |r| Ok(InformeGastosCategoria {
            categoria_id: r.get(0)?,
            nombre:       r.get(1)?,
            num_gastos:   r.get(2)?,
            total:        r.get(3)?,
            pagado:       r.get(4)?,
            pendiente:    r.get(5)?,
        }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(InformeGastos { resumen, por_categoria })
}

#[tauri::command]
pub fn informe_gastos(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    state: State<DbState>,
) -> Result<InformeGastos, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_informe_gastos(&conn, titular_id, desde.as_deref(), hasta.as_deref())
}

#[tauri::command]
pub fn exportar_informe_gastos_pdf(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let informe = calcular_informe_gastos(&conn, titular_id, desde.as_deref(), hasta.as_deref())?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_informe_gastos(
        &informe, titular_nombre.as_deref(), desde.as_deref(), hasta.as_deref(), &carpeta,
    )?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Rendimientos (IRPF) ──────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct InformeIrpfInmueble {
    pub inmueble_id:             Option<i64>, // None → fila "Sin inmueble asignado"
    pub codigo:                  String,
    pub direccion:               Option<String>,
    pub ingresos_integros:       i64,
    pub gastos_deducibles:       i64,
    pub rendimiento_neto_previo: i64,
}

#[derive(Debug, Serialize)]
pub struct InformeIrpfResumen {
    pub total_ingresos:           i64,
    pub total_gastos:             i64,
    pub total_rendimiento:        i64,
    pub retenciones_soportadas:   i64,
    pub gastos_sin_inmueble:      i64,
}

#[derive(Debug, Serialize)]
pub struct InformeIrpf {
    pub anio:         i64,
    pub resumen:      InformeIrpfResumen,
    pub por_inmueble: Vec<InformeIrpfInmueble>,
}

/// Base orientativa para la declaración de rendimientos del capital
/// inmobiliario (IRPF), por inmueble y para el año natural dado:
///
/// - **Ingresos íntegros** = base imponible facturada (sin IVA — el IVA no es
///   ingreso del arrendador, es un impuesto repercutido) de las facturas de
///   ese inmueble ya emitidas en el año, igual filtro de estados que el
///   informe de facturación.
/// - **Gastos deducibles** = suma de lo imputado a ese inmueble en
///   `gasto_imputacion` (un gasto puede repartirse entre varios inmuebles,
///   así que se usa el importe imputado, no el total del gasto) para gastos
///   `registrado` del año.
/// - Las retenciones practicadas en las facturas NO se restan de los
///   ingresos íntegros (son un pago a cuenta de la cuota del IRPF, no del
///   rendimiento) — se informan aparte en el resumen.
///
/// **No incluye** reducciones legales (p. ej. la de vivienda habitual del
/// art. 23 LIRPF), amortización del inmueble, ni gastos de financiación con
/// el límite legal sobre ingresos — todo eso requiere datos que esta app no
/// recoge (valor de adquisición, fecha de compra…) o depende de la
/// normativa vigente cada año. Es un punto de partida, no una declaración.
pub fn calcular_informe_irpf(
    conn: &Connection,
    titular_id: Option<i64>,
    anio: i64,
) -> Result<InformeIrpf, AppError> {
    let desde = format!("{:04}-01-01", anio);
    let hasta = format!("{:04}-12-31", anio);

    let mut ingresos: HashMap<i64, i64> = HashMap::new();
    {
        // Ingresos proporcionales por inmueble: para contratos con varios
        // inmuebles se reparte cada factura según el peso de cada inmueble.
        // `importe` es NULL cuando no hay reparto explícito (caso normal de
        // un solo inmueble, o varios sin configurar reparto) — ahí se reparte
        // a partes iguales, igual que hace la facturación real (ver V14 y
        // `validar_reparto` en contratos.rs). Sin este COALESCE, un contrato
        // con `importe` NULL sumaba un peso total NULL y aportaba 0 ingresos.
        let mut stmt = conn.prepare(&format!(
            "SELECT ci.inmueble_id,
                    COALESCE(CAST(SUM(
                        CAST(f.base_total AS REAL) * COALESCE(ci.importe, 1) / NULLIF(ci_sum.total, 0)
                    ) AS INTEGER), 0)
             FROM factura f
             JOIN contrato_inmueble ci ON ci.contrato_id = f.contrato_id
             JOIN (
                 SELECT contrato_id, SUM(COALESCE(importe, 1)) AS total
                 FROM contrato_inmueble GROUP BY contrato_id
             ) ci_sum ON ci_sum.contrato_id = f.contrato_id
             WHERE f.estado IN {}
               AND (?1 IS NULL OR f.titular_id = ?1)
               AND f.fecha_emision >= ?2 AND f.fecha_emision <= ?3
             GROUP BY ci.inmueble_id",
            ESTADOS_INCLUIDOS
        ))?;
        for fila in stmt.query_map(params![titular_id, desde, hasta], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (id, total) = fila?;
            ingresos.insert(id, total);
        }
    }

    let retenciones_soportadas: i64 = conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(f.retencion_total), 0)
             FROM factura f
             WHERE f.estado IN {}
               AND (?1 IS NULL OR f.titular_id = ?1)
               AND f.fecha_emision >= ?2 AND f.fecha_emision <= ?3",
            ESTADOS_INCLUIDOS
        ),
        params![titular_id, desde, hasta],
        |r| r.get(0),
    )?;

    let mut gastos: HashMap<i64, i64> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT gi.inmueble_id, COALESCE(SUM(gi.importe), 0)
             FROM gasto_imputacion gi
             JOIN gasto g ON g.id = gi.gasto_id
             WHERE g.estado = 'registrado'
               AND (?1 IS NULL OR g.titular_id = ?1)
               AND g.fecha_documento >= ?2 AND g.fecha_documento <= ?3
             GROUP BY gi.inmueble_id",
        )?;
        for fila in stmt.query_map(params![titular_id, desde, hasta], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (id, total) = fila?;
            gastos.insert(id, total);
        }
    }

    // Gastos sin ninguna imputación a un inmueble concreto (coste general del
    // titular): no se le pueden atribuir a ninguna propiedad, se informan
    // aparte en el resumen en vez de perderse silenciosamente.
    let gastos_sin_inmueble: i64 = conn.query_row(
        "SELECT COALESCE(SUM(g.total), 0)
         FROM gasto g
         WHERE g.estado = 'registrado'
           AND (?1 IS NULL OR g.titular_id = ?1)
           AND g.fecha_documento >= ?2 AND g.fecha_documento <= ?3
           AND NOT EXISTS (SELECT 1 FROM gasto_imputacion gi WHERE gi.gasto_id = g.id)",
        params![titular_id, desde, hasta],
        |r| r.get(0),
    )?;

    let mut ids: Vec<i64> = ingresos.keys().chain(gastos.keys()).copied().collect();
    ids.sort_unstable();
    ids.dedup();

    let mut por_inmueble = Vec::with_capacity(ids.len() + 1);
    let mut total_ingresos = 0i64;
    let mut total_gastos = 0i64;
    for id in ids {
        let (codigo, direccion): (String, Option<String>) = conn.query_row(
            "SELECT codigo, direccion FROM inmueble WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let ing = *ingresos.get(&id).unwrap_or(&0);
        let gas = *gastos.get(&id).unwrap_or(&0);
        total_ingresos += ing;
        total_gastos += gas;
        por_inmueble.push(InformeIrpfInmueble {
            inmueble_id: Some(id), codigo, direccion,
            ingresos_integros: ing, gastos_deducibles: gas,
            rendimiento_neto_previo: ing - gas,
        });
    }
    por_inmueble.sort_by(|a, b| b.ingresos_integros.cmp(&a.ingresos_integros));

    // Gastos sin inmueble asignado: van al final de la tabla, no solo como nota al pie
    if gastos_sin_inmueble > 0 {
        por_inmueble.push(InformeIrpfInmueble {
            inmueble_id: None,
            codigo:      "—".into(),
            direccion:   Some("Gastos generales sin inmueble asignado".into()),
            ingresos_integros:       0,
            gastos_deducibles:       gastos_sin_inmueble,
            rendimiento_neto_previo: -gastos_sin_inmueble,
        });
        total_gastos += gastos_sin_inmueble;
    }

    Ok(InformeIrpf {
        anio,
        resumen: InformeIrpfResumen {
            total_ingresos,
            total_gastos,
            total_rendimiento: total_ingresos - total_gastos,
            retenciones_soportadas,
            gastos_sin_inmueble,
        },
        por_inmueble,
    })
}

#[tauri::command]
pub fn informe_irpf(
    titular_id: Option<i64>,
    anio: i64,
    state: State<DbState>,
) -> Result<InformeIrpf, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_informe_irpf(&conn, titular_id, anio)
}

#[tauri::command]
pub fn exportar_informe_irpf_pdf(
    titular_id: Option<i64>,
    anio: i64,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let informe = calcular_informe_irpf(&conn, titular_id, anio)?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_informe_irpf(&informe, titular_nombre.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Ocupación y disponibilidad ───────────────────────────────────

#[derive(Debug, Serialize)]
pub struct InformeOcupacionInmueble {
    pub inmueble_id:              i64,
    pub codigo:                   String,
    pub direccion:                Option<String>,
    pub dias_ocupados:            i64,
    pub dias_vacios:              i64,
    pub tasa_ocupacion:           f64, // 0-100
    pub ingresos:                 i64, // céntimos, base facturada del período
    pub gastos:                   i64, // céntimos, imputados del período
    pub precio_adquisicion:       Option<i64>, // céntimos (compra + gastos de adquisición)
    pub rentabilidad_neta_anual:  Option<f64>, // %, None si no hay precio de adquisición registrado
    /// Ingresos/gastos de antes de dar de alta el inmueble en la app (ficha
    /// del inmueble). None si no se han registrado.
    pub historico_ingresos:       Option<i64>, // céntimos
    pub historico_gastos:         Option<i64>, // céntimos
    /// Rentabilidad TOTAL acumulada (histórico + período del informe) sobre
    /// el precio de adquisición — a diferencia de `rentabilidad_neta_anual`,
    /// no está anualizada, es el retorno acumulado hasta la fecha. Solo se
    /// calcula si hay histórico registrado (si no, sería indistinguible de
    /// limitarse al período, y ya se muestra con la anualizada).
    pub rentabilidad_acumulada_total: Option<f64>, // %
}

#[derive(Debug, Serialize)]
pub struct InformeOcupacionResumen {
    pub dias_periodo:        i64,
    pub tasa_ocupacion_media: f64, // 0-100, media simple entre inmuebles
    pub total_ingresos:      i64,
    pub total_gastos:        i64,
}

#[derive(Debug, Serialize)]
pub struct InformeOcupacion {
    pub desde:        String,
    pub hasta:        String,
    pub resumen:       InformeOcupacionResumen,
    pub por_inmueble:  Vec<InformeOcupacionInmueble>,
}

fn parse_fecha(s: &str) -> Option<NaiveDate> {
    let corte = s.get(0..10)?;
    NaiveDate::parse_from_str(corte, "%Y-%m-%d").ok()
}

/// Días del período [desde, hasta] (ambos inclusive) cubiertos por al menos
/// un contrato sobre ese inmueble. Fusiona intervalos solapados para no
/// contar dos veces un mismo día si hubiera contratos superpuestos. Se
/// excluyen los contratos `borrador`/`cancelado` (nunca llegaron a ocupar
/// nada de verdad); el resto (`activo`, `finalizado`, `resuelto`,
/// `pendiente_inicio`) sí cuenta si su rango de fechas solapa el período,
/// independientemente de cuál sea su estado ACTUAL — esto es un informe
/// retrospectivo, no el estado de hoy (eso ya lo da el Cuadro de mando).
fn dias_ocupados_inmueble(
    conn: &Connection,
    inmueble_id: i64,
    desde: NaiveDate,
    hasta: NaiveDate,
) -> Result<i64, AppError> {
    let desde_str = desde.format("%Y-%m-%d").to_string();
    let hasta_str = hasta.format("%Y-%m-%d").to_string();

    let mut stmt = conn.prepare(
        "SELECT ci.fecha_inicio, ci.fecha_fin
         FROM contrato_inmueble ci
         JOIN contrato c ON c.id = ci.contrato_id
         WHERE ci.inmueble_id = ?1
           AND c.estado NOT IN ('borrador', 'cancelado')
           AND ci.fecha_inicio <= ?3
           AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= ?2)",
    )?;
    let filas: Vec<(String, Option<String>)> = stmt
        .query_map(params![inmueble_id, desde_str, hasta_str], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut intervalos: Vec<(NaiveDate, NaiveDate)> = filas
        .into_iter()
        .filter_map(|(ini, fin)| {
            let ini = parse_fecha(&ini)?.max(desde);
            let fin = fin.and_then(|f| parse_fecha(&f)).unwrap_or(hasta).min(hasta);
            if ini <= fin { Some((ini, fin)) } else { None }
        })
        .collect();
    intervalos.sort();

    let mut total_dias: i64 = 0;
    let mut cursor: Option<NaiveDate> = None;
    for (ini, fin) in intervalos {
        let ini_efectivo = match cursor {
            Some(c) if c > ini => c,
            _ => ini,
        };
        if ini_efectivo > fin { continue; } // ya cubierto por un intervalo anterior
        total_dias += (fin - ini_efectivo).num_days() + 1;
        let siguiente = fin + chrono::Duration::days(1);
        cursor = Some(match cursor { Some(c) => c.max(siguiente), None => siguiente });
    }
    Ok(total_dias)
}

/// Tasa de ocupación, días vacíos y rentabilidad bruta/neta anualizada sobre
/// el precio de adquisición, por inmueble, para el período [desde, hasta].
/// Inmuebles archivados quedan fuera (ya no son cartera activa).
pub fn calcular_informe_ocupacion(
    conn: &Connection,
    titular_id: Option<i64>,
    desde: NaiveDate,
    hasta: NaiveDate,
) -> Result<InformeOcupacion, AppError> {
    let desde_str = desde.format("%Y-%m-%d").to_string();
    let hasta_str = hasta.format("%Y-%m-%d").to_string();
    let dias_periodo = (hasta - desde).num_days() + 1;

    let mut stmt_inm = conn.prepare(
        "SELECT i.id, i.codigo, i.direccion, i.historico_ingresos, i.historico_gastos
         FROM inmueble i
         WHERE i.archivado_en IS NULL
           AND (?1 IS NULL OR EXISTS (
             SELECT 1 FROM titularidad t
             WHERE t.inmueble_id = i.id AND t.fecha_fin IS NULL AND t.titular_id = ?1
           ))
         ORDER BY i.codigo",
    )?;
    let inmuebles: Vec<(i64, String, Option<String>, Option<i64>, Option<i64>)> = stmt_inm
        .query_map(params![titular_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut por_inmueble = Vec::with_capacity(inmuebles.len());
    let mut total_ingresos = 0i64;
    let mut total_gastos = 0i64;
    let mut suma_tasas = 0f64;

    for (id, codigo, direccion, historico_ingresos, historico_gastos) in inmuebles {
        let dias_ocupados = dias_ocupados_inmueble(conn, id, desde, hasta)?;
        let dias_vacios = (dias_periodo - dias_ocupados).max(0);
        let tasa_ocupacion = if dias_periodo > 0 { dias_ocupados as f64 / dias_periodo as f64 * 100.0 } else { 0.0 };

        // Ingresos proporcionales: para contratos con varios inmuebles, el
        // importe de cada factura se reparte según el peso de cada inmueble
        // en el contrato (contrato_inmueble.importe / suma total del contrato).
        // Para facturas sin contrato asociado se usa factura.inmueble_id directamente.
        let ingresos: i64 = conn.query_row(
            &format!(
                "SELECT COALESCE(CAST(SUM(
                     CAST(f.base_total AS REAL) * ci.importe / NULLIF(ci_sum.total, 0)
                 ) AS INTEGER), 0)
                 FROM factura f
                 JOIN contrato_inmueble ci
                     ON ci.contrato_id = f.contrato_id AND ci.inmueble_id = ?1
                 JOIN (
                     SELECT contrato_id, SUM(importe) AS total
                     FROM contrato_inmueble GROUP BY contrato_id
                 ) ci_sum ON ci_sum.contrato_id = f.contrato_id
                 WHERE f.estado IN {}
                   AND f.fecha_emision >= ?2 AND f.fecha_emision <= ?3",
                ESTADOS_INCLUIDOS
            ),
            params![id, desde_str, hasta_str],
            |r| r.get(0),
        )?;

        let gastos: i64 = conn.query_row(
            "SELECT COALESCE(SUM(gi.importe), 0)
             FROM gasto_imputacion gi
             JOIN gasto g ON g.id = gi.gasto_id
             WHERE gi.inmueble_id = ?1 AND g.estado = 'registrado'
               AND g.fecha_documento >= ?2 AND g.fecha_documento <= ?3",
            params![id, desde_str, hasta_str],
            |r| r.get(0),
        )?;

        let precio_adquisicion: Option<i64> = conn.query_row(
            "SELECT COALESCE(precio_adquisicion, 0) + COALESCE(gastos_adquisicion, 0)
             FROM titularidad WHERE inmueble_id = ?1 AND fecha_fin IS NULL",
            params![id],
            |r| r.get(0),
        ).ok().filter(|v| *v > 0);

        let rentabilidad_neta_anual = precio_adquisicion.map(|precio| {
            let neto_anualizado = (ingresos - gastos) as f64 / dias_periodo.max(1) as f64 * 365.0;
            neto_anualizado / precio as f64 * 100.0
        });

        // Solo se calcula si hay histórico registrado — si no, sería
        // idéntica a limitarse al período (sin anualizar), y no aporta nada
        // nuevo frente a `rentabilidad_neta_anual`.
        let rentabilidad_acumulada_total = if historico_ingresos.is_some() || historico_gastos.is_some() {
            precio_adquisicion.map(|precio| {
                let neto_total = historico_ingresos.unwrap_or(0) - historico_gastos.unwrap_or(0) + ingresos - gastos;
                neto_total as f64 / precio as f64 * 100.0
            })
        } else {
            None
        };

        total_ingresos += ingresos;
        total_gastos += gastos;
        suma_tasas += tasa_ocupacion;

        por_inmueble.push(InformeOcupacionInmueble {
            inmueble_id: id, codigo, direccion,
            dias_ocupados, dias_vacios, tasa_ocupacion,
            ingresos, gastos, precio_adquisicion, rentabilidad_neta_anual,
            historico_ingresos, historico_gastos, rentabilidad_acumulada_total,
        });
    }

    let tasa_ocupacion_media = if !por_inmueble.is_empty() { suma_tasas / por_inmueble.len() as f64 } else { 0.0 };

    Ok(InformeOcupacion {
        desde: desde_str,
        hasta: hasta_str,
        resumen: InformeOcupacionResumen { dias_periodo, tasa_ocupacion_media, total_ingresos, total_gastos },
        por_inmueble,
    })
}

#[tauri::command]
pub fn informe_ocupacion(
    titular_id: Option<i64>,
    desde: String,
    hasta: String,
    state: State<DbState>,
) -> Result<InformeOcupacion, AppError> {
    let desde = parse_fecha(&desde).ok_or("Fecha 'desde' no válida")?;
    let hasta = parse_fecha(&hasta).ok_or("Fecha 'hasta' no válida")?;
    if hasta < desde { return Err("El período no es válido: 'hasta' es anterior a 'desde'".into()); }
    let conn = state.0.lock().unwrap();
    calcular_informe_ocupacion(&conn, titular_id, desde, hasta)
}

#[tauri::command]
pub fn exportar_informe_ocupacion_pdf(
    titular_id: Option<i64>,
    desde: String,
    hasta: String,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let desde_f = parse_fecha(&desde).ok_or("Fecha 'desde' no válida")?;
    let hasta_f = parse_fecha(&hasta).ok_or("Fecha 'hasta' no válida")?;
    if hasta_f < desde_f { return Err("El período no es válido: 'hasta' es anterior a 'desde'".into()); }

    let conn = state.0.lock().unwrap();
    let informe = calcular_informe_ocupacion(&conn, titular_id, desde_f, hasta_f)?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_informe_ocupacion(&informe, titular_nombre.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Revisiones de renta ──────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct InformeRevisionItem {
    pub revision_id:         i64,
    pub contrato_id:         i64,
    pub contrato_codigo:     String,
    pub inmueble_codigo:     Option<String>,
    pub inmueble_direccion:  Option<String>,
    pub arrendatario_nombre: Option<String>,
    pub fecha_efecto:        String,
    pub indice_referencia:   Option<String>,
    pub importe_anterior:    Option<i64>, // céntimos
    pub importe_nuevo:       i64,         // céntimos
    pub variacion_pct:       Option<f64>, // null si no se conoce el importe anterior
}

#[derive(Debug, Serialize)]
pub struct InformeRevisionesResumen {
    pub num_revisiones:      i64,
    pub variacion_media_pct: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct InformeRevisiones {
    pub resumen:     InformeRevisionesResumen,
    pub revisiones:  Vec<InformeRevisionItem>,
}

/// Historial de revisiones de renta ya CONFIRMADAS (las pendientes o
/// descartadas no son un cambio real todavía), con el importe anterior para
/// poder comparar — mismo criterio de "renta vigente justo antes" que usa
/// `revisiones.rs` al listar por contrato.
pub fn calcular_informe_revisiones(
    conn: &Connection,
    titular_id: Option<i64>,
    desde: Option<&str>,
    hasta: Option<&str>,
) -> Result<InformeRevisiones, AppError> {
    let mut stmt = conn.prepare(
        "SELECT r.id, r.contrato_id, c.codigo,
                i.codigo, i.direccion,
                (SELECT a.nombre FROM contrato_participante cp
                 JOIN arrendatario a ON a.id = cp.arrendatario_id
                 WHERE cp.contrato_id = c.id AND cp.fecha_hasta IS NULL
                 ORDER BY cp.id LIMIT 1),
                cc.fecha_efecto, r.indice_referencia, r.importe_confirmado, i.id
         FROM revision_renta r
         JOIN contrato c ON c.id = r.contrato_id
         JOIN contrato_condicion cc ON cc.id = r.condicion_id
         LEFT JOIN contrato_inmueble ci ON ci.contrato_id = c.id AND ci.es_principal = 1
         LEFT JOIN inmueble i ON i.id = ci.inmueble_id
         WHERE r.estado = 'confirmada'
           AND (?1 IS NULL OR cc.fecha_efecto >= ?1)
           AND (?2 IS NULL OR cc.fecha_efecto <= ?2)
           AND (?3 IS NULL OR EXISTS (
             SELECT 1 FROM titularidad t WHERE t.inmueble_id = i.id AND t.fecha_fin IS NULL AND t.titular_id = ?3
           ))
         ORDER BY cc.fecha_efecto DESC",
    )?;

    #[allow(clippy::type_complexity)]
    let filas: Vec<(i64, i64, String, Option<String>, Option<String>, Option<String>, String, Option<String>, Option<i64>, Option<i64>)> = stmt
        .query_map(params![desde, hasta, titular_id], |r| Ok((
            r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?,
        )))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut revisiones = Vec::with_capacity(filas.len());
    let mut suma_pct = 0f64;
    let mut num_con_pct = 0i64;

    for (revision_id, contrato_id, contrato_codigo, inmueble_codigo, inmueble_direccion,
         arrendatario_nombre, fecha_efecto, indice_referencia, importe_nuevo_opt, _inmueble_id) in filas {
        let importe_nuevo = importe_nuevo_opt.unwrap_or(0);
        let importe_anterior: Option<i64> = conn.query_row(
            "SELECT importe FROM contrato_condicion
             WHERE contrato_id = ?1 AND concepto = 'renta' AND fecha_efecto < ?2
             ORDER BY fecha_efecto DESC LIMIT 1",
            params![contrato_id, fecha_efecto],
            |r| r.get(0),
        ).ok();

        let variacion_pct = importe_anterior.filter(|a| *a > 0).map(|a| {
            (importe_nuevo - a) as f64 / a as f64 * 100.0
        });
        if let Some(pct) = variacion_pct { suma_pct += pct; num_con_pct += 1; }

        revisiones.push(InformeRevisionItem {
            revision_id, contrato_id, contrato_codigo, inmueble_codigo, inmueble_direccion,
            arrendatario_nombre, fecha_efecto, indice_referencia,
            importe_anterior, importe_nuevo, variacion_pct,
        });
    }

    let variacion_media_pct = if num_con_pct > 0 { Some(suma_pct / num_con_pct as f64) } else { None };

    Ok(InformeRevisiones {
        resumen: InformeRevisionesResumen { num_revisiones: revisiones.len() as i64, variacion_media_pct },
        revisiones,
    })
}

#[tauri::command]
pub fn informe_revisiones(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    state: State<DbState>,
) -> Result<InformeRevisiones, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_informe_revisiones(&conn, titular_id, desde.as_deref(), hasta.as_deref())
}

#[tauri::command]
pub fn exportar_informe_revisiones_pdf(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let informe = calcular_informe_revisiones(&conn, titular_id, desde.as_deref(), hasta.as_deref())?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_informe_revisiones(
        &informe, titular_nombre.as_deref(), desde.as_deref(), hasta.as_deref(), &carpeta,
    )?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

#[tauri::command]
pub fn exportar_informe_facturacion_pdf(
    titular_id: Option<i64>,
    desde: Option<String>,
    hasta: Option<String>,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let informe = calcular_informe_facturacion(&conn, titular_id, desde.as_deref(), hasta.as_deref())?;

    let titular_nombre: Option<String> = match titular_id {
        Some(tid) => conn.query_row(
            "SELECT nombre FROM titular WHERE id = ?1", params![tid], |r| r.get(0),
        ).ok(),
        None => None,
    };

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_informe_facturacion(
        &informe, titular_nombre.as_deref(), desde.as_deref(), hasta.as_deref(), &carpeta,
    )?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Modelo 303 (liquidación trimestral de IVA) ──────────────────
//
// Orientativo: régimen general, devengo (no criterio de caja). Desglosa el
// IVA devengado (ventas) y el deducible (compras) por tipo impositivo, y
// calcula el resultado del trimestre arrastrando la compensación de
// resultados negativos de trimestres anteriores del mismo ejercicio
// (art. 99 LIVA). No aplica prorrata automáticamente ni distingue bienes
// de inversión: usa el % deducible ya marcado en cada gasto
// (gasto.iva_deducible frente a su cuota de IVA total).

#[derive(Debug, Serialize, Clone)]
pub struct Modelo303Linea {
    pub codigo:   String,
    pub fecha:    String,
    pub concepto: Option<String>,
    pub base:     i64, // céntimos
    pub cuota:    i64, // céntimos
}

#[derive(Debug, Serialize, Clone)]
pub struct Modelo303Tipo {
    pub tipo_iva: i64, // centésimas de % (2100 = 21 %)
    pub base:     i64, // céntimos
    pub cuota:    i64, // céntimos
    pub lineas:   Vec<Modelo303Linea>,
}

#[derive(Debug, Serialize)]
pub struct Modelo303 {
    pub anio:      i64,
    pub trimestre: i64,
    pub desde:     String,
    pub hasta:     String,

    pub devengado_por_tipo: Vec<Modelo303Tipo>,
    pub deducible_por_tipo: Vec<Modelo303Tipo>,

    pub base_exenta_no_sujeta:  i64, // informativo: ventas exentas/no sujetas, sin cuota
    pub cuota_iva_no_deducible: i64, // informativo: IVA soportado excluido de la liquidación

    pub total_base_devengada:  i64,
    pub total_cuota_devengada: i64,
    pub total_base_deducible:  i64,
    pub total_cuota_deducible: i64,

    pub resultado_periodo:               i64, // devengado − deducible, solo de este trimestre
    pub compensacion_periodos_anteriores: i64, // crédito de trimestres previos aplicado aquí
    pub resultado_liquidacion:            i64, // a ingresar (+) o a compensar/devolver (−)
    pub credito_pendiente_siguiente:      i64, // saldo negativo que queda por compensar más adelante
}

struct PeriodoIva {
    devengado_por_tipo:     Vec<Modelo303Tipo>,
    deducible_por_tipo:     Vec<Modelo303Tipo>,
    base_exenta_no_sujeta:  i64,
    cuota_iva_no_deducible: i64,
    total_base_devengada:   i64,
    total_cuota_devengada:  i64,
    total_base_deducible:   i64,
    total_cuota_deducible:  i64,
}

/// Primer y último día del trimestre natural `trimestre` (1-4) de `anio`.
fn rango_trimestre(anio: i64, trimestre: i64) -> (String, String) {
    let (mes_ini, mes_fin, dia_fin) = match trimestre {
        1 => (1, 3, 31),
        2 => (4, 6, 30),
        3 => (7, 9, 30),
        _ => (10, 12, 31),
    };
    (format!("{anio:04}-{mes_ini:02}-01"), format!("{anio:04}-{mes_fin:02}-{dia_fin:02}"))
}

fn calcular_periodo_iva(conn: &Connection, titular_id: i64, desde: &str, hasta: &str) -> rusqlite::Result<PeriodoIva> {
    // IVA devengado: líneas de las facturas emitidas en el período (se excluyen borradores y
    // anuladas; las rectificativas sí entran, con sus importes en negativo, igual que en el
    // resto de informes — ver ESTADOS_INCLUIDOS).
    let mut stmt = conn.prepare(&format!(
        "SELECT fl.tipo_iva, fl.calificacion_iva, SUM(fl.base), SUM(fl.cuota_iva)
         FROM factura_linea fl
         JOIN factura f ON f.id = fl.factura_id
         WHERE f.titular_id = ?1 AND f.estado IN {}
           AND f.fecha_emision >= ?2 AND f.fecha_emision <= ?3
         GROUP BY fl.tipo_iva, fl.calificacion_iva",
        ESTADOS_INCLUIDOS
    ))?;
    let mut devengado: HashMap<i64, (i64, i64)> = HashMap::new();
    let mut base_exenta_no_sujeta = 0i64;
    let filas = stmt.query_map(params![titular_id, desde, hasta], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?))
    })?;
    for fila in filas {
        let (tipo_iva, calificacion, base, cuota) = fila?;
        if calificacion == "gravada" {
            let e = devengado.entry(tipo_iva).or_insert((0, 0));
            e.0 += base;
            e.1 += cuota;
        } else {
            base_exenta_no_sujeta += base;
        }
    }

    // IVA deducible: líneas de gasto registradas (no borrador/anulado) con fecha de documento
    // en el período, prorrateadas según el % deducible marcado en cada gasto.
    let mut stmt2 = conn.prepare(
        "SELECT gl.tipo_iva, gl.base, gl.cuota_iva, g.iva_deducible, g.cuota_iva
         FROM gasto_linea gl
         JOIN gasto g ON g.id = gl.gasto_id
         WHERE g.titular_id = ?1 AND g.estado = 'registrado'
           AND g.fecha_documento >= ?2 AND g.fecha_documento <= ?3",
    )?;
    let mut deducible: HashMap<i64, (i64, i64)> = HashMap::new();
    let mut cuota_bruta_gastos = 0i64;
    let filas2 = stmt2.query_map(params![titular_id, desde, hasta], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?))
    })?;
    for fila in filas2 {
        let (tipo_iva, base, cuota_linea, iva_deducible_cab, cuota_iva_cab) = fila?;
        cuota_bruta_gastos += cuota_linea;
        let ratio = if cuota_iva_cab > 0 { iva_deducible_cab as f64 / cuota_iva_cab as f64 } else { 1.0 };
        let cuota_ded = (cuota_linea as f64 * ratio).round() as i64;
        let base_ded  = (base as f64 * ratio).round() as i64;
        let e = deducible.entry(tipo_iva).or_insert((0, 0));
        e.0 += base_ded;
        e.1 += cuota_ded;
    }

    let mut devengado_por_tipo: Vec<Modelo303Tipo> = devengado.into_iter()
        .map(|(tipo_iva, (base, cuota))| Modelo303Tipo { tipo_iva, base, cuota, lineas: vec![] })
        .collect();
    devengado_por_tipo.sort_by_key(|t| t.tipo_iva);

    // Detalle de facturas por tipo de IVA (devengado)
    for tipo in &mut devengado_por_tipo {
        let mut s = conn.prepare(&format!(
            "SELECT f.codigo, COALESCE(f.fecha_emision,''), \
             COALESCE(i.nombre, i.codigo, f.codigo, '—'), \
             SUM(fl.base), SUM(fl.cuota_iva) \
             FROM factura_linea fl \
             JOIN factura f ON f.id = fl.factura_id \
             LEFT JOIN inmueble i ON i.id = f.inmueble_id \
             WHERE f.titular_id = ?1 AND f.estado IN {} \
               AND f.fecha_emision >= ?2 AND f.fecha_emision <= ?3 \
               AND fl.tipo_iva = ?4 AND fl.calificacion_iva = 'gravada' \
             GROUP BY f.id ORDER BY f.fecha_emision, f.id",
            ESTADOS_INCLUIDOS
        ))?;
        tipo.lineas = s.query_map(params![titular_id, desde, hasta, tipo.tipo_iva], |r| {
            Ok(Modelo303Linea { codigo: r.get(0)?, fecha: r.get(1)?, concepto: r.get(2)?, base: r.get(3)?, cuota: r.get(4)? })
        })?.collect::<rusqlite::Result<Vec<_>>>()?;
    }

    let mut deducible_por_tipo: Vec<Modelo303Tipo> = deducible.into_iter()
        .map(|(tipo_iva, (base, cuota))| Modelo303Tipo { tipo_iva, base, cuota, lineas: vec![] })
        .collect();
    deducible_por_tipo.sort_by_key(|t| t.tipo_iva);

    // Detalle de gastos por tipo de IVA (deducible)
    for tipo in &mut deducible_por_tipo {
        let mut s = conn.prepare(
            "SELECT g.codigo, COALESCE(g.fecha_documento,''), COALESCE(p.nombre, g.descripcion, '—'), \
             CAST(ROUND(SUM(gl.base) * CASE WHEN g.cuota_iva > 0 THEN CAST(g.iva_deducible AS REAL) / g.cuota_iva ELSE 1.0 END) AS INTEGER), \
             CAST(ROUND(SUM(gl.cuota_iva) * CASE WHEN g.cuota_iva > 0 THEN CAST(g.iva_deducible AS REAL) / g.cuota_iva ELSE 1.0 END) AS INTEGER) \
             FROM gasto_linea gl \
             JOIN gasto g ON g.id = gl.gasto_id \
             LEFT JOIN proveedor p ON p.id = g.proveedor_id \
             WHERE g.titular_id = ?1 AND g.estado = 'registrado' \
               AND g.fecha_documento >= ?2 AND g.fecha_documento <= ?3 \
               AND gl.tipo_iva = ?4 \
             GROUP BY g.id ORDER BY g.fecha_documento, g.id"
        )?;
        tipo.lineas = s.query_map(params![titular_id, desde, hasta, tipo.tipo_iva], |r| {
            Ok(Modelo303Linea { codigo: r.get(0)?, fecha: r.get(1)?, concepto: r.get(2)?, base: r.get(3)?, cuota: r.get(4)? })
        })?.collect::<rusqlite::Result<Vec<_>>>()?;
    }

    let total_base_devengada:  i64 = devengado_por_tipo.iter().map(|t| t.base).sum();
    let total_cuota_devengada: i64 = devengado_por_tipo.iter().map(|t| t.cuota).sum();
    let total_base_deducible:  i64 = deducible_por_tipo.iter().map(|t| t.base).sum();
    let total_cuota_deducible: i64 = deducible_por_tipo.iter().map(|t| t.cuota).sum();

    Ok(PeriodoIva {
        devengado_por_tipo,
        deducible_por_tipo,
        base_exenta_no_sujeta,
        cuota_iva_no_deducible: cuota_bruta_gastos - total_cuota_deducible,
        total_base_devengada,
        total_cuota_devengada,
        total_base_deducible,
        total_cuota_deducible,
    })
}

pub fn calcular_modelo_303(conn: &Connection, titular_id: i64, anio: i64, trimestre: i64) -> Result<Modelo303, AppError> {
    if !(1..=4).contains(&trimestre) {
        return Err(AppError { codigo: "TRIMESTRE_INVALIDO".into(), mensaje: "El trimestre debe ser 1, 2, 3 o 4.".into() });
    }

    // Compensación de resultados negativos entre trimestres del mismo ejercicio (art. 99 LIVA):
    // se recalculan todos los trimestres anteriores del año para arrastrar el crédito pendiente
    // hasta el trimestre solicitado.
    let mut credito_pendiente = 0i64;
    let mut periodo_actual: Option<PeriodoIva> = None;
    let mut resultado_periodo_actual = 0i64;
    let mut compensacion_aplicada_actual = 0i64;

    for t in 1..=trimestre {
        let (desde, hasta) = rango_trimestre(anio, t);
        let periodo = calcular_periodo_iva(conn, titular_id, &desde, &hasta)?;
        let resultado_periodo = periodo.total_cuota_devengada - periodo.total_cuota_deducible;
        let compensacion_aplicada = if resultado_periodo > 0 { resultado_periodo.min(credito_pendiente) } else { 0 };
        let resultado_liquidacion = resultado_periodo - compensacion_aplicada;
        credito_pendiente = if resultado_liquidacion < 0 {
            credito_pendiente - compensacion_aplicada - resultado_liquidacion
        } else {
            credito_pendiente - compensacion_aplicada
        };
        if t == trimestre {
            resultado_periodo_actual = resultado_periodo;
            compensacion_aplicada_actual = compensacion_aplicada;
            periodo_actual = Some(periodo);
        }
    }

    let periodo = periodo_actual.unwrap();
    let (desde, hasta) = rango_trimestre(anio, trimestre);
    let resultado_liquidacion = resultado_periodo_actual - compensacion_aplicada_actual;

    Ok(Modelo303 {
        anio, trimestre, desde, hasta,
        devengado_por_tipo: periodo.devengado_por_tipo,
        deducible_por_tipo: periodo.deducible_por_tipo,
        base_exenta_no_sujeta: periodo.base_exenta_no_sujeta,
        cuota_iva_no_deducible: periodo.cuota_iva_no_deducible,
        total_base_devengada: periodo.total_base_devengada,
        total_cuota_devengada: periodo.total_cuota_devengada,
        total_base_deducible: periodo.total_base_deducible,
        total_cuota_deducible: periodo.total_cuota_deducible,
        resultado_periodo: resultado_periodo_actual,
        compensacion_periodos_anteriores: compensacion_aplicada_actual,
        resultado_liquidacion,
        credito_pendiente_siguiente: credito_pendiente,
    })
}

#[tauri::command]
pub fn informe_modelo_303(
    titular_id: i64,
    anio: i64,
    trimestre: i64,
    state: State<DbState>,
) -> Result<Modelo303, AppError> {
    let conn = state.0.lock().unwrap();
    calcular_modelo_303(&conn, titular_id, anio, trimestre)
}
