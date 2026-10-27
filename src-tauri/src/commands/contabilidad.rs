/// Módulo de Contabilidad (Fase 1) — partida doble según PGC-PYMES (RD
/// 1515/2007), activable por titular. Genera asientos automáticos al emitir
/// facturas, registrar gastos, cobros y pagos (y al aplicar estos últimos a
/// una factura/gasto), además de permitir asientos manuales independientes
/// y exportar el libro diario para la asesoría.
///
/// Los asientos generados automáticamente a partir de una operación
/// (factura, gasto, cobro, pago, o la asignación de un cobro/pago a su
/// factura/gasto) desaparecen por completo —borrado físico del asiento y
/// sus apuntes, incluida cualquier reversa que ya tuviera— tanto si esa
/// operación se borra de verdad como si simplemente se deshace/anula de
/// forma lógica (el documento se queda marcado `anulado` en su tabla, pero
/// no hay razón contable para conservar un asiento de algo que, dentro de
/// la propia aplicación, se está retractando como si no hubiera ocurrido).
/// Esto es distinto de anular un asiento ya confirmado directamente desde
/// el libro diario (`anular_asiento`), que sí genera una reversa (Debe/
/// Haber intercambiados): ahí el asiento no tiene una operación que
/// deshacer, así que borrarlo sin más perdería la referencia contable.
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

// ── Plan de cuentas ──────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct CuentaContableItem {
    pub id:         i64,
    pub titular_id: i64,
    pub codigo:     String,
    pub nombre:     String,
    pub naturaleza: String,
    pub grupo:      i64,
    pub activa:     bool,
    /// Para la Fase 2 (modelos 111/303): qué suma de IVA/retención
    /// representa esta cuenta, si alguna.
    pub rol_fiscal: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CuentaContableInput {
    pub codigo:     String,
    pub nombre:     String,
    pub naturaleza: String,
    pub grupo:      i64,
    pub rol_fiscal: Option<String>,
}

fn map_cuenta(row: &rusqlite::Row) -> rusqlite::Result<CuentaContableItem> {
    Ok(CuentaContableItem {
        id: row.get(0)?, titular_id: row.get(1)?, codigo: row.get(2)?,
        nombre: row.get(3)?, naturaleza: row.get(4)?, grupo: row.get(5)?, activa: row.get(6)?,
        rol_fiscal: row.get(7)?,
    })
}

const CUENTA_COLS: &str = "id, titular_id, codigo, nombre, naturaleza, grupo, activa, rol_fiscal";

#[tauri::command]
pub fn listar_plan_cuentas(titular_id: i64, incluir_inactivas: Option<bool>, state: State<DbState>) -> Result<Vec<CuentaContableItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let filtro = if incluir_inactivas.unwrap_or(false) { "" } else { "AND activa = 1" };
    let sql = format!(
        "SELECT {} FROM cuenta_contable WHERE titular_id = ?1 {} ORDER BY codigo",
        CUENTA_COLS, filtro
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![titular_id], map_cuenta)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn exportar_plan_cuentas_pdf(titular_id: i64, incluir_inactivas: Option<bool>, app: tauri::AppHandle, state: State<DbState>) -> Result<(), AppError> {
    use tauri::Manager;
    use tauri_plugin_opener::OpenerExt;

    let conn = state.0.lock().unwrap();
    let filtro = if incluir_inactivas.unwrap_or(false) { "" } else { "AND activa = 1" };
    let sql = format!("SELECT {} FROM cuenta_contable WHERE titular_id = ?1 {} ORDER BY codigo", CUENTA_COLS, filtro);
    let mut stmt = conn.prepare(&sql)?;
    let items: Vec<CuentaContableItem> = stmt.query_map(params![titular_id], map_cuenta)?.collect::<rusqlite::Result<Vec<_>>>()?;
    let titular_nombre: Option<String> = conn.query_row(
        "SELECT nombre FROM titular WHERE id = ?1", params![titular_id], |r| r.get(0),
    ).ok();

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_plan_cuentas(&items, titular_nombre.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

fn validar_codigo_cuenta(codigo: &str) -> Result<(), AppError> {
    if codigo.is_empty() || codigo.len() > 8 || !codigo.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError {
            codigo:  "CODIGO_INVALIDO".into(),
            mensaje: "El código de cuenta debe contener solo dígitos, con un máximo de 8.".into(),
        });
    }
    Ok(())
}

#[tauri::command]
pub fn crear_cuenta_contable(titular_id: i64, data: CuentaContableInput, state: State<DbState>) -> Result<CuentaContableItem, AppError> {
    validar_codigo_cuenta(&data.codigo)?;
    let conn = state.0.lock().unwrap();
    match conn.execute(
        "INSERT INTO cuenta_contable (titular_id, codigo, nombre, naturaleza, grupo, activa, rol_fiscal)
         VALUES (?1,?2,?3,?4,?5,1,?6)",
        params![titular_id, data.codigo, data.nombre, data.naturaleza, data.grupo, data.rol_fiscal],
    ) {
        Ok(_) => {}
        Err(e) if crate::db::es_violacion_unique(&e) => return Err(AppError {
            codigo:  "CODIGO_DUPLICADO".into(),
            mensaje: format!("Ya existe una cuenta con el código {} en el plan de cuentas de este titular.", data.codigo),
        }),
        Err(e) => return Err(e.into()),
    }
    let id = conn.last_insert_rowid();
    Ok(conn.query_row(&format!("SELECT {} FROM cuenta_contable WHERE id = ?1", CUENTA_COLS), params![id], map_cuenta)?)
}

#[tauri::command]
pub fn actualizar_cuenta_contable(id: i64, data: CuentaContableInput, state: State<DbState>) -> Result<(), AppError> {
    validar_codigo_cuenta(&data.codigo)?;
    let conn = state.0.lock().unwrap();
    match conn.execute(
        "UPDATE cuenta_contable SET codigo=?1, nombre=?2, naturaleza=?3, grupo=?4, rol_fiscal=?5 WHERE id=?6",
        params![data.codigo, data.nombre, data.naturaleza, data.grupo, data.rol_fiscal, id],
    ) {
        Ok(_) => Ok(()),
        Err(e) if crate::db::es_violacion_unique(&e) => Err(AppError {
            codigo:  "CODIGO_DUPLICADO".into(),
            mensaje: format!("Ya existe otra cuenta con el código {} en el plan de cuentas de este titular.", data.codigo),
        }),
        Err(e) => Err(e.into()),
    }
}

#[tauri::command]
pub fn archivar_cuenta_contable(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute("UPDATE cuenta_contable SET activa = 0 WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn restaurar_cuenta_contable(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute("UPDATE cuenta_contable SET activa = 1 WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_cuenta_contable(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match conn.execute("DELETE FROM cuenta_contable WHERE id = ?1", params![id]) {
        Ok(_) => Ok(()),
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: esta cuenta tiene apuntes contables, proveedores o arrendatarios vinculados. Archívala en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

#[derive(Debug, Serialize)]
pub struct ApunteExtractoItem {
    pub asiento_id: i64,
    pub fecha:      String,
    pub numero:     Option<i64>,
    pub concepto:   String,
    pub estado:     String,
    pub debe:       i64,
    pub haber:      i64,
}

/// Movimientos de una cuenta (libro mayor) — usado tanto al hacer clic sobre
/// ella en el plan de cuentas como al exportar su PDF. Incluye asientos
/// anulados junto a su reversa (ambos visibles, se cancelan entre sí en el saldo).
fn obtener_apuntes_cuenta(conn: &Connection, cuenta_id: i64, desde: Option<&str>, hasta: Option<&str>) -> rusqlite::Result<Vec<ApunteExtractoItem>> {
    let mut condiciones = vec!["ap.cuenta_id = ?1".to_string(), "a.estado != 'borrador'".to_string()];
    let mut valores: Vec<Box<dyn rusqlite::ToSql>> = vec![Box::new(cuenta_id)];
    if let Some(d) = desde.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha >= ?{}", valores.len() + 1));
        valores.push(Box::new(d.to_string()));
    }
    if let Some(h) = hasta.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha <= ?{}", valores.len() + 1));
        valores.push(Box::new(h.to_string()));
    }

    let sql = format!(
        "SELECT a.id, a.fecha, a.numero, a.concepto, a.estado, ap.debe, ap.haber
         FROM apunte_contable ap JOIN asiento_contable a ON a.id = ap.asiento_id
         WHERE {}
         ORDER BY a.fecha, a.numero, ap.id",
        condiciones.join(" AND ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let params_ref: Vec<&dyn rusqlite::ToSql> = valores.iter().map(|b| b.as_ref()).collect();
    let rows = stmt.query_map(params_ref.as_slice(), |r| Ok(ApunteExtractoItem {
        asiento_id: r.get(0)?, fecha: r.get(1)?, numero: r.get(2)?, concepto: r.get(3)?,
        estado: r.get(4)?, debe: r.get(5)?, haber: r.get(6)?,
    }))?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
}

#[tauri::command]
pub fn listar_apuntes_cuenta(cuenta_id: i64, desde: Option<String>, hasta: Option<String>, state: State<DbState>) -> Result<Vec<ApunteExtractoItem>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(obtener_apuntes_cuenta(&conn, cuenta_id, desde.as_deref(), hasta.as_deref())?)
}

#[tauri::command]
pub fn exportar_libro_mayor_pdf(
    cuenta_id: i64,
    desde: Option<String>,
    hasta: Option<String>,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    use tauri::Manager;
    use tauri_plugin_opener::OpenerExt;

    let conn = state.0.lock().unwrap();
    let (codigo, nombre): (String, String) = conn.query_row(
        "SELECT codigo, nombre FROM cuenta_contable WHERE id = ?1", params![cuenta_id], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let items = obtener_apuntes_cuenta(&conn, cuenta_id, desde.as_deref(), hasta.as_deref())?;

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_libro_mayor(&codigo, &nombre, &items, desde.as_deref(), hasta.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

// ── Activación por titular ───────────────────────────────────────

fn copiar_plantilla_plan_cuentas(conn: &Connection, titular_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO cuenta_contable (titular_id, codigo, nombre, naturaleza, grupo, plantilla_id, activa, rol_fiscal)
         SELECT ?1, codigo, nombre, naturaleza, grupo, id, 1, rol_fiscal FROM cuenta_contable_plantilla",
        params![titular_id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn activar_contabilidad(titular_id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let tiene_cuentas: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM cuenta_contable WHERE titular_id = ?1)", params![titular_id], |r| r.get(0),
    )?;
    if !tiene_cuentas {
        copiar_plantilla_plan_cuentas(&conn, titular_id)?;
    }
    conn.execute("UPDATE titular SET contabilidad_activa = 1 WHERE id = ?1", params![titular_id])?;
    Ok(())
}

#[tauri::command]
pub fn desactivar_contabilidad(titular_id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute("UPDATE titular SET contabilidad_activa = 0 WHERE id = ?1", params![titular_id])?;
    Ok(())
}

// ── Generación y anulación automática (llamadas desde economico.rs) ──

/// Una línea de apunte a insertar. `cuenta_codigo` se resuelve contra el
/// plan de cuentas del titular en el momento de generar el asiento.
pub struct ApunteNuevo {
    pub cuenta_codigo:  String,
    pub debe:           i64,
    pub haber:          i64,
    pub concepto_linea: Option<String>,
}

impl ApunteNuevo {
    /// Construye una línea a partir de un importe con signo relativo al
    /// "lado natural" de la cuenta (`lado_natural_debe = true` para una
    /// cuenta que normalmente carga en el Debe, como 430 o 621; `false`
    /// para una que normalmente recibe en el Haber, como 752 o 477).
    /// Si el importe es negativo (p. ej. una factura rectificativa en
    /// abono), la línea se coloca automáticamente en el lado contrario,
    /// para no violar nunca la restricción debe>0 XOR haber>0.
    pub fn con_signo(cuenta_codigo: &str, importe_lado_natural: i64, lado_natural_debe: bool) -> Self {
        let importe_abs = importe_lado_natural.abs();
        let es_debe = if importe_lado_natural >= 0 { lado_natural_debe } else { !lado_natural_debe };
        ApunteNuevo {
            cuenta_codigo: cuenta_codigo.to_string(),
            debe:  if es_debe { importe_abs } else { 0 },
            haber: if es_debe { 0 } else { importe_abs },
            concepto_linea: None,
        }
    }
}

/// Resuelve la cuenta contable para IVA o retención buscando, entre las
/// cuentas activas del titular con el `rol_fiscal` indicado, aquella cuyo
/// Obtiene la cuenta con el `codigo` dado para el titular, creándola si no
/// existe. Devuelve el mismo `codigo` en ambos casos.
pub fn obtener_o_crear_cuenta(
    conn: &Connection,
    titular_id: i64,
    codigo: &str,
    nombre: &str,
    naturaleza: &str,
    rol_fiscal: Option<&str>,
) -> Result<String, AppError> {
    let existe: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM cuenta_contable WHERE titular_id = ?1 AND codigo = ?2)",
        params![titular_id, codigo],
        |r| r.get(0),
    )?;
    if !existe {
        // `grupo` es NOT NULL (primer dígito del código PGC, ver
        // cuenta_contable_plantilla) — sin él el INSERT fallaba en
        // silencio y el resto de la función caía al código de grupo
        // (p. ej. "410" sin dígitos), que no es una cuenta posteable.
        let grupo: i64 = codigo.chars().next().and_then(|c| c.to_digit(10)).map(|d| d as i64).unwrap_or(4);
        conn.execute(
            "INSERT INTO cuenta_contable (titular_id, codigo, nombre, naturaleza, grupo, rol_fiscal, activa) \
             VALUES (?1,?2,?3,?4,?5,?6,1)",
            params![titular_id, codigo, nombre, naturaleza, grupo, rol_fiscal],
        )?;
    }
    Ok(codigo.to_string())
}

/// código termina en los dos dígitos del porcentaje (p. ej. IVA 21 % →
/// "21", retención 19 % → "19"). Así, una subcuenta de 8 dígitos como
/// "47700021" queda automáticamente asociada al 21 % de IVA repercutido en
/// cuanto se le marca el rol fiscal correspondiente — sin más configuración.
/// Si no hay ninguna coincidencia (y el prefijo es "472"/"477"), auto-crea
/// la cuenta con el código `prefijo + porcentaje_en_5_digitos`.
pub fn resolver_cuenta_iva(
    conn: &Connection,
    titular_id: i64,
    rol_fiscal: &str,
    porcentaje_centesimas: Option<i64>,
    fallback: &str,
) -> String {
    if let Some(centesimas) = porcentaje_centesimas.filter(|&v| v > 0) {
        let pct = centesimas / 100;
        let sufijo = format!("{:02}", pct);
        if let Ok(codigo) = conn.query_row(
            "SELECT codigo FROM cuenta_contable \
             WHERE titular_id = ?1 AND rol_fiscal = ?2 AND activa = 1 \
             AND SUBSTR(codigo, -2) = ?3 ORDER BY codigo LIMIT 1",
            params![titular_id, rol_fiscal, sufijo],
            |r| r.get::<_, String>(0),
        ) {
            return codigo;
        }
        // Auto-crear solo para cuentas de IVA (prefijos "472" y "477")
        if fallback.len() == 3 && (fallback == "472" || fallback == "477") {
            let codigo = format!("{}{:05}", fallback, pct);
            let tipo = if rol_fiscal.contains("soportado") { "soportado" }
                       else if rol_fiscal.contains("repercutido") { "repercutido" }
                       else { "IVA" };
            let nombre = format!("HP IVA {} {}%", tipo, pct);
            let naturaleza = if fallback == "472" { "deudora" } else { "acreedora" };
            if let Ok(c) = obtener_o_crear_cuenta(conn, titular_id, &codigo, &nombre, naturaleza, Some(rol_fiscal)) {
                return c;
            }
        }
    }
    fallback.to_string()
}

/// Resuelve la cuenta contable activa con el `rol_fiscal` indicado, sin
/// distinguir por porcentaje (a diferencia de `resolver_cuenta_iva`) —
/// usada donde no hay un tipo/porcentaje almacenado por operación, como la
/// retención practicada a proveedores. Si hay varias, se queda con la de
/// código más bajo; si no hay ninguna, devuelve el `fallback`.
pub fn resolver_cuenta_por_rol_fiscal(conn: &Connection, titular_id: i64, rol_fiscal: &str, fallback: &str) -> String {
    conn.query_row(
        "SELECT codigo FROM cuenta_contable WHERE titular_id = ?1 AND rol_fiscal = ?2 AND activa = 1 ORDER BY codigo LIMIT 1",
        params![titular_id, rol_fiscal],
        |r| r.get::<_, String>(0),
    ).unwrap_or_else(|_| fallback.to_string())
}

/// Genera (si la contabilidad está activa para el titular) un asiento
/// `confirmado` con las líneas dadas, ignorando las de importe 0. Si el
/// módulo está desactivado, no hace nada y devuelve `Ok(None)`.
pub fn generar_asiento_automatico(
    conn: &Connection,
    titular_id: i64,
    fecha: &str,
    concepto: &str,
    origen: &str,
    documento_origen_tipo: &str,
    documento_origen_id: i64,
    apuntes: Vec<ApunteNuevo>,
) -> Result<Option<i64>, AppError> {
    let activa: bool = conn.query_row(
        "SELECT contabilidad_activa FROM titular WHERE id = ?1", params![titular_id], |r| r.get(0),
    )?;
    if !activa {
        return Ok(None);
    }

    let apuntes: Vec<ApunteNuevo> = apuntes.into_iter().filter(|a| a.debe != 0 || a.haber != 0).collect();
    if apuntes.is_empty() {
        return Ok(None);
    }

    // Resolver y validar TODAS las cuentas antes de crear nada: si una falla
    // (no existe, o no es una subcuenta de 8 dígitos), la operación entera se
    // cancela sin dejar un asiento a medias con numeración ya consumida.
    let mut resueltos: Vec<(i64, &ApunteNuevo)> = Vec::with_capacity(apuntes.len());
    for ap in &apuntes {
        let (cuenta_id, codigo, nombre): (i64, String, String) = conn.query_row(
            "SELECT id, codigo, nombre FROM cuenta_contable WHERE titular_id = ?1 AND codigo = ?2 AND activa = 1",
            params![titular_id, ap.cuenta_codigo],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        ).map_err(|_| AppError {
            codigo:  "CUENTA_NO_ENCONTRADA".into(),
            mensaje: format!(
                "No se encuentra la cuenta contable {} activa en el plan de cuentas de este titular.",
                ap.cuenta_codigo
            ),
        })?;
        if codigo.chars().count() != 8 {
            return Err(AppError {
                codigo:  "CUENTA_NO_POSTEABLE".into(),
                mensaje: format!(
                    "La cuenta {} ({}) no es una subcuenta de 8 dígitos. Los asientos solo admiten cuentas de 8 dígitos: crea una subcuenta bajo {} en el Plan contable antes de continuar.",
                    codigo, nombre, codigo
                ),
            });
        }
        resueltos.push((cuenta_id, ap));
    }

    let ejercicio: i64 = conn.query_row(
        "SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha], |r| r.get(0),
    )?;
    let numero = siguiente_numero_asiento(conn, titular_id, ejercicio)?;

    conn.execute(
        "INSERT INTO asiento_contable (titular_id, ejercicio, numero, fecha, concepto, origen,
             documento_origen_tipo, documento_origen_id, estado)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'confirmado')",
        params![titular_id, ejercicio, numero, fecha, concepto, origen, documento_origen_tipo, documento_origen_id],
    )?;
    let asiento_id = conn.last_insert_rowid();

    for (pos, (cuenta_id, ap)) in resueltos.into_iter().enumerate() {
        let concepto_apunte = ap.concepto_linea.as_deref().unwrap_or(concepto);
        conn.execute(
            "INSERT INTO apunte_contable (asiento_id, cuenta_id, debe, haber, concepto_linea, orden)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![asiento_id, cuenta_id, ap.debe, ap.haber, concepto_apunte, pos as i64],
        )?;
    }
    Ok(Some(asiento_id))
}

/// Usado solo por `anular_asiento` (anulación manual de un asiento ya
/// confirmado desde el propio libro diario): busca el asiento `confirmado`
/// de ese documento origen y, si existe, genera su reversa (Debe/Haber
/// intercambiados) y marca el original como `anulado`. Si no hay ningún
/// asiento (p. ej. el módulo no estaba activo cuando ocurrió el hecho
/// original), no hace nada. Las anulaciones de la propia operación de
/// negocio (cobro/pago/asignación) usan en su lugar
/// `eliminar_asientos_de_documento`, que borra el asiento sin reversa.
pub fn anular_asiento_de_documento(
    conn: &Connection,
    documento_origen_tipo: &str,
    documento_origen_id: i64,
    motivo: &str,
) -> Result<Option<i64>, AppError> {
    let original: Option<(i64, i64, String)> = conn.query_row(
        "SELECT id, titular_id, numero FROM asiento_contable
         WHERE documento_origen_tipo = ?1 AND documento_origen_id = ?2 AND estado = 'confirmado'",
        params![documento_origen_tipo, documento_origen_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, Option<i64>>(2)?.map(|n| n.to_string()).unwrap_or_default())),
    ).ok();

    let Some((original_id, titular_id, numero_str)) = original else { return Ok(None) };

    let mut stmt = conn.prepare(
        "SELECT cuenta_id, debe, haber, concepto_linea, orden FROM apunte_contable WHERE asiento_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(i64, i64, i64, Option<String>, i64)> = stmt.query_map(params![original_id], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
    })?.collect::<rusqlite::Result<Vec<_>>>()?;

    let fecha_hoy: String = conn.query_row("SELECT date('now')", [], |r| r.get(0))?;
    let ejercicio: i64 = conn.query_row("SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha_hoy], |r| r.get(0))?;
    let numero_reversa = siguiente_numero_asiento(conn, titular_id, ejercicio)?;
    let concepto = format!("Anulación de asiento nº {} — {}", numero_str, motivo);

    conn.execute(
        "INSERT INTO asiento_contable (titular_id, ejercicio, numero, fecha, concepto, origen,
             documento_origen_tipo, documento_origen_id, estado, asiento_reversa_de_id)
         VALUES (?1,?2,?3,?4,?5,'reversa',?6,?7,'confirmado',?8)",
        params![titular_id, ejercicio, numero_reversa, fecha_hoy, concepto, documento_origen_tipo, documento_origen_id, original_id],
    )?;
    let reversa_id = conn.last_insert_rowid();

    for (cuenta_id, debe, haber, concepto_linea, orden) in lineas {
        // Debe/Haber intercambiados respecto al asiento original.
        conn.execute(
            "INSERT INTO apunte_contable (asiento_id, cuenta_id, debe, haber, concepto_linea, orden)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![reversa_id, cuenta_id, haber, debe, concepto_linea, orden],
        )?;
    }

    conn.execute(
        "UPDATE asiento_contable SET estado = 'anulado', motivo_anulacion = ?2,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![original_id, motivo],
    )?;

    Ok(Some(reversa_id))
}

/// Borrado físico: se usa tanto cuando el propio documento origen se borra
/// de verdad como cuando se deshace/anula lógicamente la operación que
/// generó el asiento (p. ej. anular un cobro o una asignación de cobro) —
/// en ambos casos el asiento automático debe desaparecer sin dejar rastro
/// (a diferencia de anular un asiento manual desde el libro diario, que sí
/// genera una reversa). Borra también cualquier reversa que ya tuviera
/// (comparte el mismo documento_origen_tipo/id).
pub fn eliminar_asientos_de_documento(
    conn: &Connection,
    documento_origen_tipo: &str,
    documento_origen_id: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM apunte_contable WHERE asiento_id IN
         (SELECT id FROM asiento_contable WHERE documento_origen_tipo = ?1 AND documento_origen_id = ?2)",
        params![documento_origen_tipo, documento_origen_id],
    )?;
    conn.execute(
        "DELETE FROM asiento_contable WHERE documento_origen_tipo = ?1 AND documento_origen_id = ?2",
        params![documento_origen_tipo, documento_origen_id],
    )?;
    Ok(())
}

fn siguiente_numero_asiento(conn: &Connection, titular_id: i64, ejercicio: i64) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO serie_asiento (titular_id, ejercicio, ultimo_numero) VALUES (?1,?2,0)
         ON CONFLICT (titular_id, ejercicio) DO NOTHING",
        params![titular_id, ejercicio],
    )?;
    conn.execute(
        "UPDATE serie_asiento SET ultimo_numero = ultimo_numero + 1 WHERE titular_id = ?1 AND ejercicio = ?2",
        params![titular_id, ejercicio],
    )?;
    conn.query_row(
        "SELECT ultimo_numero FROM serie_asiento WHERE titular_id = ?1 AND ejercicio = ?2",
        params![titular_id, ejercicio],
        |r| r.get(0),
    )
}

// ── Asientos manuales ─────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct AsientoListItem {
    pub id:         i64,
    pub titular_id: i64,
    pub ejercicio:  i64,
    pub numero:     Option<i64>,
    pub fecha:      String,
    pub concepto:   String,
    pub origen:     String,
    pub estado:     String,
    pub total_debe:  i64,
    pub total_haber: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ApunteLinea {
    pub id:             i64,
    pub cuenta_codigo:  String,
    pub cuenta_nombre:  String,
    pub concepto_linea: Option<String>,
    pub debe:           i64,
    pub haber:          i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AsientoConLineas {
    pub id:          i64,
    pub titular_id:  i64,
    pub ejercicio:   i64,
    pub numero:      Option<i64>,
    pub fecha:       String,
    pub concepto:    String,
    pub origen:      String,
    pub estado:      String,
    pub total_debe:  i64,
    pub total_haber: i64,
    pub apuntes:     Vec<ApunteLinea>,
}

#[derive(Debug, Serialize)]
pub struct ApunteItem {
    pub id:             i64,
    pub cuenta_id:      i64,
    pub cuenta_codigo:  String,
    pub cuenta_nombre:  String,
    pub debe:           i64,
    pub haber:          i64,
    pub concepto_linea: Option<String>,
    pub orden:          i64,
}

#[derive(Debug, Serialize)]
pub struct AsientoDetalle {
    pub id:               i64,
    pub titular_id:       i64,
    pub ejercicio:        i64,
    pub numero:           Option<i64>,
    pub fecha:            String,
    pub concepto:         String,
    pub origen:           String,
    pub estado:           String,
    pub motivo_anulacion: Option<String>,
    pub apuntes:          Vec<ApunteItem>,
}

#[derive(Debug, Deserialize)]
pub struct NuevoAsientoManualInput {
    pub titular_id: i64,
    pub fecha:      String,
    pub concepto:   String,
}

#[derive(Debug, Deserialize)]
pub struct ApunteInput {
    pub cuenta_id:      i64,
    pub debe:           i64,  // céntimos
    pub haber:          i64,  // céntimos
    pub concepto_linea: Option<String>,
}

fn fetch_asiento_detalle(conn: &Connection, id: i64) -> Result<AsientoDetalle, AppError> {
    let (titular_id, ejercicio, numero, fecha, concepto, origen, estado, motivo_anulacion): (
        i64, i64, Option<i64>, String, String, String, String, Option<String>,
    ) = conn.query_row(
        "SELECT titular_id, ejercicio, numero, fecha, concepto, origen, estado, motivo_anulacion
         FROM asiento_contable WHERE id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
    )?;
    let mut stmt = conn.prepare(
        "SELECT ap.id, ap.cuenta_id, c.codigo, c.nombre, ap.debe, ap.haber, ap.concepto_linea, ap.orden
         FROM apunte_contable ap JOIN cuenta_contable c ON c.id = ap.cuenta_id
         WHERE ap.asiento_id = ?1 ORDER BY ap.orden",
    )?;
    let apuntes = stmt.query_map(params![id], |r| Ok(ApunteItem {
        id: r.get(0)?, cuenta_id: r.get(1)?, cuenta_codigo: r.get(2)?, cuenta_nombre: r.get(3)?,
        debe: r.get(4)?, haber: r.get(5)?, concepto_linea: r.get(6)?, orden: r.get(7)?,
    }))?.collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(AsientoDetalle { id, titular_id, ejercicio, numero, fecha, concepto, origen, estado, motivo_anulacion, apuntes })
}

#[tauri::command]
pub fn crear_asiento_manual(data: NuevoAsientoManualInput, state: State<DbState>) -> Result<AsientoDetalle, AppError> {
    let conn = state.0.lock().unwrap();
    let ejercicio: i64 = conn.query_row(
        "SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![data.fecha], |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO asiento_contable (titular_id, ejercicio, numero, fecha, concepto, origen, estado)
         VALUES (?1,?2,NULL,?3,?4,'manual','borrador')",
        params![data.titular_id, ejercicio, data.fecha, data.concepto],
    )?;
    let id = conn.last_insert_rowid();
    fetch_asiento_detalle(&conn, id)
}

#[tauri::command]
pub fn obtener_asiento(id: i64, state: State<DbState>) -> Result<AsientoDetalle, AppError> {
    let conn = state.0.lock().unwrap();
    fetch_asiento_detalle(&conn, id)
}

#[tauri::command]
pub fn buscar_asiento_por_numero(titular_id: i64, numero: i64, state: State<DbState>) -> Result<Option<AsientoDetalle>, AppError> {
    let conn = state.0.lock().unwrap();
    let id: Option<i64> = conn.query_row(
        "SELECT id FROM asiento_contable WHERE titular_id = ?1 AND numero = ?2 ORDER BY ejercicio DESC LIMIT 1",
        params![titular_id, numero],
        |r| r.get(0),
    ).optional()?;
    match id {
        None => Ok(None),
        Some(id) => Ok(Some(fetch_asiento_detalle(&conn, id)?)),
    }
}

#[derive(Debug, Serialize)]
pub struct VecinosAsiento {
    pub anterior: Option<i64>,
    pub siguiente: Option<i64>,
}

#[tauri::command]
pub fn vecinos_asiento(titular_id: i64, numero: i64, state: State<DbState>) -> Result<VecinosAsiento, AppError> {
    let conn = state.0.lock().unwrap();
    let anterior: Option<i64> = conn.query_row(
        "SELECT numero FROM asiento_contable WHERE titular_id = ?1 AND numero < ?2 AND numero IS NOT NULL ORDER BY numero DESC LIMIT 1",
        params![titular_id, numero],
        |r| r.get(0),
    ).optional()?;
    let siguiente: Option<i64> = conn.query_row(
        "SELECT numero FROM asiento_contable WHERE titular_id = ?1 AND numero > ?2 AND numero IS NOT NULL ORDER BY numero ASC LIMIT 1",
        params![titular_id, numero],
        |r| r.get(0),
    ).optional()?;
    Ok(VecinosAsiento { anterior, siguiente })
}

#[tauri::command]
pub fn exportar_asiento_pdf(id: i64, app: tauri::AppHandle, state: State<DbState>) -> Result<(), AppError> {
    use tauri::Manager;
    use tauri_plugin_opener::OpenerExt;

    let conn = state.0.lock().unwrap();
    let detalle = fetch_asiento_detalle(&conn, id)?;
    let titular_nombre: Option<String> = conn.query_row(
        "SELECT nombre FROM titular WHERE id = ?1", params![detalle.titular_id], |r| r.get(0),
    ).ok();

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_asiento(&detalle, titular_nombre.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

fn obtener_asientos(
    conn: &Connection,
    titular_id: i64,
    desde:      Option<&str>,
    hasta:      Option<&str>,
    origen:     Option<&str>,
    cuenta_id:  Option<i64>,
    estado:     Option<&str>,
) -> rusqlite::Result<Vec<AsientoListItem>> {
    let mut condiciones = vec!["a.titular_id = ?1".to_string()];
    let mut valores: Vec<Box<dyn rusqlite::ToSql>> = vec![Box::new(titular_id)];

    if let Some(d) = desde.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha >= ?{}", valores.len() + 1));
        valores.push(Box::new(d.to_string()));
    }
    if let Some(h) = hasta.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha <= ?{}", valores.len() + 1));
        valores.push(Box::new(h.to_string()));
    }
    if let Some(o) = origen.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.origen = ?{}", valores.len() + 1));
        valores.push(Box::new(o.to_string()));
    }
    if let Some(e) = estado.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.estado = ?{}", valores.len() + 1));
        valores.push(Box::new(e.to_string()));
    }
    if let Some(cid) = cuenta_id {
        condiciones.push(format!("EXISTS (SELECT 1 FROM apunte_contable ap2 WHERE ap2.asiento_id = a.id AND ap2.cuenta_id = ?{})", valores.len() + 1));
        valores.push(Box::new(cid));
    }

    let sql = format!(
        "SELECT a.id, a.titular_id, a.ejercicio, a.numero, a.fecha, a.concepto, a.origen, a.estado,
                COALESCE((SELECT SUM(debe)  FROM apunte_contable WHERE asiento_id = a.id), 0),
                COALESCE((SELECT SUM(haber) FROM apunte_contable WHERE asiento_id = a.id), 0)
         FROM asiento_contable a
         WHERE {}
         ORDER BY a.fecha DESC, a.id DESC
         LIMIT 500",
        condiciones.join(" AND ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let params_ref: Vec<&dyn rusqlite::ToSql> = valores.iter().map(|b| b.as_ref()).collect();
    let rows = stmt.query_map(params_ref.as_slice(), |r| Ok(AsientoListItem {
        id: r.get(0)?, titular_id: r.get(1)?, ejercicio: r.get(2)?, numero: r.get(3)?,
        fecha: r.get(4)?, concepto: r.get(5)?, origen: r.get(6)?, estado: r.get(7)?,
        total_debe: r.get(8)?, total_haber: r.get(9)?,
    }))?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
}

#[tauri::command]
pub fn listar_asientos(
    titular_id: i64,
    desde:      Option<String>,
    hasta:      Option<String>,
    origen:     Option<String>,
    cuenta_id:  Option<i64>,
    estado:     Option<String>,
    state: State<DbState>,
) -> Result<Vec<AsientoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(obtener_asientos(&conn, titular_id, desde.as_deref(), hasta.as_deref(), origen.as_deref(), cuenta_id, estado.as_deref())?)
}

#[tauri::command]
pub fn listar_asientos_con_lineas(
    titular_id: i64,
    desde:      Option<String>,
    hasta:      Option<String>,
    origen:     Option<String>,
    estado:     Option<String>,
    state: State<DbState>,
) -> Result<Vec<AsientoConLineas>, AppError> {
    let conn = state.0.lock().unwrap();
    let base = obtener_asientos(&conn, titular_id, desde.as_deref(), hasta.as_deref(), origen.as_deref(), None, estado.as_deref())?;
    if base.is_empty() { return Ok(vec![]); }

    // Construir IN (?1, ?2, …) con los IDs de los asientos ya filtrados
    let placeholders: String = base.iter().enumerate().map(|(i, _)| format!("?{}", i + 1)).collect::<Vec<_>>().join(",");
    let sql = format!(
        "SELECT ap.asiento_id, ap.id, c.codigo, c.nombre, ap.concepto_linea, ap.debe, ap.haber
         FROM apunte_contable ap JOIN cuenta_contable c ON c.id = ap.cuenta_id
         WHERE ap.asiento_id IN ({})
         ORDER BY ap.asiento_id, ap.orden",
        placeholders
    );
    let ids: Vec<i64> = base.iter().map(|a| a.id).collect();
    let params_ref: Vec<&dyn rusqlite::ToSql> = ids.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
    let mut stmt = conn.prepare(&sql)?;
    let apuntes_raw = stmt.query_map(params_ref.as_slice(), |r| Ok((
        r.get::<_, i64>(0)?,
        ApunteLinea {
            id: r.get(1)?, cuenta_codigo: r.get(2)?, cuenta_nombre: r.get(3)?,
            concepto_linea: r.get(4)?, debe: r.get(5)?, haber: r.get(6)?,
        },
    )))?.collect::<rusqlite::Result<Vec<_>>>()?;

    // Agrupar apuntes por asiento_id usando un índice posicional
    use std::collections::HashMap;
    let mut mapa: HashMap<i64, Vec<ApunteLinea>> = HashMap::new();
    for (asiento_id, ap) in apuntes_raw {
        mapa.entry(asiento_id).or_default().push(ap);
    }

    Ok(base.into_iter().map(|a| {
        let apuntes = mapa.remove(&a.id).unwrap_or_default();
        AsientoConLineas {
            id: a.id, titular_id: a.titular_id, ejercicio: a.ejercicio,
            numero: a.numero, fecha: a.fecha, concepto: a.concepto,
            origen: a.origen, estado: a.estado,
            total_debe: a.total_debe, total_haber: a.total_haber,
            apuntes,
        }
    }).collect())
}

#[tauri::command]
pub fn exportar_libro_diario_pdf(
    titular_id: i64,
    items:      Vec<AsientoConLineas>,
    desde:      Option<String>,
    hasta:      Option<String>,
    app: tauri::AppHandle,
    state: State<DbState>,
) -> Result<(), AppError> {
    use tauri::Manager;
    use tauri_plugin_opener::OpenerExt;

    let conn = state.0.lock().unwrap();
    let titular_nombre: Option<String> = conn.query_row(
        "SELECT nombre FROM titular WHERE id = ?1", params![titular_id], |r| r.get(0),
    ).ok();

    let carpeta = app.path().app_data_dir()
        .map_err(|e| AppError { codigo: "IO_ERROR".into(), mensaje: e.to_string() })?
        .join("informes");

    let ruta = crate::pdf::generar_pdf_libro_diario(&items, titular_nombre.as_deref(), desde.as_deref(), hasta.as_deref(), &carpeta)?;

    app.opener().open_path(ruta.to_string_lossy().to_string(), None::<String>)
        .map_err(|e| AppError { codigo: "ERROR_ABRIR".into(), mensaje: e.to_string() })?;

    Ok(())
}

fn exigir_borrador(conn: &Connection, asiento_id: i64) -> Result<(), AppError> {
    let estado: String = conn.query_row(
        "SELECT estado FROM asiento_contable WHERE id = ?1", params![asiento_id], |r| r.get(0),
    )?;
    if estado != "borrador" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Solo se puede modificar un asiento en borrador.".into(),
        });
    }
    Ok(())
}

/// Más permisivo que `exigir_borrador`: permite editar las líneas (cuenta,
/// importes, altas y bajas) de un asiento ya confirmado — para poder
/// corregir un error sin tener que anularlo y rehacerlo — pero no de uno ya
/// anulado, porque su reversa es una fotografía de sus líneas en el momento
/// de anular; editarlas después descuadraría esa pareja original/reversa.
fn exigir_editable(conn: &Connection, asiento_id: i64) -> Result<(), AppError> {
    let estado: String = conn.query_row(
        "SELECT estado FROM asiento_contable WHERE id = ?1", params![asiento_id], |r| r.get(0),
    )?;
    if estado == "anulado" {
        return Err(AppError {
            codigo:  "ASIENTO_ANULADO".into(),
            mensaje: "Este asiento está anulado y no se puede editar — su reversa quedaría descuadrada. Crea un asiento manual si hace falta corregir algo más.".into(),
        });
    }
    Ok(())
}

/// Un apunte solo puede ir a una subcuenta de 8 dígitos (nunca a una cuenta
/// de grupo/subgrupo como 430 o 473): así el plan de cuentas puede tener
/// cuentas "cabecera" de cualquier longitud, pero todo lo que realmente
/// mueve importes queda siempre al mismo nivel de detalle. No afecta a
/// apuntes ya existentes (reversas, histórico) — solo se exige al crear o
/// modificar uno nuevo.
fn exigir_cuenta_postable(conn: &Connection, cuenta_id: i64) -> Result<(), AppError> {
    let (codigo, nombre): (String, String) = conn.query_row(
        "SELECT codigo, nombre FROM cuenta_contable WHERE id = ?1", params![cuenta_id], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if codigo.chars().count() != 8 {
        return Err(AppError {
            codigo:  "CUENTA_NO_POSTEABLE".into(),
            mensaje: format!(
                "La cuenta {} ({}) no es una subcuenta de 8 dígitos. Los asientos solo admiten cuentas de 8 dígitos: crea una subcuenta bajo {} en el Plan contable antes de continuar.",
                codigo, nombre, codigo
            ),
        });
    }
    Ok(())
}

/// Para un asiento en borrador (numero aún sin asignar) se admite cualquier
/// fecha, igual que antes. Para uno ya confirmado, la fecha solo se puede
/// corregir dentro del mismo ejercicio: el `numero` es correlativo por
/// ejercicio y ya está asignado, así que cambiar de año lo dejaría inválido
/// (habría que anular el asiento y crearlo de nuevo en el ejercicio correcto).
#[tauri::command]
pub fn actualizar_cabecera_asiento(id: i64, fecha: String, concepto: String, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let (estado, ejercicio_actual): (String, i64) = conn.query_row(
        "SELECT estado, ejercicio FROM asiento_contable WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if estado == "anulado" {
        return Err(AppError {
            codigo:  "ASIENTO_ANULADO".into(),
            mensaje: "Este asiento está anulado y no se puede editar.".into(),
        });
    }
    let ejercicio_nuevo: i64 = conn.query_row("SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha], |r| r.get(0))?;
    if estado == "confirmado" && ejercicio_nuevo != ejercicio_actual {
        return Err(AppError {
            codigo:  "EJERCICIO_DISTINTO".into(),
            mensaje: format!(
                "La fecha debe seguir dentro del ejercicio {}: este asiento ya tiene un número correlativo asignado en ese ejercicio. Para moverlo a otro año, anúlalo y créalo de nuevo.",
                ejercicio_actual
            ),
        });
    }
    conn.execute(
        "UPDATE asiento_contable SET fecha = ?2, concepto = ?3, ejercicio = ?4,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, fecha, concepto, ejercicio_nuevo],
    )?;
    Ok(())
}

/// A diferencia de `actualizar_cabecera_asiento` (que además cambia la fecha
/// y por tanto el ejercicio/numeración, solo seguro en borrador), esto solo
/// toca el texto del concepto — no afecta a ningún importe ni cuenta, así
/// que se permite en cualquier estado (confirmado, anulado o borrador) y
/// tanto en asientos manuales como automáticos, para poder corregir una
/// descripción mal escrita sin tener que anular ni recrear el asiento.
#[tauri::command]
pub fn actualizar_concepto_asiento(id: i64, concepto: String, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE asiento_contable SET concepto = ?2, modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, concepto],
    )?;
    Ok(())
}

/// Igual que `actualizar_concepto_asiento` pero para el concepto de una
/// línea (apunte) concreta — solo texto, permitido en cualquier estado.
#[tauri::command]
pub fn actualizar_concepto_apunte(id: i64, concepto_linea: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE apunte_contable SET concepto_linea = ?2 WHERE id = ?1",
        params![id, concepto_linea],
    )?;
    Ok(())
}

#[tauri::command]
pub fn agregar_apunte(asiento_id: i64, data: ApunteInput, state: State<DbState>) -> Result<ApunteItem, AppError> {
    let conn = state.0.lock().unwrap();
    exigir_editable(&conn, asiento_id)?;
    if (data.debe > 0) == (data.haber > 0) {
        return Err(AppError { codigo: "LINEA_INVALIDA".into(), mensaje: "Cada línea debe tener importe en Debe o en Haber, pero no en ambos ni en ninguno.".into() });
    }
    exigir_cuenta_postable(&conn, data.cuenta_id)?;
    let orden: i64 = conn.query_row(
        "SELECT COALESCE(MAX(orden), -1) + 1 FROM apunte_contable WHERE asiento_id = ?1", params![asiento_id], |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO apunte_contable (asiento_id, cuenta_id, debe, haber, concepto_linea, orden)
         VALUES (?1,?2,?3,?4,?5,?6)",
        params![asiento_id, data.cuenta_id, data.debe, data.haber, data.concepto_linea, orden],
    )?;
    let id = conn.last_insert_rowid();
    conn.query_row(
        "SELECT ap.id, ap.cuenta_id, c.codigo, c.nombre, ap.debe, ap.haber, ap.concepto_linea, ap.orden
         FROM apunte_contable ap JOIN cuenta_contable c ON c.id = ap.cuenta_id WHERE ap.id = ?1",
        params![id],
        |r| Ok(ApunteItem {
            id: r.get(0)?, cuenta_id: r.get(1)?, cuenta_codigo: r.get(2)?, cuenta_nombre: r.get(3)?,
            debe: r.get(4)?, haber: r.get(5)?, concepto_linea: r.get(6)?, orden: r.get(7)?,
        }),
    ).map_err(AppError::from)
}

#[tauri::command]
pub fn actualizar_apunte(id: i64, data: ApunteInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let asiento_id: i64 = conn.query_row("SELECT asiento_id FROM apunte_contable WHERE id = ?1", params![id], |r| r.get(0))?;
    exigir_editable(&conn, asiento_id)?;
    if (data.debe > 0) == (data.haber > 0) {
        return Err(AppError { codigo: "LINEA_INVALIDA".into(), mensaje: "Cada línea debe tener importe en Debe o en Haber, pero no en ambos ni en ninguno.".into() });
    }
    exigir_cuenta_postable(&conn, data.cuenta_id)?;
    conn.execute(
        "UPDATE apunte_contable SET cuenta_id = ?2, debe = ?3, haber = ?4, concepto_linea = ?5 WHERE id = ?1",
        params![id, data.cuenta_id, data.debe, data.haber, data.concepto_linea],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_apunte(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let asiento_id: i64 = conn.query_row("SELECT asiento_id FROM apunte_contable WHERE id = ?1", params![id], |r| r.get(0))?;
    exigir_editable(&conn, asiento_id)?;
    let total: i64 = conn.query_row(
        "SELECT COUNT(*) FROM apunte_contable WHERE asiento_id = ?1", params![asiento_id], |r| r.get(0),
    )?;
    if total <= 2 {
        return Err(AppError { codigo: "MINIMO_APUNTES".into(), mensaje: "Un asiento necesita al menos 2 líneas.".into() });
    }
    conn.execute("DELETE FROM apunte_contable WHERE id = ?1", params![id])?;
    Ok(())
}

/// Borrado definitivo de un asiento MANUAL, en cualquier estado (borrador,
/// confirmado o ya anulado) — a diferencia de los automáticos (ligados a
/// una factura/gasto/cobro/pago), que siguen la suerte de su documento de
/// origen y no se pueden borrar sueltos desde aquí. Si el asiento ya tenía
/// una reversa (se anuló antes de borrarlo), se borra también junto con él
/// — dejarla suelta re-aplicaría sus importes sin la contrapartida que la
/// originó. Puede dejar un hueco en la numeración del ejercicio; es una
/// decisión consciente del usuario, no de un documento con efecto fiscal.
#[tauri::command]
pub fn eliminar_asiento_manual(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let origen: String = conn.query_row("SELECT origen FROM asiento_contable WHERE id = ?1", params![id], |r| r.get(0))?;
    if origen != "manual" {
        return Err(AppError {
            codigo:  "NO_ES_MANUAL".into(),
            mensaje: "Solo los asientos manuales se pueden eliminar sueltos; los automáticos se anulan o se borran junto con su documento de origen.".into(),
        });
    }
    let tx = conn.transaction()?;
    let reversa_id: Option<i64> = tx.query_row(
        "SELECT id FROM asiento_contable WHERE asiento_reversa_de_id = ?1", params![id], |r| r.get(0),
    ).ok();
    if let Some(rid) = reversa_id {
        tx.execute("DELETE FROM apunte_contable WHERE asiento_id = ?1", params![rid])?;
        tx.execute("DELETE FROM asiento_contable WHERE id = ?1", params![rid])?;
    }
    tx.execute("DELETE FROM apunte_contable WHERE asiento_id = ?1", params![id])?;
    tx.execute("DELETE FROM asiento_contable WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn confirmar_asiento(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    exigir_borrador(&conn, id)?;

    let (titular_id, fecha): (i64, String) = conn.query_row(
        "SELECT titular_id, fecha FROM asiento_contable WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let num_lineas: i64 = conn.query_row(
        "SELECT COUNT(*) FROM apunte_contable WHERE asiento_id = ?1", params![id], |r| r.get(0),
    )?;
    if num_lineas < 2 {
        return Err(AppError { codigo: "POCOS_APUNTES".into(), mensaje: "El asiento necesita al menos 2 líneas.".into() });
    }

    let (total_debe, total_haber): (i64, i64) = conn.query_row(
        "SELECT COALESCE(SUM(debe),0), COALESCE(SUM(haber),0) FROM apunte_contable WHERE asiento_id = ?1",
        params![id], |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if total_debe != total_haber {
        return Err(AppError {
            codigo:  "DESCUADRADO".into(),
            mensaje: format!(
                "El asiento no cuadra: Debe {:.2} € — Haber {:.2} € (diferencia {:.2} €).",
                total_debe as f64 / 100.0, total_haber as f64 / 100.0, (total_debe - total_haber).abs() as f64 / 100.0
            ),
        });
    }

    let cuentas_ajenas: bool = conn.query_row(
        "SELECT EXISTS (
            SELECT 1 FROM apunte_contable ap JOIN cuenta_contable c ON c.id = ap.cuenta_id
            WHERE ap.asiento_id = ?1 AND (c.titular_id != ?2 OR c.activa = 0)
         )",
        params![id, titular_id], |r| r.get(0),
    )?;
    if cuentas_ajenas {
        return Err(AppError { codigo: "CUENTA_INVALIDA".into(), mensaje: "Alguna línea usa una cuenta inactiva o de otro titular.".into() });
    }

    let ejercicio: i64 = conn.query_row("SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha], |r| r.get(0))?;
    let numero = siguiente_numero_asiento(&conn, titular_id, ejercicio)?;
    conn.execute(
        "UPDATE asiento_contable SET numero = ?2, ejercicio = ?3, estado = 'confirmado',
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id, numero, ejercicio],
    )?;
    Ok(())
}

#[tauri::command]
pub fn anular_asiento(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<i64, AppError> {
    let conn = state.0.lock().unwrap();
    let (estado, documento_origen_tipo, documento_origen_id): (String, Option<String>, Option<i64>) = conn.query_row(
        "SELECT estado, documento_origen_tipo, documento_origen_id FROM asiento_contable WHERE id = ?1",
        params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    if estado != "confirmado" {
        return Err(AppError { codigo: "ESTADO_INVALIDO".into(), mensaje: "Solo se pueden anular asientos confirmados.".into() });
    }
    let motivo = motivo.unwrap_or_else(|| "Anulación manual".into());
    // Para un asiento manual confirmado, documento_origen_tipo/id son NULL —
    // se reutiliza igualmente la clave (tipo='asiento', id=id) para que
    // anular_asiento_de_documento encuentre exactamente este asiento.
    let (tipo, doc_id) = match (documento_origen_tipo, documento_origen_id) {
        (Some(t), Some(i)) => (t, i),
        _ => ("asiento".to_string(), id),
    };
    if tipo == "asiento" {
        // Asiento manual: no tiene documento_origen_tipo propio, así que
        // localizamos directamente por su id en vez de por ese par.
        return anular_asiento_manual_directo(&conn, id, &motivo);
    }
    match anular_asiento_de_documento(&conn, &tipo, doc_id, &motivo)? {
        Some(reversa_id) => Ok(reversa_id),
        None => Err(AppError { codigo: "SIN_ASIENTO".into(), mensaje: "No se encontró el asiento a anular.".into() }),
    }
}

fn anular_asiento_manual_directo(conn: &Connection, original_id: i64, motivo: &str) -> Result<i64, AppError> {
    let titular_id: i64 = conn.query_row("SELECT titular_id FROM asiento_contable WHERE id = ?1", params![original_id], |r| r.get(0))?;
    let numero: Option<i64> = conn.query_row("SELECT numero FROM asiento_contable WHERE id = ?1", params![original_id], |r| r.get(0))?;

    let mut stmt = conn.prepare(
        "SELECT cuenta_id, debe, haber, concepto_linea, orden FROM apunte_contable WHERE asiento_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(i64, i64, i64, Option<String>, i64)> = stmt.query_map(params![original_id], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
    })?.collect::<rusqlite::Result<Vec<_>>>()?;

    let fecha_hoy: String = conn.query_row("SELECT date('now')", [], |r| r.get(0))?;
    let ejercicio: i64 = conn.query_row("SELECT CAST(strftime('%Y', ?1) AS INTEGER)", params![fecha_hoy], |r| r.get(0))?;
    let numero_reversa = siguiente_numero_asiento(conn, titular_id, ejercicio)?;
    let concepto = format!("Anulación de asiento nº {} — {}", numero.map(|n| n.to_string()).unwrap_or_default(), motivo);

    conn.execute(
        "INSERT INTO asiento_contable (titular_id, ejercicio, numero, fecha, concepto, origen, estado, asiento_reversa_de_id)
         VALUES (?1,?2,?3,?4,?5,'reversa','confirmado',?6)",
        params![titular_id, ejercicio, numero_reversa, fecha_hoy, concepto, original_id],
    )?;
    let reversa_id = conn.last_insert_rowid();
    for (cuenta_id, debe, haber, concepto_linea, orden) in lineas {
        conn.execute(
            "INSERT INTO apunte_contable (asiento_id, cuenta_id, debe, haber, concepto_linea, orden)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![reversa_id, cuenta_id, haber, debe, concepto_linea, orden],
        )?;
    }
    conn.execute(
        "UPDATE asiento_contable SET estado = 'anulado', motivo_anulacion = ?2,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![original_id, motivo],
    )?;
    Ok(reversa_id)
}

// ── Exportación para la asesoría ──────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct ExportarLibroDiarioInput {
    pub titular_id: i64,
    pub desde:      Option<String>,
    pub hasta:      Option<String>,
    pub ruta:       String,
}

fn euros(centimos: i64) -> String {
    format!("{:.2}", centimos as f64 / 100.0).replace('.', ",")
}

fn csv_escapar(valor: &str) -> String {
    if valor.contains(';') || valor.contains('"') || valor.contains('\n') {
        format!("\"{}\"", valor.replace('"', "\"\""))
    } else {
        valor.to_string()
    }
}

#[tauri::command]
pub fn exportar_libro_diario(data: ExportarLibroDiarioInput, state: State<DbState>) -> Result<i64, AppError> {
    use std::io::Write;

    let conn = state.0.lock().unwrap();

    let mut condiciones = vec!["a.titular_id = ?1".to_string(), "a.estado != 'borrador'".to_string()];
    let mut valores: Vec<Box<dyn rusqlite::ToSql>> = vec![Box::new(data.titular_id)];
    if let Some(d) = data.desde.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha >= ?{}", valores.len() + 1));
        valores.push(Box::new(d));
    }
    if let Some(h) = data.hasta.filter(|s| !s.is_empty()) {
        condiciones.push(format!("a.fecha <= ?{}", valores.len() + 1));
        valores.push(Box::new(h));
    }

    let sql = format!(
        "SELECT a.fecha, a.numero, c.codigo, c.nombre, a.concepto, ap.debe, ap.haber
         FROM asiento_contable a
         JOIN apunte_contable ap ON ap.asiento_id = a.id
         JOIN cuenta_contable c ON c.id = ap.cuenta_id
         WHERE {}
         ORDER BY a.fecha, a.numero, ap.orden",
        condiciones.join(" AND ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let params_ref: Vec<&dyn rusqlite::ToSql> = valores.iter().map(|b| b.as_ref()).collect();
    let filas: Vec<(String, Option<i64>, String, String, String, i64, i64)> = stmt
        .query_map(params_ref.as_slice(), |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut contenido = String::from("\u{FEFF}fecha;numero_asiento;cuenta;nombre_cuenta;concepto;debe;haber\r\n");
    for (fecha, numero, cuenta, nombre, concepto, debe, haber) in &filas {
        contenido.push_str(&format!(
            "{};{};{};{};{};{};{}\r\n",
            fecha,
            numero.map(|n| n.to_string()).unwrap_or_default(),
            cuenta,
            csv_escapar(nombre),
            csv_escapar(concepto),
            euros(*debe),
            euros(*haber),
        ));
    }

    let mut f = std::fs::File::create(&data.ruta)?;
    f.write_all(contenido.as_bytes())?;
    Ok(filas.len() as i64)
}
