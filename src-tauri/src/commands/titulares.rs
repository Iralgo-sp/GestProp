use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

fn fetch_titular(conn: &rusqlite::Connection, id: i64) -> rusqlite::Result<Titular> {
    conn.query_row(
        &format!("SELECT {} FROM titular WHERE id = ?1", SELECT_COLS),
        params![id],
        map_titular,
    )
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Titular {
    pub id:                i64,
    pub codigo:            String,
    pub tipo_persona:      String,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   String,
    pub regimen_iva:       String,
    pub deducibilidad_iva: String,
    pub email_facturacion: Option<String>,
    pub logotipo_ruta:     Option<String>,
    pub idioma:            String,
    pub plazo_pago_dias:   i64,
    pub carpeta_documentos: Option<String>,
    pub contabilidad_activa: bool,
    pub estado:            String,
    pub notas:             Option<String>,
    pub creado_en:         String,
    pub modificado_en:     String,
    pub archivado_en:      Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TitularInput {
    pub tipo_persona:      Option<String>,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   Option<String>,
    pub regimen_iva:       Option<String>,
    pub deducibilidad_iva: Option<String>,
    pub email_facturacion: Option<String>,
    pub idioma:            Option<String>,
    pub plazo_pago_dias:   Option<i64>,
    pub carpeta_documentos: Option<String>,
    pub notas:             Option<String>,
}

fn map_titular(row: &rusqlite::Row) -> rusqlite::Result<Titular> {
    Ok(Titular {
        id:                row.get(0)?,
        codigo:            row.get(1)?,
        tipo_persona:      row.get(2)?,
        nombre:            row.get(3)?,
        nif:               row.get(4)?,
        nombre_comercial:  row.get(5)?,
        telefono:          row.get(6)?,
        email:             row.get(7)?,
        direccion:         row.get(8)?,
        cp:                row.get(9)?,
        municipio:         row.get(10)?,
        provincia:         row.get(11)?,
        domicilio_fiscal:  row.get(12)?,
        pais_residencia:   row.get(13)?,
        regimen_iva:       row.get(14)?,
        deducibilidad_iva: row.get(15)?,
        email_facturacion: row.get(16)?,
        logotipo_ruta:     row.get(17)?,
        idioma:            row.get(18)?,
        plazo_pago_dias:   row.get(19)?,
        carpeta_documentos: row.get(20)?,
        contabilidad_activa: row.get(21)?,
        estado:            row.get(22)?,
        notas:             row.get(23)?,
        creado_en:         row.get(24)?,
        modificado_en:     row.get(25)?,
        archivado_en:      row.get(26)?,
    })
}

const SELECT_COLS: &str =
    "id, codigo, tipo_persona, nombre, nif, nombre_comercial, telefono, email,
     direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia,
     regimen_iva, deducibilidad_iva, email_facturacion, logotipo_ruta, idioma,
     plazo_pago_dias, carpeta_documentos, contabilidad_activa, estado, notas,
     creado_en, modificado_en, archivado_en";

#[tauri::command]
pub fn listar_titulares(state: State<DbState>) -> Result<Vec<Titular>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM titular ORDER BY nombre", SELECT_COLS
    ))?;
    let rows = stmt.query_map([], map_titular)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_titular(id: i64, state: State<DbState>) -> Result<Titular, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(fetch_titular(&conn, id)?)
}

#[tauri::command]
pub fn crear_titular(data: TitularInput, state: State<DbState>) -> Result<Titular, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "TIT", "titular")?;

    conn.execute(
        "INSERT INTO titular (codigo, tipo_persona, nombre, nif, nombre_comercial,
             telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal,
             pais_residencia, regimen_iva, deducibilidad_iva, email_facturacion,
             idioma, plazo_pago_dias, carpeta_documentos, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        params![
            codigo,
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre,
            data.nif,
            data.nombre_comercial,
            data.telefono,
            data.email,
            data.direccion,
            data.cp,
            data.municipio,
            data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.regimen_iva.unwrap_or_else(|| "general".into()),
            data.deducibilidad_iva.unwrap_or_else(|| "total".into()),
            data.email_facturacion,
            data.idioma.unwrap_or_else(|| "es".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.carpeta_documentos,
            data.notas,
        ],
    )?;

    let id = conn.last_insert_rowid();
    Ok(fetch_titular(&conn, id)?)
}

#[tauri::command]
pub fn actualizar_titular(id: i64, data: TitularInput, state: State<DbState>) -> Result<Titular, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE titular SET tipo_persona=?1, nombre=?2, nif=?3, nombre_comercial=?4,
             telefono=?5, email=?6, direccion=?7, cp=?8, municipio=?9, provincia=?10,
             domicilio_fiscal=?11, pais_residencia=?12, regimen_iva=?13,
             deducibilidad_iva=?14, email_facturacion=?15, idioma=?16,
             plazo_pago_dias=?17, carpeta_documentos=?18, notas=?19,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?20",
        params![
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre,
            data.nif, data.nombre_comercial, data.telefono, data.email,
            data.direccion, data.cp, data.municipio, data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.regimen_iva.unwrap_or_else(|| "general".into()),
            data.deducibilidad_iva.unwrap_or_else(|| "total".into()),
            data.email_facturacion,
            data.idioma.unwrap_or_else(|| "es".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.carpeta_documentos,
            data.notas, id,
        ],
    )?;
    Ok(fetch_titular(&conn, id)?)
}

#[tauri::command]
pub fn archivar_titular(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE titular SET estado = 'archivado',
             archivado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_titular(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;

    // Configuración propia del titular (series de facturación, cuentas
    // bancarias, prorrateos) — se elimina junto con él, no bloquea el borrado.
    // Los vínculos a cuenta_bancaria se borran antes que las propias cuentas,
    // porque las referencian por FK.
    tx.execute("DELETE FROM serie_factura WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM serie_factura_config WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM proveedor_cuenta_bancaria WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM arrendatario_cuenta_bancaria WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM cuenta_bancaria WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM prorrata_titular WHERE titular_id = ?1", params![id])?;

    // Plan de cuentas y numeración de asientos del módulo de contabilidad —
    // estructura propia del titular; si tiene asientos confirmados, el
    // DELETE FROM titular de más abajo fallará por FK (igual que con
    // inmuebles/facturas), indicando que hay que archivar en su lugar.
    tx.execute("DELETE FROM proveedor_cuenta_contable WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM arrendatario_cuenta_contable WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM cuenta_contable WHERE titular_id = ?1", params![id])?;
    tx.execute("DELETE FROM serie_asiento WHERE titular_id = ?1", params![id])?;

    match tx.execute("DELETE FROM titular WHERE id = ?1", params![id]) {
        Ok(_) => { tx.commit()?; Ok(()) }
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el titular tiene inmuebles, facturas, cobros, gastos o asientos contables vinculados. Archívalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

#[tauri::command]
pub fn desarchivar_titular(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE titular SET estado = 'activo', archivado_en = NULL,
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}
