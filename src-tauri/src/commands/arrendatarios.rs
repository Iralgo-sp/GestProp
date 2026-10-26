use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Arrendatario {
    pub id:                i64,
    pub codigo:            String,
    pub tipo_persona:      String,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub es_empresario:     bool,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   String,
    pub idioma:            String,
    pub email_facturacion: Option<String>,
    pub forma_pago:        String,
    pub iban:              Option<String>,
    pub iva_defecto:       Option<i64>,
    pub retencion_defecto: Option<i64>,
    pub estado:            String,
    pub notas:             Option<String>,
    pub creado_en:         String,
    pub modificado_en:     String,
    pub archivado_en:      Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ArrendatarioInput {
    pub tipo_persona:      Option<String>,
    pub nombre:            String,
    pub nif:               Option<String>,
    pub nombre_comercial:  Option<String>,
    pub es_empresario:     Option<bool>,
    pub telefono:          Option<String>,
    pub email:             Option<String>,
    pub direccion:         Option<String>,
    pub cp:                Option<String>,
    pub municipio:         Option<String>,
    pub provincia:         Option<String>,
    pub domicilio_fiscal:  Option<String>,
    pub pais_residencia:   Option<String>,
    pub idioma:            Option<String>,
    pub email_facturacion: Option<String>,
    pub forma_pago:        Option<String>,
    pub iban:              Option<String>,
    pub iva_defecto:       Option<i64>,
    pub retencion_defecto: Option<i64>,
    pub notas:             Option<String>,
}

const SELECT_COLS: &str =
    "id, codigo, tipo_persona, nombre, nif, nombre_comercial, es_empresario,
     telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia, idioma,
     email_facturacion, forma_pago, iban, iva_defecto, retencion_defecto, estado, notas,
     creado_en, modificado_en, archivado_en";

fn map_arrendatario(row: &rusqlite::Row) -> rusqlite::Result<Arrendatario> {
    Ok(Arrendatario {
        id:                row.get(0)?,
        codigo:            row.get(1)?,
        tipo_persona:      row.get(2)?,
        nombre:            row.get(3)?,
        nif:               row.get(4)?,
        nombre_comercial:  row.get(5)?,
        es_empresario:     row.get(6)?,
        telefono:          row.get(7)?,
        email:             row.get(8)?,
        direccion:         row.get(9)?,
        cp:                row.get(10)?,
        municipio:         row.get(11)?,
        provincia:         row.get(12)?,
        domicilio_fiscal:  row.get(13)?,
        pais_residencia:   row.get(14)?,
        idioma:            row.get(15)?,
        email_facturacion: row.get(16)?,
        forma_pago:        row.get(17)?,
        iban:              row.get(18)?,
        iva_defecto:       row.get(19)?,
        retencion_defecto: row.get(20)?,
        estado:            row.get(21)?,
        notas:             row.get(22)?,
        creado_en:         row.get(23)?,
        modificado_en:     row.get(24)?,
        archivado_en:      row.get(25)?,
    })
}

fn fetch_arrendatario(conn: &rusqlite::Connection, id: i64) -> rusqlite::Result<Arrendatario> {
    conn.query_row(
        &format!("SELECT {} FROM arrendatario WHERE id = ?1", SELECT_COLS),
        params![id],
        map_arrendatario,
    )
}

#[tauri::command]
pub fn listar_arrendatarios(state: State<DbState>) -> Result<Vec<Arrendatario>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM arrendatario WHERE archivado_en IS NULL ORDER BY nombre", SELECT_COLS
    ))?;
    let rows = stmt.query_map([], map_arrendatario)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_arrendatario(id: i64, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn crear_arrendatario(data: ArrendatarioInput, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "ARR", "arrendatario")?;

    conn.execute(
        "INSERT INTO arrendatario (codigo, tipo_persona, nombre, nif, nombre_comercial,
             es_empresario, telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal,
             pais_residencia, idioma, email_facturacion, forma_pago, iban, iva_defecto, retencion_defecto, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21)",
        params![
            codigo,
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.es_empresario.unwrap_or(false),
            data.telefono, data.email, data.direccion, data.cp, data.municipio, data.provincia, data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.idioma.unwrap_or_else(|| "es".into()),
            data.email_facturacion,
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.iva_defecto, data.retencion_defecto, data.notas,
        ],
    )?;

    let id = conn.last_insert_rowid();
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn actualizar_arrendatario(id: i64, data: ArrendatarioInput, state: State<DbState>) -> Result<Arrendatario, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE arrendatario SET tipo_persona=?1, nombre=?2, nif=?3, nombre_comercial=?4,
             es_empresario=?5, telefono=?6, email=?7, direccion=?8, cp=?9, municipio=?10, provincia=?11,
             domicilio_fiscal=?12, pais_residencia=?13, idioma=?14, email_facturacion=?15,
             forma_pago=?16, iban=?17, iva_defecto=?18, retencion_defecto=?19, notas=?20,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?21",
        params![
            data.tipo_persona.unwrap_or_else(|| "fisica".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.es_empresario.unwrap_or(false),
            data.telefono, data.email, data.direccion, data.cp, data.municipio, data.provincia, data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.idioma.unwrap_or_else(|| "es".into()),
            data.email_facturacion,
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.iva_defecto, data.retencion_defecto, data.notas, id,
        ],
    )?;
    Ok(fetch_arrendatario(&conn, id)?)
}

#[tauri::command]
pub fn archivar_arrendatario(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE arrendatario SET estado = 'archivado',
             archivado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_arrendatario(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;

    // Datos propios del arrendatario: se eliminan con él.
    tx.execute("DELETE FROM arrendatario_cuenta_bancaria  WHERE arrendatario_id = ?1", params![id])?;
    tx.execute("DELETE FROM arrendatario_cuenta_contable  WHERE arrendatario_id = ?1", params![id])?;
    tx.execute("DELETE FROM contrato_participante         WHERE arrendatario_id = ?1", params![id])?;

    // El propio arrendatario: falla si tiene facturas o cobros vinculados.
    match tx.execute("DELETE FROM arrendatario WHERE id = ?1", params![id]) {
        Ok(_) => { tx.commit()?; Ok(()) }
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el arrendatario tiene facturas o cobros vinculados. Archívalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

// ── Cuenta de cliente por defecto (contabilidad, por titular) ────
// 430, usada al emitir sus facturas y al aplicarles un cobro — sustituye
// al 430 genérico si se indica.

#[derive(Debug, Serialize)]
pub struct CuentaClienteArrendatario {
    pub cuenta_contable_id: i64,
    pub codigo:             String,
    pub nombre:             String,
}

/// Uso interno (desde economico.rs al emitir una factura o aplicar un
/// cobro) — sin envolver en AppError, solo el id resuelto o None.
pub fn resolver_cuenta_cliente_arrendatario(conn: &rusqlite::Connection, arrendatario_id: i64, titular_id: i64) -> Option<i64> {
    conn.query_row(
        "SELECT cuenta_contable_id FROM arrendatario_cuenta_contable WHERE arrendatario_id = ?1 AND titular_id = ?2",
        params![arrendatario_id, titular_id],
        |r| r.get(0),
    ).ok()
}

#[tauri::command]
pub fn obtener_cuenta_cliente_arrendatario(arrendatario_id: i64, titular_id: i64, state: State<DbState>) -> Result<Option<CuentaClienteArrendatario>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(conn.query_row(
        "SELECT c.id, c.codigo, c.nombre FROM arrendatario_cuenta_contable acc
         JOIN cuenta_contable c ON c.id = acc.cuenta_contable_id
         WHERE acc.arrendatario_id = ?1 AND acc.titular_id = ?2",
        params![arrendatario_id, titular_id],
        |row| Ok(CuentaClienteArrendatario { cuenta_contable_id: row.get(0)?, codigo: row.get(1)?, nombre: row.get(2)? }),
    ).ok())
}

#[tauri::command]
pub fn guardar_cuenta_cliente_arrendatario(arrendatario_id: i64, titular_id: i64, cuenta_contable_id: Option<i64>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match cuenta_contable_id {
        Some(cid) => {
            conn.execute(
                "INSERT INTO arrendatario_cuenta_contable (arrendatario_id, titular_id, cuenta_contable_id) VALUES (?1,?2,?3)
                 ON CONFLICT (arrendatario_id, titular_id) DO UPDATE SET cuenta_contable_id = excluded.cuenta_contable_id",
                params![arrendatario_id, titular_id, cid],
            )?;
        }
        None => {
            conn.execute(
                "DELETE FROM arrendatario_cuenta_contable WHERE arrendatario_id = ?1 AND titular_id = ?2",
                params![arrendatario_id, titular_id],
            )?;
        }
    }
    Ok(())
}

// ── Cuenta bancaria propia para cobrar por transferencia ──────────
// (una de las cuentas del propio titular, no del arrendatario — para
// cuando forma_pago = 'transferencia': a cuál de nuestras cuentas nos
// tiene que ingresar).

#[derive(Debug, Serialize)]
pub struct CuentaBancariaRef {
    pub cuenta_bancaria_id: i64,
    pub alias:              String,
    pub iban:               String,
}

#[tauri::command]
pub fn obtener_cuenta_bancaria_arrendatario(arrendatario_id: i64, titular_id: i64, state: State<DbState>) -> Result<Option<CuentaBancariaRef>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(conn.query_row(
        "SELECT cb.id, cb.alias, cb.iban FROM arrendatario_cuenta_bancaria acb
         JOIN cuenta_bancaria cb ON cb.id = acb.cuenta_bancaria_id
         WHERE acb.arrendatario_id = ?1 AND acb.titular_id = ?2",
        params![arrendatario_id, titular_id],
        |row| Ok(CuentaBancariaRef { cuenta_bancaria_id: row.get(0)?, alias: row.get(1)?, iban: row.get(2)? }),
    ).ok())
}

#[tauri::command]
pub fn guardar_cuenta_bancaria_arrendatario(arrendatario_id: i64, titular_id: i64, cuenta_bancaria_id: Option<i64>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match cuenta_bancaria_id {
        Some(cbid) => {
            conn.execute(
                "INSERT INTO arrendatario_cuenta_bancaria (arrendatario_id, titular_id, cuenta_bancaria_id) VALUES (?1,?2,?3)
                 ON CONFLICT (arrendatario_id, titular_id) DO UPDATE SET cuenta_bancaria_id = excluded.cuenta_bancaria_id",
                params![arrendatario_id, titular_id, cbid],
            )?;
        }
        None => {
            conn.execute(
                "DELETE FROM arrendatario_cuenta_bancaria WHERE arrendatario_id = ?1 AND titular_id = ?2",
                params![arrendatario_id, titular_id],
            )?;
        }
    }
    Ok(())
}
