/// Comandos básicos de facturación, cobros y gastos (lista + registro rápido)
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::db::DbState;
use crate::error::AppError;

/// "Alquiler correspondiente al inmueble ubicado en <dirección>, <municipio>",
/// omitiendo las partes ausentes — usado como descripción por defecto de la
/// línea de renta, para que identifique el inmueble en vez de decir solo
/// "Renta mensual".
fn descripcion_alquiler(direccion: &Option<String>, municipio: &Option<String>) -> String {
    let dir = direccion.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let ciu = municipio.as_deref().map(str::trim).filter(|s| !s.is_empty());
    match (dir, ciu) {
        (Some(d), Some(c)) => format!("Alquiler correspondiente al inmueble ubicado en {d}, {c}"),
        (Some(d), None)    => format!("Alquiler correspondiente al inmueble ubicado en {d}"),
        (None, Some(c))    => format!("Alquiler correspondiente al inmueble ubicado en {c}"),
        (None, None)       => "Alquiler correspondiente al inmueble arrendado".to_string(),
    }
}

/// Huella SHA-256 (hex) de los datos congelados de una factura: cabecera +
/// líneas, en un formato canónico y determinista. Pensada para poder
/// demostrar después que el registro no se ha modificado — si cambia
/// cualquier dato, el hash recalculado deja de coincidir con el guardado
/// al emitir. No depende de si la fila sigue existiendo en otras tablas:
/// solo de los valores propios de `factura`/`factura_linea`.
fn calcular_hash_factura(conn: &Connection, factura_id: i64) -> rusqlite::Result<String> {
    use sha2::{Digest, Sha256};

    let (numero_completo, fecha_emision, periodo_desde, periodo_hasta,
         titular_id, contrato_id, base_total, cuota_iva_total, retencion_total, total): (
        Option<String>, Option<String>, Option<String>, Option<String>,
        i64, Option<i64>, i64, i64, i64, i64,
    ) = conn.query_row(
        "SELECT numero_completo, fecha_emision, periodo_desde, periodo_hasta,
                titular_id, contrato_id, base_total, cuota_iva_total, retencion_total, total
         FROM factura WHERE id = ?1",
        params![factura_id],
        |row| Ok((
            row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?,
            row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?,
        )),
    )?;

    let mut canon = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
        numero_completo.unwrap_or_default(), fecha_emision.unwrap_or_default(),
        periodo_desde.unwrap_or_default(), periodo_hasta.unwrap_or_default(),
        titular_id, contrato_id.map(|v| v.to_string()).unwrap_or_default(),
        base_total, cuota_iva_total, retencion_total, total,
    );

    let mut stmt = conn.prepare(
        "SELECT orden, concepto, descripcion, base, tipo_iva, cuota_iva, tipo_retencion, cuota_retencion
         FROM factura_linea WHERE factura_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(i64, String, Option<String>, i64, i64, i64, i64, i64)> = stmt
        .query_map(params![factura_id], |row| Ok((
            row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?,
        )))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (orden, concepto, descripcion, base, tipo_iva, cuota_iva, tipo_ret, cuota_ret) in lineas {
        canon.push_str(&format!(
            "||{}|{}|{}|{}|{}|{}|{}|{}",
            orden, concepto, descripcion.unwrap_or_default(), base, tipo_iva, cuota_iva, tipo_ret, cuota_ret,
        ));
    }

    let mut hasher = Sha256::new();
    hasher.update(canon.as_bytes());
    Ok(format!("{:x}", hasher.finalize()))
}

// ── Recálculo de estados derivados de asignaciones ────────────
// El estado de cobro/pago/factura se calcula a partir de sus asignaciones
// vigentes (salvo 'anulado'/'anulada', que son estados manuales). Ver
// modelo de datos: "Lo pendiente de una factura no se guarda: se calcula
// como total menos asignaciones vigentes."

fn recalcular_estado_cobro(conn: &Connection, cobro_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE cobro SET estado = CASE
             WHEN estado = 'anulado' THEN estado
             WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE cobro_id=?1 AND anulada=0) <= 0 THEN 'sin_asignar'
             WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE cobro_id=?1 AND anulada=0) < importe THEN 'parcial'
             ELSE 'asignado'
         END,
         modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![cobro_id],
    )?;
    Ok(())
}

fn recalcular_estado_factura(conn: &Connection, factura_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE factura SET estado = CASE
             WHEN estado IN ('borrador','rectificada','anulada') THEN estado
             WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id=?1 AND anulada=0) <= 0 THEN 'emitida'
             WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id=?1 AND anulada=0) < total THEN 'cobro_parcial'
             ELSE 'cobrada'
         END,
         modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![factura_id],
    )?;
    Ok(())
}

fn recalcular_totales_factura(conn: &Connection, factura_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE factura SET
             base_total      = (SELECT COALESCE(SUM(base),0) FROM factura_linea WHERE factura_id = ?1),
             cuota_iva_total  = (SELECT COALESCE(SUM(cuota_iva),0) FROM factura_linea WHERE factura_id = ?1),
             retencion_total  = (SELECT COALESCE(SUM(cuota_retencion),0) FROM factura_linea WHERE factura_id = ?1),
             total            = (SELECT COALESCE(SUM(base),0) + COALESCE(SUM(cuota_iva),0) - COALESCE(SUM(cuota_retencion),0)
                                  FROM factura_linea WHERE factura_id = ?1),
             modificado_en    = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![factura_id],
    )?;
    Ok(())
}

fn recalcular_estado_pago(conn: &Connection, pago_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE pago SET estado = CASE
             WHEN estado = 'anulado' THEN estado
             WHEN (SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE pago_id=?1 AND anulada=0) <= 0 THEN 'sin_asignar'
             WHEN (SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE pago_id=?1 AND anulada=0) < importe THEN 'parcial'
             ELSE 'asignado'
         END,
         modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![pago_id],
    )?;
    Ok(())
}

// ── Facturación ──────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct FacturaListItem {
    pub id:              i64,
    pub codigo:          String,
    pub numero_completo: Option<String>,
    pub estado:          String,
    pub fecha_emision:   Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub periodo_desde:   Option<String>,
    pub periodo_hasta:   Option<String>,
    pub total:           i64,
    pub pendiente:       i64,
    pub arrendatario_id:     Option<i64>,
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
               f.fecha_emision, f.fecha_vencimiento,
               f.periodo_desde, f.periodo_hasta, f.total,
               f.total - COALESCE((
                 SELECT SUM(ca.importe) FROM cobro_asignacion ca
                 WHERE ca.factura_id = f.id AND ca.anulada = 0
               ), 0) AS pendiente,
               a.id,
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
        periodo_desde:       row.get(6)?,
        periodo_hasta:       row.get(7)?,
        total:               row.get(8)?,
        pendiente:           row.get(9)?,
        arrendatario_id:     row.get(10)?,
        arrendatario_nombre: row.get(11)?,
        inmueble_direccion:  row.get(12)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

// ── Facturación: generar factura desde un contrato ────────────

#[derive(Debug, Serialize)]
pub struct FacturaBorrador {
    pub id:             i64,
    pub codigo:         String,
    pub estado:         String,
    pub periodo_desde:  Option<String>,
    pub periodo_hasta:  Option<String>,
    pub total:          i64,
}

#[tauri::command]
pub fn crear_borrador_factura(
    contrato_id: i64,
    periodo_desde: String,
    periodo_hasta: String,
    state: State<DbState>,
) -> Result<FacturaBorrador, AppError> {
    let conn = state.0.lock().unwrap();

    let (inmueble_id, iva_defecto, retencion_defecto): (i64, i64, i64) = conn.query_row(
        "SELECT ci.inmueble_id, c.iva_defecto, c.retencion_defecto
         FROM contrato c
         JOIN contrato_inmueble ci ON ci.contrato_id = c.id AND ci.es_principal = 1
         WHERE c.id = ?1",
        params![contrato_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).map_err(|_| AppError {
        codigo:  "SIN_INMUEBLE".into(),
        mensaje: "El contrato no tiene un inmueble principal asignado.".into(),
    })?;

    // Todos los inmuebles del contrato (principal primero), para generar una
    // línea de renta por cada uno cuando hay más de uno (garaje, trastero…),
    // en vez de una sola línea combinada.
    let mut stmt_inm = conn.prepare(
        "SELECT i.direccion, i.municipio, ci.importe FROM contrato_inmueble ci
         JOIN inmueble i ON i.id = ci.inmueble_id
         WHERE ci.contrato_id = ?1
         ORDER BY ci.es_principal DESC, ci.id ASC",
    )?;
    let inmuebles_contrato: Vec<(Option<String>, Option<String>, Option<i64>)> = stmt_inm
        .query_map(params![contrato_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(stmt_inm);
    if inmuebles_contrato.is_empty() {
        return Err(AppError {
            codigo:  "SIN_INMUEBLE".into(),
            mensaje: "El contrato no tiene ningún inmueble asignado.".into(),
        });
    }

    let titular_id: i64 = conn.query_row(
        "SELECT titular_id FROM titularidad WHERE inmueble_id = ?1 AND fecha_fin IS NULL",
        params![inmueble_id],
        |row| row.get(0),
    ).map_err(|_| AppError {
        codigo:  "SIN_TITULAR".into(),
        mensaje: "El inmueble del contrato no tiene un titular vigente.".into(),
    })?;

    let (condicion_id, importe): (i64, i64) = conn.query_row(
        "SELECT id, importe FROM contrato_condicion
         WHERE contrato_id = ?1 AND concepto = 'renta' AND fecha_efecto <= ?2
         ORDER BY fecha_efecto DESC LIMIT 1",
        params![contrato_id, periodo_desde],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).map_err(|_| AppError {
        codigo:  "SIN_RENTA".into(),
        mensaje: "El contrato no tiene una renta configurada para ese período.".into(),
    })?;

    let ya_existe: bool = conn.query_row(
        "SELECT COUNT(*) > 0 FROM factura
         WHERE contrato_id = ?1 AND periodo_desde = ?2 AND periodo_hasta = ?3 AND estado != 'anulada'",
        params![contrato_id, periodo_desde, periodo_hasta],
        |row| row.get(0),
    )?;
    if ya_existe {
        return Err(AppError {
            codigo:  "YA_FACTURADO".into(),
            mensaje: "Ya existe una factura para ese período en este contrato.".into(),
        });
    }

    let base      = (importe + 5) / 10; // milcéntimos → céntimos (redondeo)
    let cuota_iva = (base * iva_defecto + 5000) / 10_000; // redondeo al céntimo más cercano
    let cuota_ret = (base * retencion_defecto + 5000) / 10_000;
    let total     = base + cuota_iva - cuota_ret;

    let codigo = crate::db::siguiente_codigo(&conn, "FAC", "factura")?;

    conn.execute(
        "INSERT INTO factura (codigo, titular_id, contrato_id, inmueble_id,
             periodo_desde, periodo_hasta, fecha_vencimiento, estado,
             base_total, cuota_iva_total, retencion_total, total)
         VALUES (?1,?2,?3,?4,?5,?6, NULL, 'borrador', ?7,?8,?9,?10)",
        params![
            codigo, titular_id, contrato_id, inmueble_id,
            periodo_desde, periodo_hasta,
            base, cuota_iva, cuota_ret, total,
        ],
    )?;
    let factura_id = conn.last_insert_rowid();

    // Una línea de renta por cada inmueble del contrato. Si el contrato tiene
    // un reparto explícito (configurado en su ficha porque no son inmuebles
    // equivalentes), se usa tal cual; si no, se reparte el total a partes
    // iguales como respaldo — ajustable igualmente desde el borrador.
    let n = inmuebles_contrato.len().max(1) as i64;
    let reparto_explicito = inmuebles_contrato.iter().all(|(_, _, importe)| importe.is_some());
    let base_entre_todos = base / n;
    let resto = base - base_entre_todos * n;
    for (idx, (direccion, municipio, importe_fila)) in inmuebles_contrato.iter().enumerate() {
        let base_linea = if reparto_explicito {
            (importe_fila.unwrap() + 5) / 10 // milcéntimos → céntimos
        } else {
            base_entre_todos + if (idx as i64) < resto { 1 } else { 0 }
        };
        let cuota_iva_linea = (base_linea * iva_defecto + 5000) / 10_000;
        let cuota_ret_linea = (base_linea * retencion_defecto + 5000) / 10_000;
        let descripcion = descripcion_alquiler(direccion, municipio);
        conn.execute(
            "INSERT INTO factura_linea (factura_id, orden, concepto, descripcion,
                 periodo_desde, periodo_hasta, cantidad, precio_unitario, base,
                 tipo_iva, cuota_iva, tipo_retencion, cuota_retencion, condicion_id)
             VALUES (?1,?2,'renta',?3,?4,?5,100,?6,?6,?7,?8,?9,?10,?11)",
            params![
                factura_id, (idx as i64) + 1, descripcion, periodo_desde, periodo_hasta, base_linea,
                iva_defecto, cuota_iva_linea, retencion_defecto, cuota_ret_linea, condicion_id,
            ],
        )?;
    }

    let mut stmt = conn.prepare(
        "SELECT arrendatario_id, porcentaje FROM contrato_participante
         WHERE contrato_id = ?1 AND fecha_hasta IS NULL AND recibe_factura = 1",
    )?;
    let destinatarios: Vec<(i64, i64)> = stmt
        .query_map(params![contrato_id], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(stmt);
    for (arrendatario_id, porcentaje) in destinatarios {
        let nombre: String = conn.query_row(
            "SELECT nombre FROM arrendatario WHERE id = ?1", params![arrendatario_id], |row| row.get(0),
        )?;
        conn.execute(
            "INSERT INTO factura_destinatario (factura_id, arrendatario_id, porcentaje, snapshot_datos)
             VALUES (?1,?2,?3,?4)",
            params![factura_id, arrendatario_id, porcentaje, format!("{{\"nombre\":{:?}}}", nombre)],
        )?;
    }

    Ok(FacturaBorrador {
        id:            factura_id,
        codigo,
        estado:        "borrador".into(),
        periodo_desde: Some(periodo_desde),
        periodo_hasta: Some(periodo_hasta),
        total,
    })
}

/// Código de la cuenta de Clientes a usar para una factura: la que tenga
/// configurada (para este titular) el primer arrendatario destinatario de
/// la factura, o "430" (la genérica del plan de cuentas) si no hay ninguna
/// configurada o la factura no tiene destinatarios.
fn codigo_cuenta_cliente(conn: &Connection, titular_id: i64, factura_id: i64) -> rusqlite::Result<String> {
    let arrendatario_id: Option<i64> = conn.query_row(
        "SELECT arrendatario_id FROM factura_destinatario WHERE factura_id = ?1 ORDER BY id LIMIT 1",
        params![factura_id], |r| r.get(0),
    ).ok();
    let cuenta_id = arrendatario_id.and_then(|aid| crate::commands::arrendatarios::resolver_cuenta_cliente_arrendatario(conn, aid, titular_id));
    if let Some(cid) = cuenta_id {
        return conn.query_row("SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2", params![cid, titular_id], |r| r.get(0));
    }
    // Sin cuenta configurada: auto-crear 430XXXXX a partir del ordinal del arrendatario
    if let Some(aid) = arrendatario_id {
        if let Ok((codigo_arr, nombre_arr)) = conn.query_row(
            "SELECT codigo, nombre FROM arrendatario WHERE id = ?1",
            params![aid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        ) {
            let ordinal: i64 = codigo_arr.split('-').last()
                .and_then(|s| s.parse().ok()).unwrap_or(0);
            if ordinal > 0 {
                let codigo_cuenta = format!("430{:05}", ordinal);
                let nombre_cuenta = format!("Clientes - {}", nombre_arr);
                if let Ok(c) = crate::commands::contabilidad::obtener_o_crear_cuenta(
                    conn, titular_id, &codigo_cuenta, &nombre_cuenta, "deudora", None,
                ) {
                    // Guardar la relación para no volver a crearla
                    let _ = conn.execute(
                        "INSERT INTO arrendatario_cuenta_contable (arrendatario_id, titular_id, cuenta_contable_id) \
                         SELECT ?1, ?2, id FROM cuenta_contable WHERE titular_id = ?2 AND codigo = ?3 \
                         ON CONFLICT (arrendatario_id, titular_id) DO NOTHING",
                        params![aid, titular_id, c],
                    );
                    return Ok(c);
                }
            }
        }
    }
    Ok("430".to_string())
}

/// Código de la cuenta de Proveedores/Acreedores a usar para un gasto: la
/// que tenga configurada (para este titular) el proveedor, o auto-crea
/// 400XXXXX/410XXXXX según el tipo_contable del proveedor.
fn codigo_cuenta_acreedor(conn: &Connection, titular_id: i64, proveedor_id: Option<i64>) -> rusqlite::Result<String> {
    let cuenta_id = proveedor_id.and_then(|pid| crate::commands::proveedores::resolver_cuenta_proveedor(conn, pid, titular_id, "acreedor"));
    if let Some(cid) = cuenta_id {
        return conn.query_row("SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2", params![cid, titular_id], |r| r.get(0));
    }
    if let Some(pid) = proveedor_id {
        if let Ok((codigo_prv, nombre_prv, tipo_contable)) = conn.query_row(
            "SELECT codigo, nombre, tipo_contable FROM proveedor WHERE id = ?1",
            params![pid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
        ) {
            let ordinal: i64 = codigo_prv.split('-').last()
                .and_then(|s| s.parse().ok()).unwrap_or(0);
            if ordinal > 0 {
                let prefijo = if tipo_contable == "proveedor" { "400" } else { "410" };
                let tipo_label = if tipo_contable == "proveedor" { "Proveedores" } else { "Acreedores" };
                let codigo_cuenta = format!("{}{:05}", prefijo, ordinal);
                let nombre_cuenta = format!("{} - {}", tipo_label, nombre_prv);
                let naturaleza = "acreedora";
                if let Ok(c) = crate::commands::contabilidad::obtener_o_crear_cuenta(
                    conn, titular_id, &codigo_cuenta, &nombre_cuenta, naturaleza, None,
                ) {
                    let _ = conn.execute(
                        "INSERT INTO proveedor_cuenta_contable (proveedor_id, titular_id, rol, cuenta_contable_id) \
                         SELECT ?1, ?2, 'acreedor', id FROM cuenta_contable WHERE titular_id = ?2 AND codigo = ?3 \
                         ON CONFLICT (proveedor_id, titular_id, rol) DO NOTHING",
                        params![pid, titular_id, c],
                    );
                    return Ok(c);
                }
                return Ok(format!("{}", prefijo));
            }
        }
    }
    Ok("410".to_string())
}

/// Emite una factura en borrador: le asigna serie, número correlativo (sin
/// huecos, por titular y ejercicio) y numero_completo, tal como describe el
/// modelo de datos (tabla serie_factura · numeración solo al emitir).
#[tauri::command]
pub fn emitir_factura(id: i64, fecha_emision: Option<String>, cuenta_retencion_id: Option<i64>, app: tauri::AppHandle, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();

    let (estado, titular_id, es_rectificativa, factura_rectificada_id): (String, i64, bool, Option<i64>) = conn.query_row(
        "SELECT estado, titular_id, es_rectificativa, factura_rectificada_id FROM factura WHERE id = ?1",
        params![id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    )?;
    if estado != "borrador" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Solo se pueden emitir facturas en borrador.".into(),
        });
    }

    let tiene_lineas: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM factura_linea WHERE factura_id = ?1)", params![id], |r| r.get(0),
    )?;
    if !tiene_lineas {
        return Err(AppError { codigo: "SIN_LINEAS".into(), mensaje: "La factura no tiene ninguna línea.".into() });
    }

    // Los totales reflejan siempre las líneas vigentes en el momento de emitir.
    recalcular_totales_factura(&conn, id)?;

    let fecha = match fecha_emision {
        Some(f) if !f.is_empty() => f,
        _ => conn.query_row("SELECT date('now')", [], |r| r.get(0))?,
    };

    let ejercicio: i64 = conn.query_row(
        "SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha], |row| row.get(0),
    )?;

    // Tipo de documento fiscal: lo fija explícitamente el propio contrato
    // ("recibo" sin IVA o "factura" con IVA y retención, editable en su ficha),
    // no se deduce ya del uso fiscal del inmueble. Recibo/factura y
    // ordinaria/rectificativa llevan series separadas — 4 por año,
    // configurables desde Configuración (prefijo y numeración de inicio).
    let documento: String = conn.query_row(
        "SELECT COALESCE((SELECT c.tipo_documento_fiscal FROM factura f
                           JOIN contrato c ON c.id = f.contrato_id WHERE f.id = ?1), 'recibo')",
        params![id], |row| row.get(0),
    )?;
    let tipo_serie = if es_rectificativa { "rectificativa" } else { "ordinaria" };

    let (prefijo_cfg, numero_inicial): (String, i64) = conn.query_row(
        "SELECT prefijo, numero_inicial FROM serie_factura_config WHERE titular_id = ?1 AND documento = ?2 AND tipo = ?3",
        params![titular_id, documento, tipo_serie],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).unwrap_or_else(|_| (crate::commands::series::prefijo_defecto(&documento, tipo_serie).to_string(), 1));

    let codigo_serie = format!("{}-{}-{}", documento.to_uppercase(), tipo_serie, ejercicio);
    let prefijo_nueva = format!("{}{}-", prefijo_cfg, ejercicio);

    let serie_id: i64 = match conn.query_row(
        "SELECT id FROM serie_factura WHERE titular_id = ?1 AND codigo = ?2 AND ejercicio = ?3",
        params![titular_id, codigo_serie, ejercicio],
        |row| row.get(0),
    ) {
        Ok(sid) => {
            // Si el prefijo de la config cambió respecto al de la serie existente,
            // actualizar para que las nuevas emisiones reflejen el prefijo actual.
            conn.execute(
                "UPDATE serie_factura SET prefijo = ?2 WHERE id = ?1 AND prefijo != ?2",
                params![sid, prefijo_nueva],
            )?;
            sid
        }
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            conn.execute(
                "INSERT INTO serie_factura (titular_id, codigo, prefijo, tipo, ejercicio, ultimo_numero, activa)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)",
                params![titular_id, codigo_serie, prefijo_nueva, tipo_serie, ejercicio, numero_inicial - 1],
            )?;
            conn.last_insert_rowid()
        }
        Err(e) => return Err(e.into()),
    };

    conn.execute("UPDATE serie_factura SET ultimo_numero = ultimo_numero + 1 WHERE id = ?1", params![serie_id])?;
    let (prefijo, nuevo_numero): (String, i64) = conn.query_row(
        "SELECT prefijo, ultimo_numero FROM serie_factura WHERE id = ?1",
        params![serie_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let numero_completo = format!("{}{:04}", prefijo, nuevo_numero);

    conn.execute(
        "UPDATE factura SET estado = 'emitida',
             fecha_emision = ?2,
             fecha_vencimiento = CASE
                 WHEN fecha_vencimiento IS NULL THEN (
                     SELECT date(?2, '+' || c.plazo_pago_dias || ' days')
                     FROM contrato c WHERE c.id = (SELECT contrato_id FROM factura WHERE id = ?1)
                 )
                 ELSE fecha_vencimiento
             END,
             serie_id = ?3,
             numero = ?4,
             numero_completo = ?5,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, fecha, serie_id, nuevo_numero, numero_completo],
    )?;

    // Asiento contable (solo si el titular tiene la contabilidad activa).
    // Los importes negativos (factura rectificativa en abono) se colocan
    // automáticamente en el lado contrario — ver ApunteNuevo::con_signo.
    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo, resolver_cuenta_iva};
        let (base_total, cuota_iva_total, retencion_total, total, iva_contrato, tipo_retencion): (i64, i64, i64, i64, Option<i64>, Option<i64>) = conn.query_row(
            "SELECT f.base_total, f.cuota_iva_total, f.retencion_total, f.total,
                    c.iva_defecto,
                    (SELECT tipo_retencion FROM factura_linea WHERE factura_id = f.id ORDER BY orden LIMIT 1)
             FROM factura f LEFT JOIN contrato c ON c.id = f.contrato_id WHERE f.id = ?1",
            params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )?;
        let cuenta_cliente = codigo_cuenta_cliente(&conn, titular_id, id)?;
        let cuenta_ingresos = crate::commands::contratos::resolver_cuenta_ingresos_contrato(&conn, titular_id, id)
            .unwrap_or_else(|| "752".to_string());
        let cuenta_iva_rep = resolver_cuenta_iva(&conn, titular_id, "iva_repercutido", iva_contrato, "477");
        // Por defecto se resuelve sola por el rol fiscal "retencion_soportada" y el
        // % de la factura (ver resolver_cuenta_iva); si el usuario elige una cuenta
        // en el diálogo de emisión, esa elección manda siempre.
        let cuenta_retencion = match cuenta_retencion_id {
            Some(cid) => conn.query_row(
                "SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2",
                params![cid, titular_id], |r| r.get(0),
            ).map_err(|_| AppError {
                codigo:  "CUENTA_INVALIDA".into(),
                mensaje: "La cuenta de retención indicada no es válida para este titular.".into(),
            })?,
            None => resolver_cuenta_iva(&conn, titular_id, "retencion_soportada", tipo_retencion, "473"),
        };
        generar_asiento_automatico(
            &conn, titular_id, &fecha, &format!("Emisión factura {}", numero_completo), "factura", "factura", id,
            vec![
                ApunteNuevo::con_signo(&cuenta_cliente, total, true),
                ApunteNuevo::con_signo(&cuenta_retencion, retencion_total, true),
                ApunteNuevo::con_signo(&cuenta_ingresos, base_total, false),
                ApunteNuevo::con_signo(&cuenta_iva_rep, cuota_iva_total, false),
            ],
        )?;
    }

    // Al emitir la rectificativa, la factura original queda marcada como rectificada.
    if let Some(original_id) = factura_rectificada_id {
        conn.execute(
            "UPDATE factura SET estado = 'rectificada', modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
            params![original_id],
        )?;
    }

    // Huella SHA-256 de los datos ya congelados de la factura (cabecera + líneas),
    // para poder demostrar más adelante que no se ha modificado: si alguien altera
    // la base de datos a mano, el hash recalculado ya no coincidirá con este.
    let hash_registro = calcular_hash_factura(&conn, id)?;
    conn.execute("UPDATE factura SET hash_registro = ?2 WHERE id = ?1", params![id, hash_registro])?;

    // Generar el PDF y guardar su ruta; si falla, la emisión ya hecha no se revierte
    // (el PDF es una representación, los datos ya están guardados — ver modelo de datos).
    // Cada titular puede fijar su propia carpeta de documentos (p. ej. una carpeta
    // sincronizada en la nube); si no lo ha hecho, se usa la carpeta por defecto
    // dentro de los datos de la aplicación.
    let carpeta_personalizada: Option<String> = conn.query_row(
        "SELECT t.carpeta_documentos FROM factura f JOIN titular t ON t.id = f.titular_id WHERE f.id = ?1",
        params![id],
        |row| row.get(0),
    ).ok().flatten();

    let carpeta_base = match carpeta_personalizada.filter(|c| !c.trim().is_empty()) {
        Some(c) => Some(std::path::PathBuf::from(c)),
        None => app.path().app_data_dir().ok().map(|d| d.join("facturas")),
    };

    if let Some(carpeta_base) = carpeta_base {
        if let Ok(ruta) = crate::pdf::generar_pdf_factura(&conn, id, &carpeta_base) {
            // Huella del FICHERO PDF ya generado (bytes tal cual quedan en disco).
            // No puede imprimirse dentro del propio PDF (cambiaría el archivo al
            // añadirla); se guarda aparte para comparar el archivo contra la BD.
            let pdf_hash = std::fs::read(&ruta).ok().map(|bytes| {
                use sha2::{Digest, Sha256};
                let mut hasher = Sha256::new();
                hasher.update(&bytes);
                format!("{:x}", hasher.finalize())
            });
            let _ = conn.execute(
                "UPDATE factura SET pdf_ruta = ?2, pdf_hash = ?3 WHERE id = ?1",
                params![id, ruta.to_string_lossy().to_string(), pdf_hash],
            );
        }
    }

    Ok(())
}

#[tauri::command]
pub fn abrir_pdf_factura(id: i64, app: tauri::AppHandle, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let ruta: Option<String> = conn.query_row("SELECT pdf_ruta FROM factura WHERE id = ?1", params![id], |r| r.get(0))?;
    let ruta = ruta.ok_or_else(|| AppError {
        codigo:  "SIN_PDF".into(),
        mensaje: "Esta factura todavía no tiene un PDF generado.".into(),
    })?;
    app.opener().open_path(ruta, None::<String>).map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct FacturaDetalle {
    pub id:                      i64,
    pub codigo:                  String,
    pub numero_completo:         Option<String>,
    pub estado:                  String,
    pub contrato_id:             Option<i64>,
    pub fecha_emision:           Option<String>,
    pub periodo_desde:           Option<String>,
    pub periodo_hasta:           Option<String>,
    pub fecha_vencimiento:       Option<String>,
    pub base_total:              i64,
    pub cuota_iva_total:         i64,
    pub retencion_total:         i64,
    pub total:                   i64,
    pub pendiente:               i64,
    pub notas:                   Option<String>,
    pub arrendatario_nombre:     Option<String>,
    pub inmueble_direccion:      Option<String>,
    pub es_rectificativa:        bool,
    pub factura_rectificada_id:  Option<i64>,
    pub factura_rectificada_codigo: Option<String>,
    pub motivo_rectificacion:    Option<String>,
    /// id de la rectificativa de esta factura, si existe.
    pub factura_rectificativa_id: Option<i64>,
    pub pdf_ruta:                Option<String>,
    pub pdf_hash:                Option<String>,
    pub hash_registro:           Option<String>,
}

#[tauri::command]
pub fn obtener_factura(id: i64, state: State<DbState>) -> Result<FacturaDetalle, AppError> {
    let conn = state.0.lock().unwrap();
    conn.query_row(
        "SELECT f.id, f.codigo, f.numero_completo, f.estado, f.contrato_id,
                f.fecha_emision, f.periodo_desde, f.periodo_hasta, f.fecha_vencimiento,
                f.base_total, f.cuota_iva_total, f.retencion_total, f.total,
                f.total - COALESCE((SELECT SUM(ca.importe) FROM cobro_asignacion ca
                                     WHERE ca.factura_id = f.id AND ca.anulada = 0), 0),
                f.notas, a.nombre, i.direccion,
                f.es_rectificativa, f.factura_rectificada_id,
                (SELECT codigo FROM factura WHERE id = f.factura_rectificada_id),
                f.motivo_rectificacion,
                (SELECT id FROM factura WHERE factura_rectificada_id = f.id),
                f.pdf_ruta, f.pdf_hash, f.hash_registro
         FROM factura f
         LEFT JOIN factura_destinatario fd ON fd.factura_id = f.id
         LEFT JOIN arrendatario a ON a.id = fd.arrendatario_id
         LEFT JOIN inmueble i ON i.id = f.inmueble_id
         WHERE f.id = ?1",
        params![id],
        |row| Ok(FacturaDetalle {
            id:                        row.get(0)?,
            codigo:                    row.get(1)?,
            numero_completo:           row.get(2)?,
            estado:                    row.get(3)?,
            contrato_id:               row.get(4)?,
            fecha_emision:             row.get(5)?,
            periodo_desde:             row.get(6)?,
            periodo_hasta:             row.get(7)?,
            fecha_vencimiento:         row.get(8)?,
            base_total:                row.get(9)?,
            cuota_iva_total:           row.get(10)?,
            retencion_total:           row.get(11)?,
            total:                     row.get(12)?,
            pendiente:                 row.get(13)?,
            notas:                     row.get(14)?,
            arrendatario_nombre:       row.get(15)?,
            inmueble_direccion:        row.get(16)?,
            es_rectificativa:          row.get(17)?,
            factura_rectificada_id:    row.get(18)?,
            factura_rectificada_codigo:row.get(19)?,
            motivo_rectificacion:      row.get(20)?,
            factura_rectificativa_id:  row.get(21)?,
            pdf_ruta:                  row.get(22)?,
            pdf_hash:                  row.get(23)?,
            hash_registro:             row.get(24)?,
        }),
    ).map_err(AppError::from)
}

#[derive(Debug, Deserialize)]
pub struct RectificarFacturaInput {
    pub motivo: String,
}

/// Crea una factura rectificativa en borrador: copia destinatarios y, en
/// negativo, las líneas de la original (para anularla), lista para que el
/// usuario corrija el importe antes de emitirla con su propia numeración
/// ("R2026-0001", serie separada de la ordinaria).
#[tauri::command]
pub fn crear_rectificativa(id: i64, data: RectificarFacturaInput, state: State<DbState>) -> Result<FacturaBorrador, AppError> {
    let conn = state.0.lock().unwrap();

    let (estado, titular_id, contrato_id, inmueble_id, periodo_desde, periodo_hasta, fecha_vencimiento):
        (String, i64, Option<i64>, Option<i64>, Option<String>, Option<String>, Option<String>) = conn.query_row(
        "SELECT estado, titular_id, contrato_id, inmueble_id, periodo_desde, periodo_hasta, fecha_vencimiento FROM factura WHERE id = ?1",
        params![id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?)),
    )?;
    if !matches!(estado.as_str(), "emitida" | "cobro_parcial" | "cobrada") {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Solo se pueden rectificar facturas emitidas, parcialmente cobradas o cobradas.".into(),
        });
    }
    let ya_existe: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM factura WHERE factura_rectificada_id = ?1)", params![id], |r| r.get(0),
    )?;
    if ya_existe {
        return Err(AppError { codigo: "YA_RECTIFICADA".into(), mensaje: "Ya existe una rectificativa para esta factura.".into() });
    }

    let codigo = crate::db::siguiente_codigo(&conn, "FAC", "factura")?;
    conn.execute(
        "INSERT INTO factura (codigo, titular_id, contrato_id, inmueble_id, periodo_desde, periodo_hasta,
             fecha_vencimiento, estado, es_rectificativa, factura_rectificada_id, motivo_rectificacion)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'borrador',1,?8,?9)",
        params![codigo, titular_id, contrato_id, inmueble_id, periodo_desde, periodo_hasta, fecha_vencimiento, id, data.motivo],
    )?;
    let nueva_id = conn.last_insert_rowid();

    conn.execute(
        "INSERT INTO factura_destinatario (factura_id, arrendatario_id, porcentaje, snapshot_datos)
         SELECT ?2, arrendatario_id, porcentaje, snapshot_datos FROM factura_destinatario WHERE factura_id = ?1",
        params![id, nueva_id],
    )?;

    let mut stmt = conn.prepare(
        "SELECT orden, concepto, descripcion, periodo_desde, periodo_hasta, cantidad, precio_unitario,
                base, tipo_iva, cuota_iva, calificacion_iva, tipo_retencion, cuota_retencion
         FROM factura_linea WHERE factura_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(i64, String, Option<String>, Option<String>, Option<String>, i64, i64, i64, i64, i64, String, i64, i64)> =
        stmt.query_map(params![id], |row| Ok((
            row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?,
            row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?,
            row.get(10)?, row.get(11)?, row.get(12)?,
        )))?.collect::<rusqlite::Result<Vec<_>>>()?;

    for (orden, concepto, descripcion, pdesde, phasta, cantidad, precio_unitario, base, tipo_iva, cuota_iva, calif, tipo_ret, cuota_ret) in lineas {
        let descripcion_neg = format!("Anulación: {}", descripcion.unwrap_or_else(|| concepto.clone()));
        conn.execute(
            "INSERT INTO factura_linea (factura_id, orden, concepto, descripcion, periodo_desde, periodo_hasta,
                 cantidad, precio_unitario, base, tipo_iva, cuota_iva, calificacion_iva, tipo_retencion, cuota_retencion)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                nueva_id, orden, concepto, descripcion_neg, pdesde, phasta,
                cantidad, -precio_unitario, -base, tipo_iva, -cuota_iva, calif, tipo_ret, -cuota_ret,
            ],
        )?;
    }

    recalcular_totales_factura(&conn, nueva_id)?;
    let total: i64 = conn.query_row("SELECT total FROM factura WHERE id = ?1", params![nueva_id], |r| r.get(0))?;

    Ok(FacturaBorrador {
        id: nueva_id, codigo, estado: "borrador".into(),
        periodo_desde, periodo_hasta, total,
    })
}

#[derive(Debug, Serialize)]
pub struct FacturaLineaItem {
    pub id:               i64,
    pub orden:             i64,
    pub concepto:          String,
    pub descripcion:       Option<String>,
    pub cantidad:          i64,
    pub precio_unitario:   i64,
    pub base:              i64,
    pub tipo_iva:          i64,
    pub cuota_iva:         i64,
    pub calificacion_iva:  String,
    pub tipo_retencion:    i64,
    pub cuota_retencion:   i64,
}

#[tauri::command]
pub fn listar_lineas_factura(factura_id: i64, state: State<DbState>) -> Result<Vec<FacturaLineaItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, orden, concepto, descripcion, cantidad, precio_unitario, base,
                tipo_iva, cuota_iva, calificacion_iva, tipo_retencion, cuota_retencion
         FROM factura_linea WHERE factura_id = ?1 ORDER BY orden",
    )?;
    let rows = stmt.query_map(params![factura_id], |row| Ok(FacturaLineaItem {
        id:              row.get(0)?,
        orden:           row.get(1)?,
        concepto:        row.get(2)?,
        descripcion:     row.get(3)?,
        cantidad:        row.get(4)?,
        precio_unitario: row.get(5)?,
        base:            row.get(6)?,
        tipo_iva:        row.get(7)?,
        cuota_iva:       row.get(8)?,
        calificacion_iva:row.get(9)?,
        tipo_retencion:  row.get(10)?,
        cuota_retencion: row.get(11)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[derive(Debug, Deserialize)]
pub struct FacturaLineaInput {
    pub factura_id:        i64,
    pub concepto:          String,
    pub descripcion:       Option<String>,
    pub cantidad:          i64,   // centésimas (100 = 1 unidad)
    pub precio_unitario:   i64,   // céntimos
    pub tipo_iva:          i64,   // centésimas de %
    pub calificacion_iva:  String,
    pub tipo_retencion:    i64,   // centésimas de %
}

fn solo_borrador(conn: &Connection, factura_id: i64) -> Result<(), AppError> {
    let estado: String = conn.query_row("SELECT estado FROM factura WHERE id = ?1", params![factura_id], |r| r.get(0))?;
    if estado != "borrador" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Solo se puede editar una factura mientras está en borrador.".into(),
        });
    }
    Ok(())
}

#[tauri::command]
pub fn agregar_linea_factura(data: FacturaLineaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    solo_borrador(&conn, data.factura_id)?;

    let base      = (data.precio_unitario * data.cantidad + 50) / 100; // cantidad en centésimas
    let cuota_iva = (base * data.tipo_iva + 5000) / 10_000; // redondeo al céntimo más cercano
    let cuota_ret = (base * data.tipo_retencion + 5000) / 10_000;
    let orden: i64 = conn.query_row(
        "SELECT COALESCE(MAX(orden),0) + 1 FROM factura_linea WHERE factura_id = ?1", params![data.factura_id], |r| r.get(0),
    )?;

    conn.execute(
        "INSERT INTO factura_linea (factura_id, orden, concepto, descripcion, cantidad, precio_unitario,
             base, tipo_iva, cuota_iva, calificacion_iva, tipo_retencion, cuota_retencion)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        params![
            data.factura_id, orden, data.concepto, data.descripcion, data.cantidad, data.precio_unitario,
            base, data.tipo_iva, cuota_iva, data.calificacion_iva, data.tipo_retencion, cuota_ret,
        ],
    )?;
    recalcular_totales_factura(&conn, data.factura_id)?;
    Ok(())
}

/// Edición de una línea de factura ya existente — pensada sobre todo para
/// las líneas de renta de un contrato con varios inmuebles: se generan con
/// un reparto igual del total como punto de partida, y aquí se ajusta el
/// importe y el concepto de cada inmueble antes de emitir.
#[derive(Debug, Deserialize)]
pub struct FacturaLineaUpdate {
    pub descripcion:     Option<String>,
    pub precio_unitario: i64, // céntimos; la base se recalcula con la cantidad ya guardada en la línea
}

#[tauri::command]
pub fn actualizar_linea_factura(id: i64, data: FacturaLineaUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let (factura_id, cantidad, tipo_iva, tipo_retencion): (i64, i64, i64, i64) = conn.query_row(
        "SELECT factura_id, cantidad, tipo_iva, tipo_retencion FROM factura_linea WHERE id = ?1",
        params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    solo_borrador(&conn, factura_id)?;

    let base      = (data.precio_unitario * cantidad + 50) / 100; // cantidad en centésimas
    let cuota_iva = (base * tipo_iva + 5000) / 10_000; // redondeo al céntimo más cercano
    let cuota_ret = (base * tipo_retencion + 5000) / 10_000;

    conn.execute(
        "UPDATE factura_linea SET descripcion = ?2, precio_unitario = ?3, base = ?4, cuota_iva = ?5, cuota_retencion = ?6
         WHERE id = ?1",
        params![id, data.descripcion, data.precio_unitario, base, cuota_iva, cuota_ret],
    )?;
    recalcular_totales_factura(&conn, factura_id)?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_linea_factura(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let factura_id: i64 = conn.query_row("SELECT factura_id FROM factura_linea WHERE id = ?1", params![id], |r| r.get(0))?;
    solo_borrador(&conn, factura_id)?;
    conn.execute("DELETE FROM factura_linea WHERE id = ?1", params![id])?;
    recalcular_totales_factura(&conn, factura_id)?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct FacturaCabeceraUpdate {
    pub fecha_vencimiento: Option<String>,
    pub notas:             Option<String>,
}

#[tauri::command]
pub fn actualizar_cabecera_factura(id: i64, data: FacturaCabeceraUpdate, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    solo_borrador(&conn, id)?;
    conn.execute(
        "UPDATE factura SET fecha_vencimiento = ?2, notas = ?3,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, data.fecha_vencimiento, data.notas],
    )?;
    Ok(())
}

#[tauri::command]
pub fn descartar_factura_borrador(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    solo_borrador(&conn, id)?;
    conn.execute("DELETE FROM factura_destinatario WHERE factura_id = ?1", params![id])?;
    conn.execute("DELETE FROM factura_linea WHERE factura_id = ?1", params![id])?;
    conn.execute("DELETE FROM factura WHERE id = ?1", params![id])?;
    Ok(())
}

/// Elimina por completo una factura ya emitida ("por equívoco"). Solo se
/// permite si es la ÚLTIMA emitida de su serie, para no dejar huecos en la
/// numeración (sin huecos ni reutilización, salvo que se libere el hueco
/// borrando exactamente la última y retrocediendo el contador de la serie).
#[tauri::command]
pub fn eliminar_factura(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();

    let (estado, serie_id, numero, es_rectificativa, factura_rectificada_id): (String, Option<i64>, Option<i64>, bool, Option<i64>) = conn.query_row(
        "SELECT estado, serie_id, numero, es_rectificativa, factura_rectificada_id FROM factura WHERE id = ?1",
        params![id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
    )?;

    if !matches!(estado.as_str(), "emitida" | "cobro_parcial" | "cobrada") {
        let mensaje = match estado.as_str() {
            "borrador"    => "Los borradores se descartan (no se eliminan como facturas emitidas).".to_string(),
            "rectificada" => "Esta factura ya tiene una rectificativa. Elimina primero la rectificativa.".to_string(),
            _             => "Esta factura no se puede eliminar en su estado actual.".to_string(),
        };
        return Err(AppError { codigo: "ESTADO_INVALIDO".into(), mensaje });
    }

    let tiene_rectificativa: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM factura WHERE factura_rectificada_id = ?1)", params![id], |r| r.get(0),
    )?;
    if tiene_rectificativa {
        return Err(AppError {
            codigo:  "TIENE_RECTIFICATIVA".into(),
            mensaje: "Esta factura tiene una rectificativa. Elimina primero la rectificativa.".into(),
        });
    }

    if let (Some(sid), Some(num)) = (serie_id, numero) {
        let ultimo: i64 = conn.query_row("SELECT ultimo_numero FROM serie_factura WHERE id = ?1", params![sid], |r| r.get(0))?;
        if num != ultimo {
            return Err(AppError {
                codigo:  "NO_ES_LA_ULTIMA".into(),
                mensaje: format!("Solo se puede eliminar la última factura emitida de su serie (nº {}), para no dejar huecos en la numeración.", ultimo),
            });
        }
    }

    let tiene_cobro_activo: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM cobro_asignacion WHERE factura_id = ?1 AND anulada = 0)",
        params![id], |r| r.get(0),
    )?;
    if tiene_cobro_activo {
        return Err(AppError {
            codigo:  "TIENE_COBRO_ASIGNADO".into(),
            mensaje: "Esta factura tiene un cobro asignado. Anula o reasigna ese cobro antes de eliminarla.".into(),
        });
    }

    let cobro_ids: Vec<i64> = {
        let mut stmt = conn.prepare("SELECT DISTINCT cobro_id FROM cobro_asignacion WHERE factura_id = ?1")?;
        let rows = stmt.query_map(params![id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };
    let asignacion_ids: Vec<i64> = {
        let mut stmt = conn.prepare("SELECT id FROM cobro_asignacion WHERE factura_id = ?1")?;
        let rows = stmt.query_map(params![id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };

    let tx = conn.transaction()?;
    // El asiento de la propia factura, y el de cada asignación de cobro que
    // se borra aquí mismo, desaparecen con ella (borrado físico real, no
    // una anulación) — ver eliminar_asientos_de_documento.
    crate::commands::contabilidad::eliminar_asientos_de_documento(&tx, "factura", id)?;
    for aid in &asignacion_ids {
        crate::commands::contabilidad::eliminar_asientos_de_documento(&tx, "cobro_asignacion", *aid)?;
    }
    tx.execute("DELETE FROM cobro_asignacion WHERE factura_id = ?1", params![id])?;
    tx.execute("DELETE FROM factura_destinatario WHERE factura_id = ?1", params![id])?;
    // Desvincular repercusiones de gasto que apunten a líneas de esta factura,
    // para evitar violación de FK antes de borrar factura_linea.
    tx.execute(
        "UPDATE gasto_repercusion SET factura_linea_id = NULL, estado = 'pendiente'
         WHERE factura_linea_id IN (SELECT id FROM factura_linea WHERE factura_id = ?1)",
        params![id],
    )?;
    tx.execute("DELETE FROM factura_linea WHERE factura_id = ?1", params![id])?;
    tx.execute("DELETE FROM factura WHERE id = ?1", params![id])?;
    if let Some(sid) = serie_id {
        tx.execute("UPDATE serie_factura SET ultimo_numero = ultimo_numero - 1 WHERE id = ?1", params![sid])?;
    }
    for cobro_id in cobro_ids {
        recalcular_estado_cobro(&tx, cobro_id)?;
    }
    if es_rectificativa {
        if let Some(original_id) = factura_rectificada_id {
            tx.execute(
                "UPDATE factura SET estado = CASE
                     WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id = ?1 AND anulada = 0) <= 0 THEN 'emitida'
                     WHEN (SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id = ?1 AND anulada = 0) < total THEN 'cobro_parcial'
                     ELSE 'cobrada'
                 END,
                 modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
                 WHERE id = ?1",
                params![original_id],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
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
    /// Factura de la primera asignación vigente (si solo cubre una, lo habitual en un pago parcial).
    pub factura_numero:   Option<String>,
    /// Nº de facturas distintas a las que está asignado este cobro (vigentes).
    pub num_facturas:     i64,
}

#[derive(Debug, Deserialize)]
pub struct CobroInput {
    pub fecha:              String,
    pub importe:            i64,    // céntimos
    pub medio:              String,
    pub referencia:         Option<String>,
    pub arrendatario_id:    Option<i64>,
    pub titular_id:         i64,
    pub notas:              Option<String>,
    pub cuenta_bancaria_id: Option<i64>,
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
               a.nombre,
               (SELECT COALESCE(f2.numero_completo, f2.codigo) FROM cobro_asignacion ca2
                JOIN factura f2 ON f2.id = ca2.factura_id
                WHERE ca2.cobro_id = c.id AND ca2.anulada = 0 ORDER BY ca2.id LIMIT 1) AS factura_numero,
               (SELECT COUNT(*) FROM cobro_asignacion ca3 WHERE ca3.cobro_id = c.id AND ca3.anulada = 0) AS num_facturas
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
        factura_numero:      row.get(10)?,
        num_facturas:        row.get(11)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_cobro(data: CobroInput, state: State<DbState>) -> Result<CobroListItem, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "COB", "cobro")?;
    conn.execute(
        "INSERT INTO cobro (codigo, fecha, importe, medio, referencia,
             arrendatario_id, titular_id, estado, notas, cuenta_bancaria_id)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'sin_asignar',?8,?9)",
        params![
            codigo, data.fecha, data.importe, data.medio,
            data.referencia, data.arrendatario_id, data.titular_id, data.notas, data.cuenta_bancaria_id,
        ],
    )?;
    let id = conn.last_insert_rowid();

    // Asiento contable de tesorería (solo si el titular tiene la contabilidad
    // activa). Se aplicará a una factura concreta después, en asignar_cobro.
    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let cuenta_tesoreria = crate::commands::cuentas::resolver_cuenta_tesoreria(&conn, &data.medio, data.cuenta_bancaria_id)?;
        generar_asiento_automatico(
            &conn, data.titular_id, &data.fecha, &format!("Cobro {} ({})", codigo, data.medio), "cobro", "cobro", id,
            vec![
                ApunteNuevo::con_signo(&cuenta_tesoreria, data.importe, true),
                ApunteNuevo::con_signo("555", data.importe, false),
            ],
        )?;
    }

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
        factura_numero: None,
        num_facturas: 0,
    })
}

#[tauri::command]
pub fn obtener_cobro(id: i64, state: State<DbState>) -> Result<CobroListItem, AppError> {
    let conn = state.0.lock().unwrap();
    conn.query_row(
        "SELECT c.id, c.codigo, c.fecha, c.importe, c.medio, c.referencia, c.estado,
                COALESCE((SELECT SUM(ca.importe) FROM cobro_asignacion ca WHERE ca.cobro_id=c.id AND ca.anulada=0),0),
                c.importe - COALESCE((SELECT SUM(ca.importe) FROM cobro_asignacion ca WHERE ca.cobro_id=c.id AND ca.anulada=0),0),
                a.nombre,
                (SELECT COALESCE(f2.numero_completo, f2.codigo) FROM cobro_asignacion ca2
                 JOIN factura f2 ON f2.id = ca2.factura_id
                 WHERE ca2.cobro_id = c.id AND ca2.anulada = 0 ORDER BY ca2.id LIMIT 1),
                (SELECT COUNT(*) FROM cobro_asignacion ca3 WHERE ca3.cobro_id = c.id AND ca3.anulada = 0)
         FROM cobro c LEFT JOIN arrendatario a ON a.id = c.arrendatario_id
         WHERE c.id = ?1",
        params![id],
        |row| Ok(CobroListItem {
            id: row.get(0)?, codigo: row.get(1)?, fecha: row.get(2)?, importe: row.get(3)?,
            medio: row.get(4)?, referencia: row.get(5)?, estado: row.get(6)?,
            asignado: row.get(7)?, pendiente: row.get(8)?, arrendatario_nombre: row.get(9)?,
            factura_numero: row.get(10)?, num_facturas: row.get(11)?,
        }),
    ).map_err(AppError::from)
}

#[tauri::command]
pub fn anular_cobro(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let activas: bool = conn.query_row(
        "SELECT COUNT(*) > 0 FROM cobro_asignacion WHERE cobro_id = ?1 AND anulada = 0",
        params![id], |row| row.get(0),
    )?;
    if activas {
        return Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "Este cobro tiene asignaciones activas. Anúlalas primero.".into(),
        });
    }
    conn.execute(
        "UPDATE cobro SET estado = 'anulado', motivo_anulacion = ?2,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, motivo],
    )?;
    crate::commands::contabilidad::eliminar_asientos_de_documento(&conn, "cobro", id)?;
    Ok(())
}

/// Borrado definitivo de un cobro ya anulado — rompe su rastro de auditoría,
/// por eso solo se permite si está en estado 'anulado' (nunca sobre uno vigente).
#[tauri::command]
pub fn eliminar_cobro(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let estado: String = conn.query_row(
        "SELECT estado FROM cobro WHERE id = ?1", params![id], |row| row.get(0),
    )?;
    if estado != "anulado" {
        return Err(AppError {
            codigo:  "COBRO_NO_ANULADO".into(),
            mensaje: "Solo se pueden eliminar definitivamente cobros anulados. Anúlalo primero.".into(),
        });
    }
    let asignacion_ids: Vec<i64> = {
        let mut stmt = conn.prepare("SELECT id FROM cobro_asignacion WHERE cobro_id = ?1")?;
        let rows = stmt.query_map(params![id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };

    let tx = conn.transaction()?;
    crate::commands::contabilidad::eliminar_asientos_de_documento(&tx, "cobro", id)?;
    for aid in &asignacion_ids {
        crate::commands::contabilidad::eliminar_asientos_de_documento(&tx, "cobro_asignacion", *aid)?;
    }
    tx.execute("DELETE FROM cobro_asignacion WHERE cobro_id = ?1", params![id])?;
    tx.execute("DELETE FROM documento_vinculo WHERE entidad_tipo = 'cobro' AND entidad_id = ?1", params![id])?;
    tx.execute("DELETE FROM cobro WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct CobroAsignacionItem {
    pub id:             i64,
    pub factura_id:     i64,
    pub importe:        i64,
    pub fecha:          String,
    pub anulada:        bool,
    pub motivo:         Option<String>,
    pub factura_numero: Option<String>,
}

#[tauri::command]
pub fn listar_asignaciones_cobro(cobro_id: i64, state: State<DbState>) -> Result<Vec<CobroAsignacionItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT ca.id, ca.factura_id, ca.importe, ca.fecha, ca.anulada, ca.motivo,
                COALESCE(f.numero_completo, f.codigo)
         FROM cobro_asignacion ca
         JOIN factura f ON f.id = ca.factura_id
         WHERE ca.cobro_id = ?1
         ORDER BY ca.id DESC",
    )?;
    let rows = stmt.query_map(params![cobro_id], |row| Ok(CobroAsignacionItem {
        id: row.get(0)?, factura_id: row.get(1)?, importe: row.get(2)?, fecha: row.get(3)?,
        anulada: row.get(4)?, motivo: row.get(5)?, factura_numero: row.get(6)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[derive(Debug, Deserialize)]
pub struct AsignarCobroInput {
    pub cobro_id:   i64,
    pub factura_id: i64,
    pub importe:    i64,    // céntimos
    pub fecha:      String,
}

#[tauri::command]
pub fn asignar_cobro(data: AsignarCobroInput, state: State<DbState>) -> Result<(), AppError> {
    if data.importe <= 0 {
        return Err(AppError { codigo: "IMPORTE_INVALIDO".into(), mensaje: "El importe a asignar debe ser mayor que 0.".into() });
    }
    let conn = state.0.lock().unwrap();

    let (cobro_importe, cobro_estado, cobro_titular_id): (i64, String, i64) = conn.query_row(
        "SELECT importe, estado, titular_id FROM cobro WHERE id = ?1", params![data.cobro_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if cobro_estado == "anulado" {
        return Err(AppError { codigo: "COBRO_ANULADO".into(), mensaje: "Este cobro está anulado.".into() });
    }
    let asignado_cobro: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE cobro_id=?1 AND anulada=0",
        params![data.cobro_id], |row| row.get(0),
    )?;
    let disponible_cobro = cobro_importe - asignado_cobro;
    if data.importe > disponible_cobro {
        return Err(AppError {
            codigo:  "EXCEDE_COBRO".into(),
            mensaje: format!("El importe supera lo disponible del cobro ({:.2} €).", disponible_cobro as f64 / 100.0),
        });
    }

    let (factura_total, factura_estado): (i64, String) = conn.query_row(
        "SELECT total, estado FROM factura WHERE id = ?1", params![data.factura_id], |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    if !matches!(factura_estado.as_str(), "emitida" | "cobro_parcial") {
        return Err(AppError {
            codigo:  "FACTURA_NO_COBRABLE".into(),
            mensaje: "Solo se pueden asignar cobros a facturas emitidas o parcialmente cobradas.".into(),
        });
    }
    let asignado_factura: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id=?1 AND anulada=0",
        params![data.factura_id], |row| row.get(0),
    )?;
    let pendiente_factura = factura_total - asignado_factura;
    if data.importe > pendiente_factura {
        return Err(AppError {
            codigo:  "EXCEDE_FACTURA".into(),
            mensaje: format!("El importe supera el saldo pendiente de la factura ({:.2} €).", pendiente_factura as f64 / 100.0),
        });
    }

    conn.execute(
        "INSERT INTO cobro_asignacion (cobro_id, factura_id, importe, fecha) VALUES (?1,?2,?3,?4)",
        params![data.cobro_id, data.factura_id, data.importe, data.fecha],
    )?;
    let asignacion_id = conn.last_insert_rowid();

    // Asiento contable: cancela la deuda del cliente por el importe aplicado.
    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let factura_numero: String = conn.query_row(
            "SELECT COALESCE(numero_completo, codigo) FROM factura WHERE id = ?1", params![data.factura_id], |r| r.get(0),
        )?;
        let cuenta_cliente = codigo_cuenta_cliente(&conn, cobro_titular_id, data.factura_id)?;
        generar_asiento_automatico(
            &conn, cobro_titular_id, &data.fecha,
            &format!("Aplicación de cobro a factura {}", factura_numero), "cobro", "cobro_asignacion", asignacion_id,
            vec![
                ApunteNuevo::con_signo("555", data.importe, true),
                ApunteNuevo::con_signo(&cuenta_cliente, data.importe, false),
            ],
        )?;
    }

    recalcular_estado_cobro(&conn, data.cobro_id)?;
    recalcular_estado_factura(&conn, data.factura_id)?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct CobroDirectoInput {
    pub fecha:              String,
    pub importe:            i64,    // céntimos
    pub medio:              String,
    pub titular_id:         i64,
    pub arrendatario_id:    Option<i64>,
    pub referencia:         Option<String>,
    pub notas:              Option<String>,
    pub factura_id:         i64,
    pub cuenta_bancaria_id: Option<i64>,
}

/// Cobra una factura "al momento": registra el cobro y lo aplica a la
/// factura en un único paso (en vez de `registrar_cobro` + `asignar_cobro`
/// por separado). Como se sabe de entrada a qué factura corresponde, genera
/// un único asiento Banco↔Cliente, sin pasar por la cuenta puente 555 (que
/// solo hace falta cuando el cobro y su aplicación ocurren en momentos
/// distintos, p. ej. un cobro sin asignar que se casa con una factura más
/// tarde).
#[tauri::command]
pub fn cobrar_factura_directo(data: CobroDirectoInput, state: State<DbState>) -> Result<CobroListItem, AppError> {
    if data.importe <= 0 {
        return Err(AppError { codigo: "IMPORTE_INVALIDO".into(), mensaje: "El importe debe ser mayor que 0.".into() });
    }
    let conn = state.0.lock().unwrap();

    let (factura_total, factura_estado, factura_numero): (i64, String, String) = conn.query_row(
        "SELECT total, estado, COALESCE(numero_completo, codigo) FROM factura WHERE id = ?1",
        params![data.factura_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if !matches!(factura_estado.as_str(), "emitida" | "cobro_parcial") {
        return Err(AppError {
            codigo:  "FACTURA_NO_COBRABLE".into(),
            mensaje: "Solo se pueden cobrar facturas emitidas o parcialmente cobradas.".into(),
        });
    }
    let asignado_factura: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM cobro_asignacion WHERE factura_id=?1 AND anulada=0",
        params![data.factura_id], |row| row.get(0),
    )?;
    let pendiente_factura = factura_total - asignado_factura;
    if data.importe > pendiente_factura {
        return Err(AppError {
            codigo:  "EXCEDE_FACTURA".into(),
            mensaje: format!("El importe supera el saldo pendiente de la factura ({:.2} €).", pendiente_factura as f64 / 100.0),
        });
    }

    let codigo = crate::db::siguiente_codigo(&conn, "COB", "cobro")?;
    conn.execute(
        "INSERT INTO cobro (codigo, fecha, importe, medio, referencia, arrendatario_id, titular_id, estado, notas, cuenta_bancaria_id)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'asignado',?8,?9)",
        params![codigo, data.fecha, data.importe, data.medio, data.referencia, data.arrendatario_id, data.titular_id, data.notas, data.cuenta_bancaria_id],
    )?;
    let cobro_id = conn.last_insert_rowid();

    conn.execute(
        "INSERT INTO cobro_asignacion (cobro_id, factura_id, importe, fecha) VALUES (?1,?2,?3,?4)",
        params![cobro_id, data.factura_id, data.importe, data.fecha],
    )?;
    let asignacion_id = conn.last_insert_rowid();

    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let cuenta_tesoreria = crate::commands::cuentas::resolver_cuenta_tesoreria(&conn, &data.medio, data.cuenta_bancaria_id)?;
        let cuenta_cliente = codigo_cuenta_cliente(&conn, data.titular_id, data.factura_id)?;
        generar_asiento_automatico(
            &conn, data.titular_id, &data.fecha,
            &format!("Cobro directo factura {} ({})", factura_numero, data.medio), "cobro", "cobro_asignacion", asignacion_id,
            vec![
                ApunteNuevo::con_signo(&cuenta_tesoreria, data.importe, true),
                ApunteNuevo::con_signo(&cuenta_cliente, data.importe, false),
            ],
        )?;
    }

    recalcular_estado_factura(&conn, data.factura_id)?;

    Ok(CobroListItem {
        id: cobro_id, codigo, fecha: data.fecha, importe: data.importe, medio: data.medio,
        referencia: data.referencia, estado: "asignado".into(), asignado: data.importe, pendiente: 0,
        arrendatario_nombre: None, factura_numero: Some(factura_numero), num_facturas: 1,
    })
}

#[tauri::command]
pub fn anular_asignacion_cobro(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let (cobro_id, factura_id): (i64, i64) = conn.query_row(
        "SELECT cobro_id, factura_id FROM cobro_asignacion WHERE id = ?1", params![id], |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    conn.execute("UPDATE cobro_asignacion SET anulada = 1, motivo = ?2 WHERE id = ?1", params![id, motivo])?;
    crate::commands::contabilidad::eliminar_asientos_de_documento(&conn, "cobro_asignacion", id)?;
    recalcular_estado_cobro(&conn, cobro_id)?;
    recalcular_estado_factura(&conn, factura_id)?;
    Ok(())
}

// ── Gastos ───────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct GastoListItem {
    pub id:               i64,
    pub codigo:           String,
    pub tipo_documento:   String,
    pub numero_documento: Option<String>,
    pub fecha_documento:  Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub descripcion:      Option<String>,
    pub base:             i64,
    pub cuota_iva:        i64,
    pub total:            i64,
    pub estado:           String,
    pub pagado:           i64,
    pub pendiente:        i64,
    pub proveedor_nombre: Option<String>,
    pub proveedor_id:     Option<i64>,
    pub contabilizado:    bool,
    pub categoria_id:     Option<i64>,
    pub categoria_nombre: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GastoLineaInput {
    pub concepto: Option<String>,
    pub base:     i64,   // céntimos
    pub tipo_iva: i64,   // centésimas (2100 = 21 %)
}

#[derive(Debug, Deserialize)]
pub struct GastoInput {
    pub tipo_documento:    String,
    pub proveedor_id:      Option<i64>,
    pub numero_documento:  Option<String>,
    pub fecha_documento:   Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub descripcion:       Option<String>,
    pub titular_id:        Option<i64>,
    pub lineas:            Vec<GastoLineaInput>,
    pub retencion:         Option<i64>,
    pub cuenta_contable_id: Option<i64>,
    /// Cuenta de retención practicada (grupo 475) a usar en el asiento; si
    /// se omite, se resuelve sola por rol fiscal (ver resolver_cuenta_por_rol_fiscal).
    pub cuenta_retencion_id: Option<i64>,
    pub notas:             Option<String>,
    pub categoria_id:      Option<i64>,
    pub inmueble_id:       Option<i64>,
}

/// Contrato activo para un inmueble en una fecha dada. Devuelve None si el
/// inmueble está vacío en esa fecha o no tiene contratos activos.
fn resolver_contrato_vigente(conn: &Connection, inmueble_id: i64, fecha: Option<&str>) -> Option<i64> {
    let fecha_ref = fecha.filter(|f| !f.is_empty()).unwrap_or("9999-12-31");
    conn.query_row(
        "SELECT c.id FROM contrato c
         JOIN contrato_inmueble ci ON ci.contrato_id = c.id
         WHERE ci.inmueble_id = ?1
           AND c.fecha_inicio <= ?2
           AND c.fecha_fin_real IS NULL
           AND c.estado = 'activo'
         ORDER BY c.fecha_inicio DESC LIMIT 1",
        params![inmueble_id, fecha_ref],
        |r| r.get(0),
    ).ok()
}

#[tauri::command]
pub fn listar_gastos(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<GastoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(tid) = titular_id {
        format!("AND g.titular_id = {}", tid)
    } else { String::new() };
    let sql = format!("
        SELECT g.id, g.codigo, g.tipo_documento, g.numero_documento,
               g.fecha_documento, g.fecha_vencimiento, g.descripcion,
               g.base, g.cuota_iva, g.total, g.estado,
               COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                         WHERE pa.gasto_id = g.id AND pa.anulada = 0), 0) AS pagado,
               g.total - COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                                   WHERE pa.gasto_id = g.id AND pa.anulada = 0), 0) AS pendiente,
               p.nombre, g.proveedor_id,
               EXISTS (SELECT 1 FROM asiento_contable WHERE documento_origen_tipo='gasto' AND documento_origen_id=g.id AND estado='confirmado') AS contabilizado,
               g.categoria_id, c.nombre
        FROM gasto g
        LEFT JOIN proveedor p ON p.id = g.proveedor_id
        LEFT JOIN categoria c ON c.id = g.categoria_id
        WHERE g.estado != 'anulado' {}
        ORDER BY g.fecha_documento DESC NULLS LAST, g.id DESC
        LIMIT 200
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(GastoListItem {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        tipo_documento:   row.get(2)?,
        numero_documento: row.get(3)?,
        fecha_documento:  row.get(4)?,
        fecha_vencimiento: row.get(5)?,
        descripcion:      row.get(6)?,
        base:             row.get(7)?,
        cuota_iva:        row.get(8)?,
        total:            row.get(9)?,
        estado:           row.get(10)?,
        pagado:           row.get(11)?,
        pendiente:        row.get(12)?,
        proveedor_nombre: row.get(13)?,
        proveedor_id:     row.get(14)?,
        contabilizado:    row.get(15)?,
        categoria_id:     row.get(16)?,
        categoria_nombre: row.get(17)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_gasto(data: GastoInput, state: State<DbState>) -> Result<GastoListItem, AppError> {
    let conn = state.0.lock().unwrap();
    // Si no hay titular activo (p. ej. vista "Todos los titulares"), se
    // deduce del inmueble indicado — igual que al emitir una factura, el
    // inmueble siempre tiene un único titular vigente (ver `titularidad`).
    // Sin inmueble no hay forma de saberlo y hace falta indicarlo.
    let titular_id = match data.titular_id {
        Some(tid) => tid,
        None => {
            let inm_id = data.inmueble_id.ok_or_else(|| AppError {
                codigo:  "TITULAR_REQUERIDO".into(),
                mensaje: "Selecciona un titular para registrar el gasto.".into(),
            })?;
            conn.query_row(
                "SELECT titular_id FROM titularidad WHERE inmueble_id = ?1 AND fecha_fin IS NULL",
                params![inm_id],
                |row| row.get(0),
            ).map_err(|_| AppError {
                codigo:  "SIN_TITULAR".into(),
                mensaje: "El inmueble indicado no tiene un titular vigente.".into(),
            })?
        }
    };
    let codigo = crate::db::siguiente_codigo(&conn, "GAS", "gasto")?;
    let base_total: i64 = data.lineas.iter().map(|l| l.base).sum();
    let iva_total:  i64 = data.lineas.iter().map(|l| (l.base * l.tipo_iva + 5000) / 10000).sum();
    let ret   = data.retencion.unwrap_or(0);
    let total = base_total + iva_total - ret;

    // Cuenta de gasto a usar: la elegida en el formulario; si no se indica
    // ninguna, la factura se registra pero no se contabiliza (se puede
    // contabilizar después con contabilizar_gasto, que es donde se pregunta
    // la cuenta — un mismo proveedor puede facturar varios tipos de gasto,
    // así que no tiene sentido fijar una cuenta por defecto por proveedor).
    let cuenta_resuelta: Option<i64> = data.cuenta_contable_id;

    conn.execute(
        "INSERT INTO gasto (codigo, tipo_documento, proveedor_id, numero_documento,
             fecha_documento, fecha_vencimiento, descripcion, titular_id,
             base, cuota_iva, otros_impuestos, retencion, total,
             iva_deducible, iva_no_deducible, revision_fiscal, repercutible, estado, notas, cuenta_contable_id, categoria_id)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,0,?11,?12,?10,0,'pendiente','revisar','registrado',?13,?14,?15)",
        params![
            codigo, data.tipo_documento, data.proveedor_id, data.numero_documento,
            data.fecha_documento, data.fecha_vencimiento, data.descripcion,
            titular_id, base_total, iva_total, ret, total, data.notas, cuenta_resuelta, data.categoria_id,
        ],
    )?;
    let gasto_id = conn.last_insert_rowid();
    for (pos, linea) in data.lineas.iter().enumerate() {
        let cuota = (linea.base * linea.tipo_iva + 5000) / 10000;
        conn.execute(
            "INSERT INTO gasto_linea (gasto_id, concepto, base, tipo_iva, cuota_iva, posicion)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![gasto_id, linea.concepto, linea.base, linea.tipo_iva, cuota, pos as i64],
        )?;
    }
    if let Some(inm_id) = data.inmueble_id {
        let contrato_id = resolver_contrato_vigente(&conn, inm_id, data.fecha_documento.as_deref());
        conn.execute(
            "INSERT OR REPLACE INTO gasto_imputacion (gasto_id, inmueble_id, importe, criterio, contrato_id)
             VALUES (?1,?2,?3,'fijo',?4)",
            params![gasto_id, inm_id, total, contrato_id],
        )?;
    }

    // Asiento contable: solo si el titular tiene la contabilidad activa Y
    // se ha resuelto una cuenta de gasto (del formulario o del proveedor).
    // Si no hay cuenta, la factura queda registrada sin contabilizar — se
    // puede contabilizar después con contabilizar_gasto.
    if let Some(cuenta_id) = cuenta_resuelta {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let fecha_asiento = match &data.fecha_documento {
            Some(f) if !f.is_empty() => f.clone(),
            _ => conn.query_row("SELECT date('now')", [], |r| r.get(0))?,
        };
        let cuenta_gasto: String = conn.query_row(
            "SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2",
            params![cuenta_id, titular_id], |r| r.get(0),
        )?;
        let cuenta_acreedor = codigo_cuenta_acreedor(&conn, titular_id, data.proveedor_id)?;
        let iva_proveedor: Option<i64> = data.proveedor_id.and_then(|pid|
            conn.query_row("SELECT iva_defecto FROM proveedor WHERE id = ?1", params![pid], |r| r.get(0)).ok().flatten()
        );
        let cuenta_iva_sop = crate::commands::contabilidad::resolver_cuenta_iva(&conn, titular_id, "iva_soportado", iva_proveedor, "472");
        let cuenta_ret_practicada = match data.cuenta_retencion_id {
            Some(cid) => conn.query_row(
                "SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2",
                params![cid, titular_id], |r| r.get(0),
            ).map_err(|_| AppError {
                codigo:  "CUENTA_INVALIDA".into(),
                mensaje: "La cuenta de retención indicada no es válida para este titular.".into(),
            })?,
            None => crate::commands::contabilidad::resolver_cuenta_por_rol_fiscal(&conn, titular_id, "retencion_practicada", "4751"),
        };
        generar_asiento_automatico(
            &conn, titular_id, &fecha_asiento, &format!("Gasto {}", codigo), "gasto", "gasto", gasto_id,
            vec![
                ApunteNuevo::con_signo(&cuenta_gasto, base_total, true),
                ApunteNuevo::con_signo(&cuenta_iva_sop, iva_total, true),
                ApunteNuevo::con_signo(&cuenta_acreedor, total, false),
                ApunteNuevo::con_signo(&cuenta_ret_practicada, ret, false),
            ],
        )?;
    }

    Ok(GastoListItem {
        id: gasto_id,
        codigo,
        tipo_documento:    data.tipo_documento,
        numero_documento:  data.numero_documento,
        fecha_documento:   data.fecha_documento,
        fecha_vencimiento: data.fecha_vencimiento,
        descripcion:       data.descripcion,
        base:       base_total,
        cuota_iva:  iva_total,
        total,
        estado:     "registrado".into(),
        pagado:     0,
        pendiente:  total,
        proveedor_nombre: None,
        proveedor_id: data.proveedor_id,
        contabilizado: cuenta_resuelta.is_some(),
        categoria_id:     data.categoria_id,
        categoria_nombre: None,
    })
}

/// Contabiliza a posteriori un gasto que se registró sin cuenta de gasto
/// (p. ej. porque el proveedor no la tenía configurada en ese momento).
/// `cuenta_contable_id` permite indicarla ahora; si se omite, se usa la que
/// tenga configurada el proveedor para este titular.
#[tauri::command]
pub fn contabilizar_gasto(id: i64, cuenta_contable_id: Option<i64>, cuenta_retencion_id: Option<i64>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();

    let ya: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM asiento_contable WHERE documento_origen_tipo='gasto' AND documento_origen_id=?1 AND estado='confirmado')",
        params![id], |r| r.get(0),
    )?;
    if ya {
        return Err(AppError { codigo: "YA_CONTABILIZADO".into(), mensaje: "Este gasto ya está contabilizado.".into() });
    }

    let (titular_id, proveedor_id, fecha_documento, codigo, base, iva_deducible, iva_no_deducible, retencion, total, activa):
        (i64, Option<i64>, Option<String>, String, i64, i64, i64, i64, i64, bool) = conn.query_row(
        "SELECT g.titular_id, g.proveedor_id, g.fecha_documento, g.codigo,
                g.base, g.iva_deducible, g.iva_no_deducible, g.retencion, g.total, t.contabilidad_activa
         FROM gasto g JOIN titular t ON t.id = g.titular_id WHERE g.id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?)),
    )?;
    if !activa {
        return Err(AppError { codigo: "CONTABILIDAD_INACTIVA".into(), mensaje: "La contabilidad no está activada para este titular.".into() });
    }

    // La cuenta de gasto se pide siempre aquí, al contabilizar — no hay
    // cuenta por defecto del proveedor (un mismo proveedor puede facturar
    // varios tipos de gasto, con cuentas distintas cada vez).
    let cuenta_id = cuenta_contable_id.ok_or_else(|| AppError {
        codigo:  "SIN_CUENTA".into(),
        mensaje: "Indica una cuenta de gasto para poder contabilizar esta factura.".into(),
    })?;
    let cuenta_codigo: String = conn.query_row(
        "SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2",
        params![cuenta_id, titular_id], |r| r.get(0),
    ).map_err(|_| AppError {
        codigo:  "CUENTA_INVALIDA".into(),
        mensaje: "La cuenta contable indicada no es válida para este titular.".into(),
    })?;

    let fecha_asiento = match &fecha_documento {
        Some(f) if !f.is_empty() => f.clone(),
        _ => conn.query_row("SELECT date('now')", [], |r| r.get(0))?,
    };

    use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo, resolver_cuenta_iva};
    let cuenta_acreedor = codigo_cuenta_acreedor(&conn, titular_id, proveedor_id)?;
    let iva_proveedor: Option<i64> = proveedor_id.and_then(|pid|
        conn.query_row("SELECT iva_defecto FROM proveedor WHERE id = ?1", params![pid], |r| r.get(0)).ok().flatten()
    );
    let cuenta_iva_sop = resolver_cuenta_iva(&conn, titular_id, "iva_soportado", iva_proveedor, "472");
    let cuenta_ret_practicada = match cuenta_retencion_id {
        Some(cid) => conn.query_row(
            "SELECT codigo FROM cuenta_contable WHERE id = ?1 AND titular_id = ?2",
            params![cid, titular_id], |r| r.get(0),
        ).map_err(|_| AppError {
            codigo:  "CUENTA_INVALIDA".into(),
            mensaje: "La cuenta de retención indicada no es válida para este titular.".into(),
        })?,
        None => crate::commands::contabilidad::resolver_cuenta_por_rol_fiscal(&conn, titular_id, "retencion_practicada", "4751"),
    };
    generar_asiento_automatico(
        &conn, titular_id, &fecha_asiento, &format!("Gasto {}", codigo), "gasto", "gasto", id,
        vec![
            ApunteNuevo::con_signo(&cuenta_codigo, base + iva_no_deducible, true),
            ApunteNuevo::con_signo(&cuenta_iva_sop, iva_deducible, true),
            ApunteNuevo::con_signo(&cuenta_acreedor, total, false),
            ApunteNuevo::con_signo(&cuenta_ret_practicada, retencion, false),
        ],
    )?;
    conn.execute("UPDATE gasto SET cuenta_contable_id = ?2 WHERE id = ?1", params![id, cuenta_id])?;
    Ok(())
}

// ── Obtener / actualizar gasto ────────────────────────────────

#[derive(Debug, Serialize)]
pub struct GastoLineaItem {
    pub id:        i64,
    pub concepto:  Option<String>,
    pub base:      i64,
    pub tipo_iva:  i64,
    pub cuota_iva: i64,
    pub posicion:  i64,
}

#[derive(Debug, Serialize)]
pub struct GastoDetalle {
    pub id:                i64,
    pub tipo_documento:    String,
    pub proveedor_id:      Option<i64>,
    pub numero_documento:  Option<String>,
    pub fecha_documento:   Option<String>,
    pub fecha_vencimiento: Option<String>,
    pub descripcion:       Option<String>,
    pub retencion:         i64,
    pub notas:             Option<String>,
    pub lineas:            Vec<GastoLineaItem>,
    pub categoria_id:      Option<i64>,
    pub inmueble_id:       Option<i64>,
}

#[tauri::command]
pub fn obtener_gasto(id: i64, state: State<DbState>) -> Result<GastoDetalle, AppError> {
    let conn = state.0.lock().unwrap();
    let mut detalle: GastoDetalle = conn.query_row(
        "SELECT g.id, g.tipo_documento, g.proveedor_id, g.numero_documento,
                g.fecha_documento, g.fecha_vencimiento, g.descripcion, g.retencion, g.notas, g.categoria_id,
                gi.inmueble_id
         FROM gasto g
         LEFT JOIN gasto_imputacion gi ON gi.gasto_id = g.id
         WHERE g.id = ?1",
        [id],
        |row| Ok(GastoDetalle {
            id:                row.get(0)?,
            tipo_documento:    row.get(1)?,
            proveedor_id:      row.get(2)?,
            numero_documento:  row.get(3)?,
            fecha_documento:   row.get(4)?,
            fecha_vencimiento: row.get(5)?,
            descripcion:       row.get(6)?,
            retencion:         row.get(7)?,
            notas:             row.get(8)?,
            lineas:            vec![],
            categoria_id:      row.get(9)?,
            inmueble_id:       row.get(10)?,
        }),
    )?;
    let mut stmt = conn.prepare(
        "SELECT id, concepto, base, tipo_iva, cuota_iva, posicion
         FROM gasto_linea WHERE gasto_id = ?1 ORDER BY posicion, id",
    )?;
    let lineas = stmt.query_map([id], |row| Ok(GastoLineaItem {
        id:        row.get(0)?,
        concepto:  row.get(1)?,
        base:      row.get(2)?,
        tipo_iva:  row.get(3)?,
        cuota_iva: row.get(4)?,
        posicion:  row.get(5)?,
    }))?.collect::<rusqlite::Result<Vec<_>>>()?;
    detalle.lineas = lineas;
    Ok(detalle)
}

#[tauri::command]
pub fn actualizar_gasto(id: i64, data: GastoInput, state: State<DbState>) -> Result<GastoListItem, AppError> {
    let conn = state.0.lock().unwrap();
    let base_total: i64 = data.lineas.iter().map(|l| l.base).sum();
    let iva_total:  i64 = data.lineas.iter().map(|l| (l.base * l.tipo_iva + 5000) / 10000).sum();
    let ret   = data.retencion.unwrap_or(0);
    let total = base_total + iva_total - ret;
    conn.execute(
        "UPDATE gasto SET tipo_documento=?1, proveedor_id=?2, numero_documento=?3,
                fecha_documento=?4, fecha_vencimiento=?5, descripcion=?6,
                base=?7, cuota_iva=?8, total=?9, retencion=?10, notas=?11, categoria_id=?12
         WHERE id=?13",
        params![
            data.tipo_documento, data.proveedor_id, data.numero_documento,
            data.fecha_documento, data.fecha_vencimiento, data.descripcion,
            base_total, iva_total, total, ret, data.notas, data.categoria_id,
            id,
        ],
    )?;
    conn.execute("DELETE FROM gasto_linea WHERE gasto_id = ?1", [id])?;
    for (pos, linea) in data.lineas.iter().enumerate() {
        let cuota = (linea.base * linea.tipo_iva + 5000) / 10000;
        conn.execute(
            "INSERT INTO gasto_linea (gasto_id, concepto, base, tipo_iva, cuota_iva, posicion)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![id, linea.concepto, linea.base, linea.tipo_iva, cuota, pos as i64],
        )?;
    }
    conn.execute("DELETE FROM gasto_imputacion WHERE gasto_id = ?1", [id])?;
    if let Some(inm_id) = data.inmueble_id {
        let contrato_id = resolver_contrato_vigente(&conn, inm_id, data.fecha_documento.as_deref());
        conn.execute(
            "INSERT INTO gasto_imputacion (gasto_id, inmueble_id, importe, criterio, contrato_id)
             VALUES (?1,?2,?3,'fijo',?4)",
            params![id, inm_id, total, contrato_id],
        )?;
    }
    let codigo: String = conn.query_row(
        "SELECT codigo FROM gasto WHERE id=?1", [id], |r| r.get(0),
    )?;
    let estado: String = conn.query_row(
        "SELECT estado FROM gasto WHERE id=?1", [id], |r| r.get(0),
    )?;
    let pagado: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE gasto_id=?1 AND anulada=0",
        [id], |r| r.get(0),
    ).unwrap_or(0);
    let proveedor_nombre: Option<String> = data.proveedor_id.and_then(|pid|
        conn.query_row("SELECT nombre FROM proveedor WHERE id=?1", [pid], |r| r.get(0)).ok()
    );
    let contabilizado: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM asiento_contable WHERE documento_origen_tipo='gasto' AND documento_origen_id=?1 AND estado='confirmado')",
        [id], |r| r.get(0),
    )?;
    Ok(GastoListItem {
        id,
        codigo,
        tipo_documento:    data.tipo_documento,
        numero_documento:  data.numero_documento,
        fecha_documento:   data.fecha_documento,
        fecha_vencimiento: data.fecha_vencimiento,
        descripcion:       data.descripcion,
        base:       base_total,
        cuota_iva:  iva_total,
        total,
        estado,
        pagado,
        pendiente:  total - pagado,
        proveedor_nombre,
        proveedor_id: data.proveedor_id,
        contabilizado,
        categoria_id:     data.categoria_id,
        categoria_nombre: None,
    })
}

// ── Pagos a proveedores ────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct PagoListItem {
    pub id:               i64,
    pub codigo:           String,
    pub fecha:            String,
    pub importe:          i64,
    pub medio:            String,
    pub referencia:       Option<String>,
    pub estado:           String,
    pub asignado:         i64,
    pub pendiente:        i64,
    pub proveedor_nombre: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PagoInput {
    pub fecha:              String,
    pub importe:            i64,    // céntimos
    pub medio:              String,
    pub referencia:         Option<String>,
    pub proveedor_id:       Option<i64>,
    pub titular_id:         i64,
    pub notas:              Option<String>,
    pub cuenta_bancaria_id: Option<i64>,
}

#[tauri::command]
pub fn listar_pagos(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<PagoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filter = if let Some(tid) = titular_id {
        format!("AND p.titular_id = {}", tid)
    } else { String::new() };
    let sql = format!("
        SELECT p.id, p.codigo, p.fecha, p.importe, p.medio, p.referencia, p.estado,
               COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                         WHERE pa.pago_id = p.id AND pa.anulada = 0), 0) AS asignado,
               p.importe - COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa
                                     WHERE pa.pago_id = p.id AND pa.anulada = 0), 0) AS pendiente,
               pr.nombre
        FROM pago p
        LEFT JOIN proveedor pr ON pr.id = p.proveedor_id
        WHERE p.estado != 'anulado' {}
        ORDER BY p.fecha DESC, p.id DESC
        LIMIT 200
    ", filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(PagoListItem {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        fecha:            row.get(2)?,
        importe:          row.get(3)?,
        medio:            row.get(4)?,
        referencia:       row.get(5)?,
        estado:           row.get(6)?,
        asignado:         row.get(7)?,
        pendiente:        row.get(8)?,
        proveedor_nombre: row.get(9)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn registrar_pago(data: PagoInput, state: State<DbState>) -> Result<PagoListItem, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "PAG", "pago")?;
    conn.execute(
        "INSERT INTO pago (codigo, fecha, importe, medio, referencia, proveedor_id, titular_id, estado, notas, cuenta_bancaria_id)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'sin_asignar',?8,?9)",
        params![
            codigo, data.fecha, data.importe, data.medio,
            data.referencia, data.proveedor_id, data.titular_id, data.notas, data.cuenta_bancaria_id,
        ],
    )?;
    let id = conn.last_insert_rowid();

    // Asiento contable de tesorería (solo si el titular tiene la contabilidad
    // activa). Se aplicará a un gasto concreto después, en asignar_pago.
    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let cuenta_tesoreria = crate::commands::cuentas::resolver_cuenta_tesoreria(&conn, &data.medio, data.cuenta_bancaria_id)?;
        generar_asiento_automatico(
            &conn, data.titular_id, &data.fecha, &format!("Pago {} ({})", codigo, data.medio), "pago", "pago", id,
            vec![
                ApunteNuevo::con_signo("555", data.importe, true),
                ApunteNuevo::con_signo(&cuenta_tesoreria, data.importe, false),
            ],
        )?;
    }

    Ok(PagoListItem {
        id,
        codigo,
        fecha: data.fecha,
        importe: data.importe,
        medio: data.medio,
        referencia: data.referencia,
        estado: "sin_asignar".into(),
        asignado: 0,
        pendiente: data.importe,
        proveedor_nombre: None,
    })
}

#[tauri::command]
pub fn obtener_pago(id: i64, state: State<DbState>) -> Result<PagoListItem, AppError> {
    let conn = state.0.lock().unwrap();
    conn.query_row(
        "SELECT p.id, p.codigo, p.fecha, p.importe, p.medio, p.referencia, p.estado,
                COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa WHERE pa.pago_id=p.id AND pa.anulada=0),0),
                p.importe - COALESCE((SELECT SUM(pa.importe) FROM pago_asignacion pa WHERE pa.pago_id=p.id AND pa.anulada=0),0),
                pr.nombre
         FROM pago p LEFT JOIN proveedor pr ON pr.id = p.proveedor_id
         WHERE p.id = ?1",
        params![id],
        |row| Ok(PagoListItem {
            id: row.get(0)?, codigo: row.get(1)?, fecha: row.get(2)?, importe: row.get(3)?,
            medio: row.get(4)?, referencia: row.get(5)?, estado: row.get(6)?,
            asignado: row.get(7)?, pendiente: row.get(8)?, proveedor_nombre: row.get(9)?,
        }),
    ).map_err(AppError::from)
}

#[tauri::command]
pub fn anular_pago(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let activas: bool = conn.query_row(
        "SELECT COUNT(*) > 0 FROM pago_asignacion WHERE pago_id = ?1 AND anulada = 0",
        params![id], |row| row.get(0),
    )?;
    if activas {
        return Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "Este pago tiene asignaciones activas. Anúlalas primero.".into(),
        });
    }
    conn.execute(
        "UPDATE pago SET estado = 'anulado', motivo_anulacion = ?2,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, motivo],
    )?;
    crate::commands::contabilidad::eliminar_asientos_de_documento(&conn, "pago", id)?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct PagoAsignacionItem {
    pub id:                 i64,
    pub gasto_id:           i64,
    pub importe:            i64,
    pub fecha:              String,
    pub anulada:            bool,
    pub motivo:             Option<String>,
    pub gasto_descripcion:  Option<String>,
}

#[tauri::command]
pub fn listar_asignaciones_pago(pago_id: i64, state: State<DbState>) -> Result<Vec<PagoAsignacionItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT pa.id, pa.gasto_id, pa.importe, pa.fecha, pa.anulada, pa.motivo,
                COALESCE(g.descripcion, g.codigo)
         FROM pago_asignacion pa
         JOIN gasto g ON g.id = pa.gasto_id
         WHERE pa.pago_id = ?1
         ORDER BY pa.id DESC",
    )?;
    let rows = stmt.query_map(params![pago_id], |row| Ok(PagoAsignacionItem {
        id: row.get(0)?, gasto_id: row.get(1)?, importe: row.get(2)?, fecha: row.get(3)?,
        anulada: row.get(4)?, motivo: row.get(5)?, gasto_descripcion: row.get(6)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[derive(Debug, Deserialize)]
pub struct AsignarPagoInput {
    pub pago_id:  i64,
    pub gasto_id: i64,
    pub importe:  i64,    // céntimos
    pub fecha:    String,
}

#[tauri::command]
pub fn asignar_pago(data: AsignarPagoInput, state: State<DbState>) -> Result<(), AppError> {
    if data.importe <= 0 {
        return Err(AppError { codigo: "IMPORTE_INVALIDO".into(), mensaje: "El importe a asignar debe ser mayor que 0.".into() });
    }
    let conn = state.0.lock().unwrap();

    let (pago_importe, pago_estado, pago_titular_id): (i64, String, i64) = conn.query_row(
        "SELECT importe, estado, titular_id FROM pago WHERE id = ?1", params![data.pago_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if pago_estado == "anulado" {
        return Err(AppError { codigo: "PAGO_ANULADO".into(), mensaje: "Este pago está anulado.".into() });
    }
    let asignado_pago: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE pago_id=?1 AND anulada=0",
        params![data.pago_id], |row| row.get(0),
    )?;
    let disponible_pago = pago_importe - asignado_pago;
    if data.importe > disponible_pago {
        return Err(AppError {
            codigo:  "EXCEDE_PAGO".into(),
            mensaje: format!("El importe supera lo disponible del pago ({:.2} €).", disponible_pago as f64 / 100.0),
        });
    }

    let (gasto_total, gasto_estado, gasto_proveedor_id): (i64, String, Option<i64>) = conn.query_row(
        "SELECT total, estado, proveedor_id FROM gasto WHERE id = ?1", params![data.gasto_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if gasto_estado == "anulado" {
        return Err(AppError { codigo: "GASTO_ANULADO".into(), mensaje: "Este gasto está anulado.".into() });
    }
    let asignado_gasto: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE gasto_id=?1 AND anulada=0",
        params![data.gasto_id], |row| row.get(0),
    )?;
    let pendiente_gasto = gasto_total - asignado_gasto;
    if data.importe > pendiente_gasto {
        return Err(AppError {
            codigo:  "EXCEDE_GASTO".into(),
            mensaje: format!("El importe supera el saldo pendiente del gasto ({:.2} €).", pendiente_gasto as f64 / 100.0),
        });
    }

    conn.execute(
        "INSERT INTO pago_asignacion (pago_id, gasto_id, importe, fecha) VALUES (?1,?2,?3,?4)",
        params![data.pago_id, data.gasto_id, data.importe, data.fecha],
    )?;
    let asignacion_id = conn.last_insert_rowid();

    // Asiento contable: cancela la deuda con el proveedor por el importe aplicado.
    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let gasto_codigo: String = conn.query_row(
            "SELECT codigo FROM gasto WHERE id = ?1", params![data.gasto_id], |r| r.get(0),
        )?;
        let cuenta_acreedor = codigo_cuenta_acreedor(&conn, pago_titular_id, gasto_proveedor_id)?;
        generar_asiento_automatico(
            &conn, pago_titular_id, &data.fecha,
            &format!("Aplicación de pago a gasto {}", gasto_codigo), "pago", "pago_asignacion", asignacion_id,
            vec![
                ApunteNuevo::con_signo(&cuenta_acreedor, data.importe, true),
                ApunteNuevo::con_signo("555", data.importe, false),
            ],
        )?;
    }

    recalcular_estado_pago(&conn, data.pago_id)?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct PagoDirectoInput {
    pub fecha:              String,
    pub importe:            i64,    // céntimos
    pub medio:              String,
    pub titular_id:         i64,
    pub referencia:         Option<String>,
    pub notas:              Option<String>,
    pub gasto_id:           i64,
    pub cuenta_bancaria_id: Option<i64>,
}

/// Paga un gasto "al momento": registra el pago y lo aplica al gasto en un
/// único paso (en vez de `registrar_pago` + `asignar_pago` por separado).
/// Igual que `cobrar_factura_directo`: un único asiento Acreedor↔Banco, sin
/// pasar por la cuenta puente 555.
#[tauri::command]
pub fn pagar_gasto_directo(data: PagoDirectoInput, state: State<DbState>) -> Result<PagoListItem, AppError> {
    if data.importe <= 0 {
        return Err(AppError { codigo: "IMPORTE_INVALIDO".into(), mensaje: "El importe debe ser mayor que 0.".into() });
    }
    let conn = state.0.lock().unwrap();

    let (gasto_total, gasto_estado, gasto_codigo, gasto_proveedor_id): (i64, String, String, Option<i64>) = conn.query_row(
        "SELECT total, estado, codigo, proveedor_id FROM gasto WHERE id = ?1",
        params![data.gasto_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    )?;
    if gasto_estado == "anulado" {
        return Err(AppError { codigo: "GASTO_ANULADO".into(), mensaje: "Este gasto está anulado.".into() });
    }
    let asignado_gasto: i64 = conn.query_row(
        "SELECT COALESCE(SUM(importe),0) FROM pago_asignacion WHERE gasto_id=?1 AND anulada=0",
        params![data.gasto_id], |row| row.get(0),
    )?;
    let pendiente_gasto = gasto_total - asignado_gasto;
    if data.importe > pendiente_gasto {
        return Err(AppError {
            codigo:  "EXCEDE_GASTO".into(),
            mensaje: format!("El importe supera el saldo pendiente del gasto ({:.2} €).", pendiente_gasto as f64 / 100.0),
        });
    }

    let codigo = crate::db::siguiente_codigo(&conn, "PAG", "pago")?;
    conn.execute(
        "INSERT INTO pago (codigo, fecha, importe, medio, referencia, proveedor_id, titular_id, estado, notas, cuenta_bancaria_id)
         VALUES (?1,?2,?3,?4,?5,?6,?7,'asignado',?8,?9)",
        params![codigo, data.fecha, data.importe, data.medio, data.referencia, gasto_proveedor_id, data.titular_id, data.notas, data.cuenta_bancaria_id],
    )?;
    let pago_id = conn.last_insert_rowid();

    conn.execute(
        "INSERT INTO pago_asignacion (pago_id, gasto_id, importe, fecha) VALUES (?1,?2,?3,?4)",
        params![pago_id, data.gasto_id, data.importe, data.fecha],
    )?;
    let asignacion_id = conn.last_insert_rowid();

    {
        use crate::commands::contabilidad::{generar_asiento_automatico, ApunteNuevo};
        let cuenta_tesoreria = crate::commands::cuentas::resolver_cuenta_tesoreria(&conn, &data.medio, data.cuenta_bancaria_id)?;
        let cuenta_acreedor = codigo_cuenta_acreedor(&conn, data.titular_id, gasto_proveedor_id)?;
        generar_asiento_automatico(
            &conn, data.titular_id, &data.fecha,
            &format!("Pago directo gasto {} ({})", gasto_codigo, data.medio), "pago", "pago_asignacion", asignacion_id,
            vec![
                ApunteNuevo::con_signo(&cuenta_acreedor, data.importe, true),
                ApunteNuevo::con_signo(&cuenta_tesoreria, data.importe, false),
            ],
        )?;
    }

    recalcular_estado_pago(&conn, pago_id)?;

    Ok(PagoListItem {
        id: pago_id, codigo, fecha: data.fecha, importe: data.importe, medio: data.medio,
        referencia: data.referencia, estado: "asignado".into(), asignado: data.importe, pendiente: 0,
        proveedor_nombre: None,
    })
}

#[tauri::command]
pub fn anular_asignacion_pago(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let pago_id: i64 = conn.query_row(
        "SELECT pago_id FROM pago_asignacion WHERE id = ?1", params![id], |row| row.get(0),
    )?;
    conn.execute("UPDATE pago_asignacion SET anulada = 1, motivo = ?2 WHERE id = ?1", params![id, motivo])?;
    crate::commands::contabilidad::eliminar_asientos_de_documento(&conn, "pago_asignacion", id)?;
    recalcular_estado_pago(&conn, pago_id)?;
    Ok(())
}
