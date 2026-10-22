use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Inmueble {
    pub id:                 i64,
    pub codigo:             String,
    pub nombre:             Option<String>,
    pub tipo:               String,
    pub direccion:          String,
    pub cp:                 Option<String>,
    pub municipio:          Option<String>,
    pub provincia:          Option<String>,
    pub comunidad_autonoma: Option<String>,
    pub ref_catastral:      Option<String>,
    pub ref_registral:      Option<String>,
    pub superficie_m2:      Option<f64>,
    pub superficie_util_m2: Option<f64>,
    pub descripcion:        Option<String>,
    pub uso_fiscal:         String,
    pub estado_manual:      Option<String>,
    pub motivo_estado:      Option<String>,
    pub fecha_estado:       Option<String>,
    pub notas:              Option<String>,
    pub creado_en:          String,
    pub modificado_en:      String,
    pub archivado_en:       Option<String>,
    /// Ingresos y gastos acumulados ANTES de dar de alta el inmueble en la
    /// app (p. ej. llevaba años alquilado) — para que la rentabilidad
    /// histórica no arranque de cero el día que se empieza a usar GestProp.
    pub historico_ingresos: Option<i64>, // céntimos
    pub historico_gastos:   Option<i64>, // céntimos
    // calculado
    pub estado_ocupacion:   Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct InmuebleInput {
    pub nombre:             Option<String>,
    pub tipo:               String,
    pub direccion:          String,
    pub cp:                 Option<String>,
    pub municipio:          Option<String>,
    pub provincia:          Option<String>,
    pub comunidad_autonoma: Option<String>,
    pub ref_catastral:      Option<String>,
    pub ref_registral:      Option<String>,
    pub superficie_m2:      Option<f64>,
    pub superficie_util_m2: Option<f64>,
    pub descripcion:        Option<String>,
    pub uso_fiscal:         Option<String>,
    pub notas:              Option<String>,
    pub historico_ingresos: Option<i64>, // céntimos
    pub historico_gastos:   Option<i64>, // céntimos
}

fn map_inmueble(row: &rusqlite::Row) -> rusqlite::Result<Inmueble> {
    Ok(Inmueble {
        id:                 row.get(0)?,
        codigo:             row.get(1)?,
        nombre:             row.get(2)?,
        tipo:               row.get(3)?,
        direccion:          row.get(4)?,
        cp:                 row.get(5)?,
        municipio:          row.get(6)?,
        provincia:          row.get(7)?,
        comunidad_autonoma: row.get(8)?,
        ref_catastral:      row.get(9)?,
        ref_registral:      row.get(10)?,
        superficie_m2:      row.get(11)?,
        superficie_util_m2: row.get(12)?,
        descripcion:        row.get(13)?,
        uso_fiscal:         row.get(14)?,
        estado_manual:      row.get(15)?,
        motivo_estado:      row.get(16)?,
        fecha_estado:       row.get(17)?,
        notas:              row.get(18)?,
        creado_en:          row.get(19)?,
        modificado_en:      row.get(20)?,
        archivado_en:       row.get(21)?,
        historico_ingresos: row.get(22)?,
        historico_gastos:   row.get(23)?,
        estado_ocupacion:   row.get(24)?,
    })
}

const SELECT_SQL: &str = "
    SELECT i.id, i.codigo, i.nombre, i.tipo, i.direccion, i.cp, i.municipio,
           i.provincia, i.comunidad_autonoma, i.ref_catastral, i.ref_registral,
           i.superficie_m2, i.superficie_util_m2, i.descripcion, i.uso_fiscal, i.estado_manual,
           i.motivo_estado, i.fecha_estado, i.notas, i.creado_en, i.modificado_en,
           i.archivado_en, i.historico_ingresos, i.historico_gastos,
           CASE
             WHEN i.estado_manual = 'archivado' THEN 'archivado'
             WHEN i.estado_manual = 'no_disponible' THEN 'no_disponible'
             WHEN i.estado_manual = 'reservado' THEN 'reservado'
             WHEN EXISTS (
               SELECT 1 FROM contrato_inmueble ci
               JOIN contrato c ON c.id = ci.contrato_id
               WHERE ci.inmueble_id = i.id
                 AND c.estado = 'activo'
                 AND ci.fecha_inicio <= date('now')
                 AND (ci.fecha_fin IS NULL OR ci.fecha_fin >= date('now'))
             ) THEN 'alquilado'
             ELSE 'disponible'
           END AS estado_ocupacion
    FROM inmueble i
";

#[tauri::command]
pub fn listar_inmuebles(titular_id: Option<i64>, solo_archivados: Option<bool>, state: State<DbState>) -> Result<Vec<Inmueble>, AppError> {
    let conn = state.0.lock().unwrap();
    let archivo_filter = if solo_archivados.unwrap_or(false) {
        "i.archivado_en IS NOT NULL"
    } else {
        "i.archivado_en IS NULL"
    };
    if let Some(tid) = titular_id {
        let sql = format!(
            "{} JOIN titularidad t ON t.inmueble_id = i.id AND t.fecha_fin IS NULL \
             WHERE {} AND t.titular_id = ?1 ORDER BY i.codigo",
            SELECT_SQL, archivo_filter
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![tid], map_inmueble)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    } else {
        let sql = format!("{} WHERE {} ORDER BY i.codigo", SELECT_SQL, archivo_filter);
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_inmueble)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }
}

#[tauri::command]
pub fn desarchivar_inmueble(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE inmueble SET estado_manual = NULL, archivado_en = NULL,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn obtener_inmueble(id: i64, state: State<DbState>) -> Result<Inmueble, AppError> {
    let conn = state.0.lock().unwrap();
    let sql = format!("{} WHERE i.id = ?1", SELECT_SQL);
    let t = conn.query_row(&sql, params![id], map_inmueble)?;
    Ok(t)
}

#[tauri::command]
pub fn crear_inmueble(data: InmuebleInput, state: State<DbState>) -> Result<Inmueble, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "INM", "inmueble")?;

    conn.execute(
        "INSERT INTO inmueble (codigo, nombre, tipo, direccion, cp, municipio, provincia,
             comunidad_autonoma, ref_catastral, ref_registral, superficie_m2, superficie_util_m2,
             descripcion, uso_fiscal, notas, historico_ingresos, historico_gastos)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
        params![
            codigo, data.nombre, data.tipo, data.direccion, data.cp,
            data.municipio, data.provincia, data.comunidad_autonoma,
            data.ref_catastral, data.ref_registral, data.superficie_m2, data.superficie_util_m2,
            data.descripcion,
            data.uso_fiscal.unwrap_or_else(|| "vivienda".into()),
            data.notas, data.historico_ingresos, data.historico_gastos,
        ],
    )?;

    let id = conn.last_insert_rowid();
    let sql = format!("{} WHERE i.id = ?1", SELECT_SQL);
    let inmueble = conn.query_row(&sql, params![id], map_inmueble)?;
    Ok(inmueble)
}

#[tauri::command]
pub fn actualizar_inmueble(id: i64, data: InmuebleInput, state: State<DbState>) -> Result<Inmueble, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE inmueble SET nombre=?1, tipo=?2, direccion=?3, cp=?4, municipio=?5,
             provincia=?6, comunidad_autonoma=?7, ref_catastral=?8, ref_registral=?9,
             superficie_m2=?10, superficie_util_m2=?11, descripcion=?12, uso_fiscal=?13, notas=?14,
             historico_ingresos=?15, historico_gastos=?16,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?17",
        params![
            data.nombre, data.tipo, data.direccion, data.cp,
            data.municipio, data.provincia, data.comunidad_autonoma,
            data.ref_catastral, data.ref_registral, data.superficie_m2, data.superficie_util_m2,
            data.descripcion,
            data.uso_fiscal.unwrap_or_else(|| "vivienda".into()),
            data.notas, data.historico_ingresos, data.historico_gastos, id,
        ],
    )?;
    let sql = format!("{} WHERE i.id = ?1", SELECT_SQL);
    let inmueble = conn.query_row(&sql, params![id], map_inmueble)?;
    Ok(inmueble)
}

#[tauri::command]
pub fn archivar_inmueble(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE inmueble SET estado_manual = 'archivado',
             archivado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_inmueble(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;

    // La titularidad es estructura propia del inmueble (se crea junto con él
    // al asignarle un titular) — se elimina junto con él, no bloquea el borrado.
    tx.execute("DELETE FROM titularidad WHERE inmueble_id = ?1", params![id])?;

    match tx.execute("DELETE FROM inmueble WHERE id = ?1", params![id]) {
        Ok(_) => { tx.commit()?; Ok(()) }
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el inmueble tiene contratos, facturas, gastos o incidencias vinculados. Archívalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

// ── Titularidad ────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Titularidad {
    pub id:                 i64,
    pub inmueble_id:        i64,
    pub titular_id:         i64,
    pub fecha_inicio:       String,
    pub fecha_fin:          Option<String>,
    pub fecha_adquisicion:  Option<String>,
    pub precio_adquisicion: Option<i64>,
    pub gastos_adquisicion: Option<i64>,
    pub notario:            Option<String>,
    pub promotora:          Option<String>,
    pub notas:              Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TitularidadInput {
    pub inmueble_id:        i64,
    pub titular_id:         i64,
    pub fecha_inicio:       String,
    pub fecha_fin:          Option<String>,
    pub fecha_adquisicion:  Option<String>,
    pub precio_adquisicion: Option<i64>,
    pub gastos_adquisicion: Option<i64>,
    pub notario:            Option<String>,
    pub promotora:          Option<String>,
    pub notas:              Option<String>,
}

fn map_titularidad(row: &rusqlite::Row) -> rusqlite::Result<Titularidad> {
    Ok(Titularidad {
        id:                 row.get(0)?,
        inmueble_id:        row.get(1)?,
        titular_id:         row.get(2)?,
        fecha_inicio:       row.get(3)?,
        fecha_fin:          row.get(4)?,
        fecha_adquisicion:  row.get(5)?,
        precio_adquisicion: row.get(6)?,
        gastos_adquisicion: row.get(7)?,
        notario:            row.get(8)?,
        promotora:          row.get(9)?,
        notas:              row.get(10)?,
    })
}

const SELECT_TITULARIDAD: &str =
    "SELECT id, inmueble_id, titular_id, fecha_inicio, fecha_fin,
            fecha_adquisicion, precio_adquisicion, gastos_adquisicion, notario, promotora, notas
     FROM titularidad";

#[tauri::command]
pub fn listar_titularidades(inmueble_id: i64, state: State<DbState>) -> Result<Vec<Titularidad>, AppError> {
    let conn = state.0.lock().unwrap();
    let sql = format!("{} WHERE inmueble_id = ?1 ORDER BY fecha_inicio DESC", SELECT_TITULARIDAD);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![inmueble_id], map_titularidad)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn asignar_titular_inmueble(data: TitularidadInput, state: State<DbState>) -> Result<Titularidad, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "INSERT INTO titularidad (inmueble_id, titular_id, fecha_inicio, fecha_fin,
             fecha_adquisicion, precio_adquisicion, gastos_adquisicion, notario, promotora, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
        params![
            data.inmueble_id, data.titular_id, data.fecha_inicio, data.fecha_fin,
            data.fecha_adquisicion, data.precio_adquisicion, data.gastos_adquisicion,
            data.notario, data.promotora, data.notas,
        ],
    )?;
    let id = conn.last_insert_rowid();
    let sql = format!("{} WHERE id = ?1", SELECT_TITULARIDAD);
    let t = conn.query_row(&sql, params![id], map_titularidad)?;
    Ok(t)
}

/// Datos de adquisición de una titularidad ya existente (fecha, precio de
/// compra, gastos de adquisición). Se separan de `asignar_titular_inmueble`
/// porque esos datos normalmente se conocen/corrigen después de dar de alta
/// el inmueble, no en el momento de crearlo — y sirven de base para el
/// informe de Ocupación y rentabilidad (Informes).
#[tauri::command]
pub fn actualizar_datos_adquisicion(
    titularidad_id: i64,
    fecha_adquisicion: Option<String>,
    precio_adquisicion: Option<i64>,
    gastos_adquisicion: Option<i64>,
    notario: Option<String>,
    promotora: Option<String>,
    state: State<DbState>,
) -> Result<Titularidad, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE titularidad SET fecha_adquisicion = ?2, precio_adquisicion = ?3, gastos_adquisicion = ?4,
             notario = ?5, promotora = ?6
         WHERE id = ?1",
        params![titularidad_id, fecha_adquisicion, precio_adquisicion, gastos_adquisicion, notario, promotora],
    )?;
    let sql = format!("{} WHERE id = ?1", SELECT_TITULARIDAD);
    let t = conn.query_row(&sql, params![titularidad_id], map_titularidad)?;
    Ok(t)
}
