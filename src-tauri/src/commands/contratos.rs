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
    pub arrendatario_id:           Option<i64>,
    pub renta_importe:             Option<i64>,
    /// Cuenta bancaria en la que debe cobrar este contrato; si es None, se
    /// usa la predeterminada del titular (permite que distintos inquilinos
    /// paguen en cuentas distintas del mismo propietario).
    pub cuenta_bancaria_id:        Option<i64>,
    /// false si el contrato ya tiene facturas emitidas (no borrador): en ese caso
    /// tipo/inmueble/arrendatario/fecha_inicio/renta/iva quedan bloqueados para no
    /// afectar retroactivamente a documentos ya creados.
    pub editable_completo:         bool,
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
    pub arrendatario_id:    i64,
    pub renta_importe:      i64,   // céntimos
    pub dia_vencimiento:    Option<i64>,
    pub plazo_pago_dias:    Option<i64>,
    pub forma_pago:         Option<String>,
    pub tipo_documento_fiscal: String, // 'recibo' | 'factura'
    pub iva_defecto:        Option<i64>,    // centésimas
    pub retencion_defecto:  Option<i64>,    // centésimas
    pub notas:              Option<String>,
}

/// Inserta las filas accesorias de `contrato_inmueble` (es_principal = 0),
/// descartando duplicados y el propio inmueble principal.
fn vincular_inmuebles_adicionales(
    conn: &rusqlite::Connection,
    contrato_id: i64,
    principal_id: i64,
    fecha_inicio: &str,
    adicionales: &[i64],
) -> Result<(), AppError> {
    let mut vistos = std::collections::HashSet::new();
    for &iid in adicionales {
        if iid == principal_id || !vistos.insert(iid) {
            continue;
        }
        conn.execute(
            "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio)
             VALUES (?1, ?2, 0, ?3)",
            params![contrato_id, iid, fecha_inicio],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn listar_contratos(titular_id: Option<i64>, state: State<DbState>) -> Result<Vec<ContratoListItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let titular_filter = if let Some(tid) = titular_id {
        format!(
            "AND EXISTS (
                SELECT 1 FROM contrato_inmueble ci2
                JOIN inmueble i2 ON i2.id = ci2.inmueble_id
                JOIN titularidad t2 ON t2.inmueble_id = i2.id AND t2.fecha_fin IS NULL
                WHERE ci2.contrato_id = c.id AND t2.titular_id = {}
            )",
            tid
        )
    } else {
        String::new()
    };
    let sql = format!("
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
        WHERE 1=1 {}
        ORDER BY c.estado = 'activo' DESC, pa.nombre ASC, c.fecha_inicio DESC
    ", titular_filter);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| Ok(ContratoListItem {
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
            arrendatario_id:       row.get(22)?,
            renta_importe:         row.get(23)?,
            cuenta_bancaria_id:    row.get(24)?,
            editable_completo:     row.get(25)?,
        }),
    ).map_err(AppError::from)?;

    let mut stmt = conn.prepare(
        "SELECT inmueble_id FROM contrato_inmueble WHERE contrato_id = ?1 AND es_principal = 0",
    )?;
    detalle.inmuebles_adicionales = stmt
        .query_map(params![id], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(detalle)
}

#[tauri::command]
pub fn crear_contrato_basico(data: ContratoBasicoInput, state: State<DbState>) -> Result<ContratoDetalle, AppError> {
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
    conn.execute(
        "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio)
         VALUES (?1, ?2, 1, ?3)",
        params![contrato_id, data.inmueble_id, data.fecha_inicio],
    )?;
    vincular_inmuebles_adicionales(&conn, contrato_id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales)?;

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
            arrendatario_id:       Some(data.arrendatario_id),
            renta_importe:         Some(data.renta_importe),
            cuenta_bancaria_id:    None,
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
    pub arrendatario_id:    i64,
    pub renta_importe:      i64,   // céntimos
    pub dia_vencimiento:    i64,
    pub plazo_pago_dias:    i64,
    pub forma_pago:         String,
    pub tipo_documento_fiscal: String, // 'recibo' | 'factura'
    pub iva_defecto:        i64,   // centésimas
    pub retencion_defecto:  i64,   // centésimas
    pub cuenta_bancaria_id: Option<i64>,
    pub notas:              Option<String>,
}

#[tauri::command]
pub fn actualizar_contrato_basico(id: i64, data: ContratoBasicoUpdate, state: State<DbState>) -> Result<(), AppError> {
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
                 notas              = ?7,
                 modificado_en      = strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE id = ?1",
            params![id, data.fecha_fin_prevista, data.dia_vencimiento, data.plazo_pago_dias, data.forma_pago, data.cuenta_bancaria_id, data.notas],
        )?;
        // Los inmuebles accesorios no afectan a lo ya facturado (la factura solo
        // referencia al principal), así que sí se pueden añadir/quitar siempre.
        conn.execute("DELETE FROM contrato_inmueble WHERE contrato_id = ?1 AND es_principal = 0", params![id])?;
        vincular_inmuebles_adicionales(&conn, id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales)?;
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
             notas                 = ?12,
             modificado_en         = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![
            id, data.tipo, data.fecha_inicio, data.fecha_fin_prevista,
            data.dia_vencimiento, data.plazo_pago_dias, data.forma_pago,
            data.tipo_documento_fiscal, iva_defecto, retencion_defecto, data.cuenta_bancaria_id, data.notas,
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
    tx.execute(
        "INSERT INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio) VALUES (?1,?2,1,?3)",
        params![id, data.inmueble_id, data.fecha_inicio],
    )?;
    vincular_inmuebles_adicionales(&tx, id, data.inmueble_id, &data.fecha_inicio, &data.inmuebles_adicionales)?;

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
