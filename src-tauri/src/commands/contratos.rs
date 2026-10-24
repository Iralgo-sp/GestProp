use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize)]
pub struct ContratoListItem {
    pub id:                 i64,
    pub codigo:             String,
    pub tipo:               String,
    pub estado:             String,
    pub fecha_firma:        Option<String>,
    pub fecha_inicio:       String,
    pub fecha_fin_prevista: Option<String>,
    pub fecha_fin_real:     Option<String>,
    // join: inmueble principal
    pub inmueble_codigo:    Option<String>,
    pub inmueble_nombre:    Option<String>,
    pub inmueble_direccion: Option<String>,
    // inmuebles accesorios (además del principal), "CÓDIGO — nombre" separados por coma
    pub inmuebles_extra:    Option<String>,
    // join: arrendatario principal
    pub arrendatario_id:    Option<i64>,
    pub arrendatario_nombre: Option<String>,
    // condición renta activa
    pub renta_importe:      Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ContratoDetalle {
    pub id:                        i64,
    pub codigo:                    String,
    pub tipo:                      String,
    pub estado:                    String,
    pub fecha_firma:               Option<String>,
    pub fecha_inicio:              String,
    pub fecha_fin_prevista:        Option<String>,
    pub fecha_posesion:            Option<String>,
    pub fecha_fin_real:            Option<String>,
    pub motivo_fin:                Option<String>,
    pub modalidad_factura:         String,
    pub dia_vencimiento:           i64,
    pub plazo_pago_dias:           i64,
    pub forma_pago:                String,
    pub prorratear_primer_mes:     bool,
    /// 'recibo' (sin IVA) o 'factura' (con IVA y retención configurables).
    pub tipo_documento_fiscal:     String,
    pub iva_defecto:               i64,
    pub retencion_defecto:         i64,
    pub notas:                     Option<String>,
    pub creado_en:                 String,
    pub modificado_en:             String,
    // joins / calculado — solo los rellena obtener_contrato, no crear_contrato_basico
    pub inmueble_id:               Option<i64>,
    /// ids de inmuebles accesorios vinculados al contrato (además del principal)
    pub inmuebles_adicionales:     Vec<i64>,
    /// Reparto de la renta entre TODOS los inmuebles del contrato (principal
    /// incluido) — vacío si solo hay uno, o si el reparto no se ha
    /// configurado explícitamente (importe = None en cada fila).
    pub reparto_inmuebles:         Vec<RepartoInmueble>,
    pub arrendatario_id:           Option<i64>,
    pub renta_importe:             Option<i64>,
    /// Cuenta bancaria en la que debe cobrar este contrato; si es None, se
    /// usa la predeterminada del titular (permite que distintos inquilinos
    /// paguen en cuentas distintas del mismo propietario).
    pub cuenta_bancaria_id:        Option<i64>,
    /// Cuenta de ingresos por defecto para las facturas de este contrato (grupo 7).
    /// Si es None, se usa la cuenta 752 genérica del plan de cuentas.
    pub cuenta_ingresos_id:        Option<i64>,
    /// false si el contrato ya tiene facturas emitidas (no borrador): en ese caso
    /// tipo/inmueble/arrendatario/fecha_inicio/renta/iva quedan bloqueados para no
    /// afectar retroactivamente a documentos ya creados.
    pub editable_completo:         bool,
}

/// Importe de renta de UN inmueble dentro de un contrato con varios —
/// `importe = None` significa "sin repartir explícitamente" (la
/// facturación reparte a partes iguales como respaldo).
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RepartoInmueble {
    pub inmueble_id: i64,
    pub importe:     Option<i64>, // céntimos
}

/// Input para crear un contrato básico (un inmueble + un arrendatario + renta)
#[derive(Debug, Deserialize)]
pub struct ContratoBasicoInput {
    pub tipo:               String,
    pub fecha_inicio:       String,
    pub fecha_fin_prevista: Option<String>,
    pub inmueble_id:        i64,
    /// ids de inmuebles accesorios vinculados al mismo contrato (garaje, trastero…)
    #[serde(default)]
    pub inmuebles_adicionales: Vec<i64>,
    /// Reparto explícito de `renta_importe` entre TODOS los inmuebles del
    /// contrato (principal incluido) — ver `validar_reparto`.
    #[serde(default)]
    pub reparto_inmuebles:  Vec<RepartoInmueble>,
    pub arrendatario_id:    i64,
    pub renta_importe:      i64,   // milcéntimos
    pub dia_vencimiento:    Option<i64>,
    pub plazo_pago_dias:    Option<i64>,
    pub forma_pago:         Option<String>,
    pub tipo_documento_fiscal: String, // 'recibo' | 'factura'
    pub iva_defecto:        Option<i64>,    // centésimas
    pub retencion_defecto:  Option<i64>,    // centésimas
    pub notas:              Option<String>,
}

/// Si se manda un reparto (no vacío), comprueba que cubre exactamente los
/// inmuebles del contrato (principal + accesorios, sin que falte ni sobre
/// ninguno), que todas las filas traen importe, y que la suma cuadra con la
/// renta total — así nunca se guarda un reparto a medias o descuadrado.
fn validar_reparto(
    reparto: &[RepartoInmueble],
    principal_id: i64,
    adicionales: &[i64],
    renta_importe: i64,
) -> Result<(), AppError> {
    if reparto.is_empty() {
        return Ok(());
    }
    if reparto.iter().any(|r| r.importe.is_none()) {
        return Err(AppError {
            codigo:  "REPARTO_INCOMPLETO".into(),
            mensaje: "Indica el importe de todos los inmuebles, o deja el reparto vacío para repartirlo a partes iguales.".into(),
        });
    }
    let mut esperados: std::collections::HashSet<i64> = adicionales.iter().copied().collect();
    esperados.insert(principal_id);
    let recibidos: std::collections::HashSet<i64> = reparto.iter().map(|r| r.inmueble_id).collect();
    if recibidos != esperados {
        return Err(AppError {
            codigo:  "REPARTO_INCOMPLETO".into(),
            mensaje: "El reparto debe incluir el importe de todos los inmuebles del contrato, ni más ni menos.".into(),
        });
    }
    let suma: i64 = reparto.iter().filter_map(|r| r.importe).sum();
    if suma != renta_importe {
        return Err(AppError {
            codigo:  "REPARTO_NO_CUADRA".into(),
            mensaje: format!(
                "La suma del reparto ({:.2} €) no coincide con la renta total ({:.2} €).",
                suma as f64 / 1000.0, renta_importe as f64 / 1000.0,
            ),
        });
    }
    Ok(())
}

/// Inserta las filas accesorias de `contrato_inmueble` (es_principal = 0),
/// descartando duplicados y el propio inmueble principal, con el importe
/// repartido si se ha configurado.
fn vincular_inmuebles_adicionales(
    conn: &rusqlite::Connection,
    contrato_id: i64,
    principal_id: i64,
    fecha_inicio: &str,
    adicionales: &[i64],
    reparto: &[RepartoInmueble],
) -> Result<(), AppError> {
    let mut vistos = std::collections::HashSet::new();
    for &iid in adicionales {
        if iid == principal_id || !vistos.insert(iid) {
            continue;
        }
        let importe = reparto.iter().find(|r| r.inmueble_id == iid).and_then(|r| r.importe);
        conn.execute(
            "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio, importe)
             VALUES (?1, ?2, 0, ?3, ?4)",
            params![contrato_id, iid, fecha_inicio, importe],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn listar_contratos(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<ContratoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare("
        SELECT c.id, c.codigo, c.tipo, c.estado, c.fecha_firma, c.fecha_inicio, c.fecha_fin_prevista, c.fecha_fin_real,
               i.codigo, i.nombre, i.direccion,
               (SELECT GROUP_CONCAT(i3.codigo || ' — ' || COALESCE(i3.nombre, i3.direccion), ', ')
                FROM contrato_inmueble ci3 JOIN inmueble i3 ON i3.id = ci3.inmueble_id
                WHERE ci3.contrato_id = c.id AND ci3.es_principal = 0) AS inmuebles_extra,
               pa.arrendatario_id, pa.nombre,
               (SELECT cc.importe FROM contrato_condicion cc
                WHERE cc.contrato_id = c.id AND cc.concepto = 'renta'
                ORDER BY cc.fecha_efecto DESC LIMIT 1) AS renta
        FROM contrato c
        LEFT JOIN contrato_inmueble ci ON ci.contrato_id = c.id AND ci.es_principal = 1
        LEFT JOIN inmueble i ON i.id = ci.inmueble_id
        LEFT JOIN (
            SELECT cp.contrato_id, cp.arrendatario_id, arr.nombre
            FROM contrato_participante cp
            JOIN arrendatario arr ON arr.id = cp.arrendatario_id
            WHERE cp.fecha_hasta IS NULL
            GROUP BY cp.contrato_id
        ) pa ON pa.contrato_id = c.id
        WHERE (?1 IS NULL OR c.titular_id = ?1)
        ORDER BY c.estado = 'activo' DESC, pa.nombre ASC, c.fecha_inicio DESC
    ")?;
    let rows = stmt.query_map(params![titular_id], |row| Ok(ContratoListItem {
        id:                  row.get(0)?,
        codigo:              row.get(1)?,
        tipo:                row.get(2)?,
        estado:              row.get(3)?,
        fecha_firma:         row.get(4)?,
        fecha_inicio:        row.get(5)?,
        fecha_fin_prevista:  row.get(6)?,
        fecha_fin_real:      row.get(7)?,
        inmueble_codigo:     row.get(8)?,
        inmueble_nombre:     row.get(9)?,
        inmueble_direccion:  row.get(10)?,
        inmuebles_extra:     row.get(11)?,
        arrendatario_id:     row.get(12)?,
        arrendatario_nombre: row.get(13)?,
        renta_importe:       row.get(14)?,
    }))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_contrato(id: i64, state: State<DbState>) -> Result<ContratoDetalle, AppError> {
    let conn = state.0.lock().unwrap();
    let mut detalle = conn.query_row(
        "SELECT c.id, c.codigo, c.tipo, c.estado, c.fecha_firma, c.fecha_inicio, c.fecha_fin_prevista,
                c.fecha_posesion, c.fecha_fin_real, c.motivo_fin, c.modalidad_factura,
                c.dia_vencimiento, c.plazo_pago_dias, c.forma_pago, c.prorratear_primer_mes,
                c.tipo_documento_fiscal, c.iva_defecto, c.retencion_defecto, c.notas, c.creado_en, c.modificado_en,
                (SELECT ci.inmueble_id FROM contrato_inmueble ci
                 WHERE ci.contrato_id = c.id AND ci.es_principal = 1 LIMIT 1),
                (SELECT cp.arrendatario_id FROM contrato_participante cp
                 WHERE cp.contrato_id = c.id AND cp.fecha_hasta IS NULL LIMIT 1),
                (SELECT cc.importe FROM contrato_condicion cc
                 WHERE cc.contrato_id = c.id AND cc.concepto = 'renta' ORDER BY cc.fecha_efecto DESC LIMIT 1),
                c.cuenta_bancaria_id,
                c.cuenta_ingresos_id,
                NOT EXISTS (SELECT 1 FROM factura f WHERE f.contrato_id = c.id AND f.estado != 'borrador')
         FROM contrato c WHERE c.id = ?1",
        params![id],
        |row| Ok(ContratoDetalle {
            id:                    row.get(0)?,
            codigo:                row.get(1)?,
            tipo:                  row.get(2)?,
            estado:                row.get(3)?,
            fecha_firma:           row.get(4)?,
            fecha_inicio:          row.get(5)?,
            fecha_fin_prevista:    row.get(6)?,
            fecha_posesion:        row.get(7)?,
            fecha_fin_real:        row.get(8)?,
            motivo_fin:            row.get(9)?,
            modalidad_factura:     row.get(10)?,
            dia_vencimiento:       row.get(11)?,
            plazo_pago_dias:       row.get(12)?,
            forma_pago:            row.get(13)?,
            prorratear_primer_mes: row.get(14)?,
            tipo_documento_fiscal: row.get(15)?,
            iva_defecto:           row.get(16)?,
            retencion_defecto:     row.get(17)?,
            notas:                 row.get(18)?,
            creado_en:             row.get(19)?,
            modificado_en:         row.get(20)?,
            inmueble_id:           row.get(21)?,
            inmuebles_adicionales: Vec::new(),
            reparto_inmuebles:     Vec::new(),
            arrendatario_id:       row.get(22)?,
            renta_importe:         row.get(23)?,
            cuenta_bancaria_id:    row.get(24)?,
            cuenta_ingresos_id:    row.get(25)?,
            editable_completo:     row.get(26)?,
        }),
    ).map_err(AppError::from)?;

    let mut stmt = conn.prepare(
        "SELECT inmueble_id, es_principal, importe FROM contrato_inmueble WHERE contrato_id = ?1",
    )?;
    let filas: Vec<(i64, bool, Option<i64>)> = stmt
        .query_map(params![id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    detalle.inmuebles_adicionales = filas.iter().filter(|(_, principal, _)| !principal).map(|(iid, _, _)| *iid).collect();
    detalle.reparto_inmuebles = filas.into_iter().map(|(inmueble_id, _, importe)| RepartoInmueble { inmueble_id, importe }).collect();

    Ok(detalle)
}

#[tauri::command]
pub fn crear_contrato_basico(data: ContratoBasicoInput, state: State<DbState>) -> Result<ContratoDetalle, AppError> {
    validar_reparto(&data.reparto_inmuebles, data.inmueble_id, &data.inmuebles_adicionales, data.renta_importe)?;

    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "CTR", "contrato")?;

    let es_recibo = data.tipo_documento_fiscal != "factura";
    let iva_defecto = if es_recibo { 0 } else { data.iva_defecto.unwrap_or(0) };
    let retencion_defecto = if es_recibo { 0 } else { data.retencion_defecto.unwrap_or(0) };

    conn.execute(
        "INSERT INTO contrato (codigo, tipo, fecha_inicio, fecha_fin_prevista,
             estado, modalidad_factura, dia_vencimiento, plazo_pago_dias,
             forma_pago, prorratear_primer_mes, tipo_documento_fiscal, iva_defecto, retencion_defecto, notas)
         VALUES (?1,?2,?3,?4,'pendiente_inicio','conjunta',?5,?6,?7,0,?8,?9,?10,?11)",
        params![
            codigo, data.tipo, data.fecha_inicio, data.fecha_fin_prevista,
            data.dia_vencimiento.unwrap_or(5),
            data.plazo_pago_dias.unwrap_or(7),
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.tipo_documento_fiscal,
            iva_defecto, retencion_defecto,
            data.notas,
        ],
    )?;
    let contrato_id = conn.last_insert_rowid();

    // Vincular inmueble como principal
    let importe_principal = data.reparto_inmuebles.iter().find(|r| r.inmueble_id == data.inmueble_id).and_then(|r| r.importe);
    conn.execute(
        "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio, importe)
         VALUES (?1, ?2, 1, ?3, ?4)",
        params![contrato_id, data.inmueble_id, data.fecha_inicio, importe_principal],
    )?;
    vincular_inmuebles_adicionales(&conn, contrato_id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales, &data.reparto_inmuebles)?;

    // Asignar titular a partir de la titularidad vigente del inmueble principal
    conn.execute(
        "UPDATE contrato SET titular_id = (
            SELECT t.titular_id FROM titularidad t
            WHERE t.inmueble_id = ?2 AND t.fecha_fin IS NULL
            LIMIT 1
        ) WHERE id = ?1",
        params![contrato_id, data.inmueble_id],
    )?;

    // Vincular arrendatario con 100% de participación
    conn.execute(
        "INSERT INTO contrato_participante (contrato_id, arrendatario_id, fecha_desde,
             porcentaje, recibe_factura, obligado_pago)
         VALUES (?1, ?2, ?3, 10000, 1, 1)",
        params![contrato_id, data.arrendatario_id, data.fecha_inicio],
    )?;

    // Crear condición de renta
    conn.execute(
        "INSERT INTO contrato_condicion (contrato_id, concepto, descripcion, importe,
             periodicidad, fecha_efecto, criterio_reparto)
         VALUES (?1, 'renta', 'Renta mensual', ?2, 'mensual', ?3, 'participacion')",
        params![contrato_id, data.renta_importe, data.fecha_inicio],
    )?;

    // Devolver el detalle
    conn.query_row(
        "SELECT id, codigo, tipo, estado, fecha_firma, fecha_inicio, fecha_fin_prevista,
                fecha_posesion, fecha_fin_real, motivo_fin, modalidad_factura,
                dia_vencimiento, plazo_pago_dias, forma_pago, prorratear_primer_mes,
                tipo_documento_fiscal, iva_defecto, retencion_defecto, notas, creado_en, modificado_en
         FROM contrato WHERE id = ?1",
        params![contrato_id],
        |row| Ok(ContratoDetalle {
            id:                    row.get(0)?,
            codigo:                row.get(1)?,
            tipo:                  row.get(2)?,
            estado:                row.get(3)?,
            fecha_firma:           row.get(4)?,
            fecha_inicio:          row.get(5)?,
            fecha_fin_prevista:    row.get(6)?,
            fecha_posesion:        row.get(7)?,
            fecha_fin_real:        row.get(8)?,
            motivo_fin:            row.get(9)?,
            modalidad_factura:     row.get(10)?,
            dia_vencimiento:       row.get(11)?,
            plazo_pago_dias:       row.get(12)?,
            forma_pago:            row.get(13)?,
            prorratear_primer_mes: row.get(14)?,
            tipo_documento_fiscal: row.get(15)?,
            iva_defecto:           row.get(16)?,
            retencion_defecto:     row.get(17)?,
            notas:                 row.get(18)?,
            creado_en:             row.get(19)?,
            modificado_en:         row.get(20)?,
            inmueble_id:           Some(data.inmueble_id),
            inmuebles_adicionales: data.inmuebles_adicionales.clone(),
            reparto_inmuebles:     data.reparto_inmuebles.clone(),
            arrendatario_id:       Some(data.arrendatario_id),
            renta_importe:         Some(data.renta_importe),
            cuenta_bancaria_id:    None,
            cuenta_ingresos_id:    None,
            editable_completo:     true,
        }),
    ).map_err(AppError::from)
}

/// Input para editar un contrato básico. Mientras no haya facturas emitidas
/// (todas en borrador o ninguna), se puede corregir todo, incluido inmueble,
/// arrendatario, tipo, fecha de inicio y renta — igual que si se estuviera
/// dando de alta. En cuanto existe al menos una factura no-borrador, el
/// backend ignora los campos que afectarían retroactivamente a lo ya
/// facturado y solo aplica los operativos (ver `actualizar_contrato_basico`).
#[derive(Debug, Deserialize)]
pub struct ContratoBasicoUpdate {
    pub tipo:               String,
    pub fecha_inicio:       String,
    pub fecha_fin_prevista: Option<String>,
    pub inmueble_id:        i64,
    #[serde(default)]
    pub inmuebles_adicionales: Vec<i64>,
    #[serde(default)]
    pub reparto_inmuebles:  Vec<RepartoInmueble>,
    pub arrendatario_id:    i64,
    pub renta_importe:      i64,   // milcéntimos
    pub dia_vencimiento:    i64,
    pub plazo_pago_dias:    i64,
    pub forma_pago:         String,
    pub tipo_documento_fiscal: String, // 'recibo' | 'factura'
    pub iva_defecto:        i64,   // centésimas
    pub retencion_defecto:  i64,   // centésimas
    pub cuenta_bancaria_id:  Option<i64>,
    pub cuenta_ingresos_id:  Option<i64>,
    pub notas:               Option<String>,
}

/// Uso interno (desde economico.rs al emitir una factura):
/// devuelve el código de la cuenta de ingresos configurada en el contrato,
/// o None si no tiene ninguna (el caller usará "752" como fallback).
pub fn resolver_cuenta_ingresos_contrato(conn: &rusqlite::Connection, titular_id: i64, factura_id: i64) -> Option<String> {
    conn.query_row(
        "SELECT cc.codigo FROM factura f
         JOIN contrato co ON co.id = f.contrato_id
         JOIN cuenta_contable cc ON cc.id = co.cuenta_ingresos_id AND cc.titular_id = ?2 AND cc.activa = 1
         WHERE f.id = ?1",
        params![factura_id, titular_id],
        |r| r.get(0),
    ).ok()
}

#[tauri::command]
pub fn actualizar_contrato_basico(id: i64, data: ContratoBasicoUpdate, state: State<DbState>) -> Result<(), AppError> {
    validar_reparto(&data.reparto_inmuebles, data.inmueble_id, &data.inmuebles_adicionales, data.renta_importe)?;

    let mut conn = state.0.lock().unwrap();
    let es_recibo = data.tipo_documento_fiscal != "factura";
    let iva_defecto = if es_recibo { 0 } else { data.iva_defecto };
    let retencion_defecto = if es_recibo { 0 } else { data.retencion_defecto };

    let bloqueado: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM factura WHERE contrato_id = ?1 AND estado != 'borrador')",
        params![id], |r| r.get(0),
    )?;

    if bloqueado {
        // Ya hay facturas emitidas: solo se tocan campos operativos que no
        // afectan a lo ya facturado. Tipo, inmueble, arrendatario, fecha de
        // inicio, renta, tipo de documento fiscal, IVA y retención quedan
        // congelados. La cuenta de cobro sí se puede cambiar (solo afecta a
        // facturas futuras).
        conn.execute(
            "UPDATE contrato SET
                 fecha_fin_prevista = ?2,
                 dia_vencimiento    = ?3,
                 plazo_pago_dias    = ?4,
                 forma_pago         = ?5,
                 cuenta_bancaria_id = ?6,
                 cuenta_ingresos_id = ?7,
                 notas              = ?8,
                 modificado_en      = strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE id = ?1",
            params![id, data.fecha_fin_prevista, data.dia_vencimiento, data.plazo_pago_dias, data.forma_pago, data.cuenta_bancaria_id, data.cuenta_ingresos_id, data.notas],
        )?;
        // Los inmuebles accesorios no afectan a lo ya facturado (la factura solo
        // referencia al principal), así que sí se pueden añadir/quitar siempre,
        // y el reparto entre inmuebles también se puede corregir.
        let importe_principal = data.reparto_inmuebles.iter().find(|r| r.inmueble_id == data.inmueble_id).and_then(|r| r.importe);
        conn.execute(
            "UPDATE contrato_inmueble SET importe = ?2 WHERE contrato_id = ?1 AND es_principal = 1",
            params![id, importe_principal],
        )?;
        conn.execute("DELETE FROM contrato_inmueble WHERE contrato_id = ?1 AND es_principal = 0", params![id])?;
        vincular_inmuebles_adicionales(&conn, id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales, &data.reparto_inmuebles)?;
        return Ok(());
    }

    // Sin facturas emitidas todavía: edición completa, equivalente a corregir el alta.
    let tx = conn.transaction()?;

    tx.execute(
        "UPDATE contrato SET
             tipo                  = ?2,
             fecha_inicio          = ?3,
             fecha_fin_prevista    = ?4,
             dia_vencimiento       = ?5,
             plazo_pago_dias       = ?6,
             forma_pago            = ?7,
             tipo_documento_fiscal = ?8,
             iva_defecto           = ?9,
             retencion_defecto     = ?10,
             cuenta_bancaria_id    = ?11,
             cuenta_ingresos_id    = ?12,
             notas                 = ?13,
             modificado_en         = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![
            id, data.tipo, data.fecha_inicio, data.fecha_fin_prevista,
            data.dia_vencimiento, data.plazo_pago_dias, data.forma_pago,
            data.tipo_documento_fiscal, iva_defecto, retencion_defecto, data.cuenta_bancaria_id, data.cuenta_ingresos_id, data.notas,
        ],
    )?;

    // Los borradores de factura son descartables: si quedó alguno pendiente
    // de esta corrección, se descarta junto con sus líneas para poder
    // reconstruir limpiamente la condición de renta sin violar la FK.
    let borrador_ids: Vec<i64> = {
        let mut stmt = tx.prepare("SELECT id FROM factura WHERE contrato_id = ?1 AND estado = 'borrador'")?;
        let rows = stmt.query_map(params![id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };
    for fid in borrador_ids {
        tx.execute("DELETE FROM factura_destinatario WHERE factura_id = ?1", params![fid])?;
        tx.execute("DELETE FROM factura_linea WHERE factura_id = ?1", params![fid])?;
        tx.execute("DELETE FROM factura WHERE id = ?1", params![fid])?;
    }

    tx.execute("DELETE FROM contrato_inmueble WHERE contrato_id = ?1", params![id])?;
    let importe_principal = data.reparto_inmuebles.iter().find(|r| r.inmueble_id == data.inmueble_id).and_then(|r| r.importe);
    tx.execute(
        "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio, importe) VALUES (?1,?2,1,?3,?4)",
        params![id, data.inmueble_id, data.fecha_inicio, importe_principal],
    )?;
    vincular_inmuebles_adicionales(&tx, id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales, &data.reparto_inmuebles)?;

    tx.execute("DELETE FROM contrato_participante WHERE contrato_id = ?1", params![id])?;
    tx.execute(
        "INSERT INTO contrato_participante (contrato_id, arrendatario_id, fecha_desde, porcentaje, recibe_factura, obligado_pago)
         VALUES (?1,?2,?3,10000,1,1)",
        params![id, data.arrendatario_id, data.fecha_inicio],
    )?;

    tx.execute("DELETE FROM contrato_condicion WHERE contrato_id = ?1 AND concepto = 'renta'", params![id])?;
    tx.execute(
        "INSERT INTO contrato_condicion (contrato_id, concepto, descripcion, importe, periodicidad, fecha_efecto, criterio_reparto)
         VALUES (?1,'renta','Renta mensual',?2,'mensual',?3,'participacion')",
        params![id, data.renta_importe, data.fecha_inicio],
    )?;

    tx.commit()?;
    Ok(())
}

/// Corrige directamente el importe de renta de un contrato, incluso si está
/// bloqueado por facturas emitidas. Solo debe usarse para corregir datos
/// erróneos (p. ej. duplicación de V16). No afecta a facturas ya emitidas.
#[tauri::command]
pub fn corregir_renta_contrato(id: i64, importe: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let afectadas = conn.execute(
        "UPDATE contrato_condicion SET importe = ?2
         WHERE contrato_id = ?1 AND concepto = 'renta'
           AND fecha_efecto = (
               SELECT MAX(cc2.fecha_efecto) FROM contrato_condicion cc2
               WHERE cc2.contrato_id = ?1 AND cc2.concepto = 'renta'
           )",
        params![id, importe],
    )?;
    if afectadas == 0 {
        return Err(AppError {
            codigo: "NO_ENCONTRADO".into(),
            mensaje: "No se encontró la condición de renta para este contrato.".into(),
        });
    }
    Ok(())
}

#[tauri::command]
pub fn finalizar_contrato(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE contrato SET estado='finalizado',
             fecha_fin_real=date('now'), motivo_fin=?2,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1",
        params![id, motivo],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_contrato(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;

    // Estructura propia del contrato: se elimina junto con él.
    tx.execute("DELETE FROM revision_renta WHERE contrato_id = ?1", params![id])?;
    tx.execute("DELETE FROM contrato_condicion WHERE contrato_id = ?1", params![id])?;
    tx.execute("DELETE FROM contrato_participante WHERE contrato_id = ?1", params![id])?;
    tx.execute("DELETE FROM contrato_inmueble WHERE contrato_id = ?1", params![id])?;

    // El propio contrato: falla si hay facturas, gastos repercutidos o fianzas vinculadas.
    match tx.execute("DELETE FROM contrato WHERE id = ?1", params![id]) {
        Ok(_) => { tx.commit()?; Ok(()) }
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el contrato tiene facturas, gastos repercutidos o fianzas vinculadas. Finalízalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

#[tauri::command]
pub fn activar_contrato(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE contrato SET estado='activo',
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1 AND estado='pendiente_inicio'",
        params![id],
    )?;
    Ok(())
}
