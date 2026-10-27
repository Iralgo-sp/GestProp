use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Proveedor {
    pub id:               i64,
    pub codigo:           String,
    pub tipo:             String,
    pub nombre:           String,
    pub nif:              Option<String>,
    pub nombre_comercial: Option<String>,
    pub telefono:         Option<String>,
    pub email:            Option<String>,
    pub direccion:        Option<String>,
    pub cp:               Option<String>,
    pub municipio:        Option<String>,
    pub provincia:        Option<String>,
    pub domicilio_fiscal: Option<String>,
    pub pais_residencia:  String,
    pub plazo_pago_dias:  i64,
    pub forma_pago:       String,
    pub iban:             Option<String>,
    pub iva_defecto:      Option<i64>,
    pub estado:           String,
    pub notas:            Option<String>,
    pub creado_en:        String,
    pub modificado_en:    String,
    pub archivado_en:     Option<String>,
    pub tipo_contable:    String,
}

#[derive(Debug, Deserialize)]
pub struct ProveedorInput {
    pub tipo:             Option<String>,
    pub nombre:           String,
    pub nif:              Option<String>,
    pub nombre_comercial: Option<String>,
    pub telefono:         Option<String>,
    pub email:            Option<String>,
    pub direccion:        Option<String>,
    pub cp:               Option<String>,
    pub municipio:        Option<String>,
    pub provincia:        Option<String>,
    pub domicilio_fiscal: Option<String>,
    pub pais_residencia:  Option<String>,
    pub plazo_pago_dias:  Option<i64>,
    pub forma_pago:       Option<String>,
    pub iban:             Option<String>,
    pub iva_defecto:      Option<i64>,
    pub notas:            Option<String>,
    pub tipo_contable:    Option<String>,
}

const SELECT_COLS: &str =
    "id, codigo, tipo, nombre, nif, nombre_comercial, telefono, email, direccion,
     cp, municipio, provincia, domicilio_fiscal, pais_residencia, plazo_pago_dias,
     forma_pago, iban, iva_defecto, estado, notas, creado_en, modificado_en, archivado_en,
     tipo_contable";

fn map_proveedor(row: &rusqlite::Row) -> rusqlite::Result<Proveedor> {
    Ok(Proveedor {
        id:               row.get(0)?,
        codigo:           row.get(1)?,
        tipo:             row.get(2)?,
        nombre:           row.get(3)?,
        nif:              row.get(4)?,
        nombre_comercial: row.get(5)?,
        telefono:         row.get(6)?,
        email:            row.get(7)?,
        direccion:        row.get(8)?,
        cp:               row.get(9)?,
        municipio:        row.get(10)?,
        provincia:        row.get(11)?,
        domicilio_fiscal: row.get(12)?,
        pais_residencia:  row.get(13)?,
        plazo_pago_dias:  row.get(14)?,
        forma_pago:       row.get(15)?,
        iban:             row.get(16)?,
        iva_defecto:      row.get(17)?,
        estado:           row.get(18)?,
        notas:            row.get(19)?,
        creado_en:        row.get(20)?,
        modificado_en:    row.get(21)?,
        archivado_en:     row.get(22)?,
        tipo_contable:    row.get::<_, Option<String>>(23)?.unwrap_or_else(|| "acreedor".into()),
    })
}

fn fetch_proveedor(conn: &rusqlite::Connection, id: i64) -> rusqlite::Result<Proveedor> {
    conn.query_row(
        &format!("SELECT {} FROM proveedor WHERE id = ?1", SELECT_COLS),
        params![id],
        map_proveedor,
    )
}

#[tauri::command]
pub fn listar_proveedores(state: State<DbState>) -> Result<Vec<Proveedor>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM proveedor WHERE archivado_en IS NULL ORDER BY nombre", SELECT_COLS
    ))?;
    let rows = stmt.query_map([], map_proveedor)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[tauri::command]
pub fn obtener_proveedor(id: i64, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(fetch_proveedor(&conn, id)?)
}

#[tauri::command]
pub fn crear_proveedor(data: ProveedorInput, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&conn, "PRV", "proveedor")?;
    conn.execute(
        "INSERT INTO proveedor (codigo, tipo, nombre, nif, nombre_comercial, telefono, email,
             direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia,
             plazo_pago_dias, forma_pago, iban, iva_defecto, notas, tipo_contable)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
        params![
            codigo,
            data.tipo.unwrap_or_else(|| "empresa".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.telefono, data.email, data.direccion,
            data.cp, data.municipio, data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.iva_defecto, data.notas,
            data.tipo_contable.unwrap_or_else(|| "acreedor".into()),
        ],
    )?;
    Ok(fetch_proveedor(&conn, conn.last_insert_rowid())?)
}

#[tauri::command]
pub fn actualizar_proveedor(id: i64, data: ProveedorInput, state: State<DbState>) -> Result<Proveedor, AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE proveedor SET tipo=?1, nombre=?2, nif=?3, nombre_comercial=?4,
             telefono=?5, email=?6, direccion=?7, cp=?8, municipio=?9, provincia=?10,
             domicilio_fiscal=?11, pais_residencia=?12, plazo_pago_dias=?13,
             forma_pago=?14, iban=?15, iva_defecto=?16, notas=?17, tipo_contable=?18,
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?19",
        params![
            data.tipo.unwrap_or_else(|| "empresa".into()),
            data.nombre, data.nif, data.nombre_comercial,
            data.telefono, data.email, data.direccion,
            data.cp, data.municipio, data.provincia,
            data.domicilio_fiscal,
            data.pais_residencia.unwrap_or_else(|| "ES".into()),
            data.plazo_pago_dias.unwrap_or(30),
            data.forma_pago.unwrap_or_else(|| "transferencia".into()),
            data.iban, data.iva_defecto, data.notas,
            data.tipo_contable.unwrap_or_else(|| "acreedor".into()),
            id,
        ],
    )?;
    Ok(fetch_proveedor(&conn, id)?)
}

#[tauri::command]
pub fn archivar_proveedor(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "UPDATE proveedor SET estado='archivado',
             archivado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             modificado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_proveedor(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap();
    let tx = conn.transaction()?;

    // Datos propios del proveedor: se eliminan con él.
    tx.execute("DELETE FROM proveedor_cuenta_bancaria WHERE proveedor_id = ?1", params![id])?;
    tx.execute("DELETE FROM proveedor_cuenta_contable WHERE proveedor_id = ?1", params![id])?;

    // El propio proveedor: falla si tiene gastos, pagos, incidencias o
    // previsiones de gasto vinculados.
    match tx.execute("DELETE FROM proveedor WHERE id = ?1", params![id]) {
        Ok(_) => { tx.commit()?; Ok(()) }
        Err(e) if crate::db::es_violacion_fk(&e) => Err(AppError {
            codigo:  "EN_USO".into(),
            mensaje: "No se puede eliminar: el proveedor tiene gastos, pagos o incidencias vinculados. Archívalo en su lugar.".into(),
        }),
        Err(e) => Err(e.into()),
    }
}

// ── Cuentas por defecto del proveedor (contabilidad, por titular) ──
// Dos roles posibles: "gasto" (6xx, usada al contabilizar sus facturas)
// y "acreedor" (400/410, su propia cuenta de pasivo — sustituye al 410
// genérico si se indica).

#[derive(Debug, Serialize)]
pub struct CuentaProveedorItem {
    pub cuenta_contable_id: i64,
    pub codigo:             String,
    pub nombre:             String,
}

/// Uso interno (p. ej. desde economico.rs al registrar/contabilizar un
/// gasto o al aplicar un pago) — sin envolver en AppError, solo el id
/// resuelto o None. `rol` es "gasto" o "acreedor".
pub fn resolver_cuenta_proveedor(conn: &rusqlite::Connection, proveedor_id: i64, titular_id: i64, rol: &str) -> Option<i64> {
    conn.query_row(
        "SELECT cuenta_contable_id FROM proveedor_cuenta_contable WHERE proveedor_id = ?1 AND titular_id = ?2 AND rol = ?3",
        params![proveedor_id, titular_id, rol],
        |r| r.get(0),
    ).ok()
}

#[tauri::command]
pub fn obtener_cuenta_proveedor(proveedor_id: i64, titular_id: i64, rol: String, state: State<DbState>) -> Result<Option<CuentaProveedorItem>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(conn.query_row(
        "SELECT c.id, c.codigo, c.nombre FROM proveedor_cuenta_contable pcc
         JOIN cuenta_contable c ON c.id = pcc.cuenta_contable_id
         WHERE pcc.proveedor_id = ?1 AND pcc.titular_id = ?2 AND pcc.rol = ?3",
        params![proveedor_id, titular_id, rol],
        |row| Ok(CuentaProveedorItem { cuenta_contable_id: row.get(0)?, codigo: row.get(1)?, nombre: row.get(2)? }),
    ).ok())
}

#[tauri::command]
pub fn guardar_cuenta_proveedor(proveedor_id: i64, titular_id: i64, rol: String, cuenta_contable_id: Option<i64>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match cuenta_contable_id {
        Some(cid) => {
            conn.execute(
                "INSERT INTO proveedor_cuenta_contable (proveedor_id, titular_id, rol, cuenta_contable_id) VALUES (?1,?2,?3,?4)
                 ON CONFLICT (proveedor_id, titular_id, rol) DO UPDATE SET cuenta_contable_id = excluded.cuenta_contable_id",
                params![proveedor_id, titular_id, rol, cid],
            )?;
        }
        None => {
            conn.execute(
                "DELETE FROM proveedor_cuenta_contable WHERE proveedor_id = ?1 AND titular_id = ?2 AND rol = ?3",
                params![proveedor_id, titular_id, rol],
            )?;
        }
    }
    Ok(())
}

// ── Cuenta bancaria propia para pagar por recibo ──────────────────
// (una de las cuentas del propio titular — para cuando forma_pago =
// 'recibo': de cuál de nuestras cuentas nos va a cobrar el proveedor).

#[derive(Debug, Serialize)]
pub struct CuentaBancariaRef {
    pub cuenta_bancaria_id: i64,
    pub alias:              String,
    pub iban:               String,
}

#[tauri::command]
pub fn obtener_cuenta_bancaria_proveedor(proveedor_id: i64, titular_id: i64, state: State<DbState>) -> Result<Option<CuentaBancariaRef>, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(conn.query_row(
        "SELECT cb.id, cb.alias, cb.iban FROM proveedor_cuenta_bancaria pcb
         JOIN cuenta_bancaria cb ON cb.id = pcb.cuenta_bancaria_id
         WHERE pcb.proveedor_id = ?1 AND pcb.titular_id = ?2",
        params![proveedor_id, titular_id],
        |row| Ok(CuentaBancariaRef { cuenta_bancaria_id: row.get(0)?, alias: row.get(1)?, iban: row.get(2)? }),
    ).ok())
}

#[tauri::command]
pub fn guardar_cuenta_bancaria_proveedor(proveedor_id: i64, titular_id: i64, cuenta_bancaria_id: Option<i64>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    match cuenta_bancaria_id {
        Some(cbid) => {
            conn.execute(
                "INSERT INTO proveedor_cuenta_bancaria (proveedor_id, titular_id, cuenta_bancaria_id) VALUES (?1,?2,?3)
                 ON CONFLICT (proveedor_id, titular_id) DO UPDATE SET cuenta_bancaria_id = excluded.cuenta_bancaria_id",
                params![proveedor_id, titular_id, cbid],
            )?;
        }
        None => {
            conn.execute(
                "DELETE FROM proveedor_cuenta_bancaria WHERE proveedor_id = ?1 AND titular_id = ?2",
                params![proveedor_id, titular_id],
            )?;
        }
    }
    Ok(())
}
