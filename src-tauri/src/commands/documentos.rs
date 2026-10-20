use crate::{db::DbState, error::AppError};
use rusqlite::params;
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Serialize)]
pub struct DocItem {
    pub documento_id:        i64,
    pub vinculo_id:          i64,
    pub codigo:              String,
    pub tipo:                String,
    pub nombre:              String,
    pub fecha_documento:     Option<String>,
    pub ruta:                Option<String>,
    pub notas:               Option<String>,
    pub fecha_incorporacion: String,
}

pub fn ruta_absoluta(app: &AppHandle, ruta: &str) -> PathBuf {
    let p = std::path::Path::new(ruta);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        app.path().app_data_dir().unwrap().join(ruta)
    }
}

fn nombre_unico(original: &str) -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let micros = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros();
    let ext = std::path::Path::new(original)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    if ext.is_empty() {
        format!("{micros:x}")
    } else {
        format!("{micros:x}.{}", ext.to_lowercase())
    }
}

#[tauri::command]
pub fn listar_docs_entidad(
    state: State<DbState>,
    entidad_tipo: String,
    entidad_id: i64,
) -> Result<Vec<DocItem>, AppError> {
    let db = state.0.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT d.id, dv.id, d.codigo, d.tipo, d.nombre,
                d.fecha_documento, d.ruta, d.notas, d.fecha_incorporacion
         FROM documento d
         JOIN documento_vinculo dv ON dv.documento_id = d.id
         WHERE dv.entidad_tipo = ?1 AND dv.entidad_id = ?2
         ORDER BY d.fecha_incorporacion DESC",
    )?;
    let items = stmt.query_map(params![entidad_tipo, entidad_id], |row| {
        Ok(DocItem {
            documento_id:        row.get(0)?,
            vinculo_id:          row.get(1)?,
            codigo:              row.get(2)?,
            tipo:                row.get(3)?,
            nombre:              row.get(4)?,
            fecha_documento:     row.get(5)?,
            ruta:                row.get(6)?,
            notas:               row.get(7)?,
            fecha_incorporacion: row.get(8)?,
        })
    })?
    .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(items)
}

#[tauri::command]
pub fn adjuntar_doc(
    app: AppHandle,
    state: State<DbState>,
    entidad_tipo: String,
    entidad_id: i64,
    ruta_origen: String,
    tipo: String,
    nombre: String,
    fecha_documento: Option<String>,
    notas: Option<String>,
) -> Result<DocItem, AppError> {
    let origen = std::path::Path::new(&ruta_origen);
    let orig_name = origen
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("documento");

    let nombre_archivo = nombre_unico(orig_name);
    let ruta_rel = format!("documentos/{nombre_archivo}");

    let dir = app.path().app_data_dir().unwrap().join("documentos");
    std::fs::create_dir_all(&dir)?;
    std::fs::copy(origen, dir.join(&nombre_archivo))?;

    let db = state.0.lock().unwrap();
    let codigo = crate::db::siguiente_codigo(&db, "DOC", "documento")?;

    db.execute(
        "INSERT INTO documento (codigo, tipo, nombre, fecha_documento, ruta, notas)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![codigo, tipo, nombre, fecha_documento, ruta_rel, notas],
    )?;
    let doc_id = db.last_insert_rowid();

    db.execute(
        "INSERT INTO documento_vinculo (documento_id, entidad_tipo, entidad_id)
         VALUES (?1, ?2, ?3)",
        params![doc_id, entidad_tipo, entidad_id],
    )?;
    let vinculo_id = db.last_insert_rowid();

    let fecha_incorporacion: String = db.query_row(
        "SELECT fecha_incorporacion FROM documento WHERE id = ?1",
        [doc_id],
        |r| r.get(0),
    )?;

    Ok(DocItem {
        documento_id: doc_id,
        vinculo_id,
        codigo,
        tipo,
        nombre,
        fecha_documento,
        ruta: Some(ruta_rel),
        notas,
        fecha_incorporacion,
    })
}

#[tauri::command]
pub fn eliminar_doc(
    app: AppHandle,
    state: State<DbState>,
    documento_id: i64,
) -> Result<(), AppError> {
    let db = state.0.lock().unwrap();
    let ruta: Option<String> =
        db.query_row("SELECT ruta FROM documento WHERE id = ?1", [documento_id], |r| r.get(0))?;
    db.execute("DELETE FROM documento_vinculo WHERE documento_id = ?1", [documento_id])?;
    db.execute("DELETE FROM documento WHERE id = ?1", [documento_id])?;
    drop(db);
    if let Some(r) = ruta {
        let path = ruta_absoluta(&app, &r);
        if path.exists() {
            let _ = std::fs::remove_file(path);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn abrir_doc(
    app: AppHandle,
    state: State<DbState>,
    documento_id: i64,
) -> Result<(), AppError> {
    let ruta: Option<String> = {
        let db = state.0.lock().unwrap();
        db.query_row("SELECT ruta FROM documento WHERE id = ?1", [documento_id], |r| r.get(0))?
    };
    if let Some(r) = ruta {
        let path = ruta_absoluta(&app, &r);
        if !path.exists() {
            return Err("El archivo no se encuentra en disco".into());
        }
        tauri_plugin_opener::open_path(path.to_str().unwrap(), None::<&str>)
            .map_err(|e| AppError { codigo: "OPENER_ERROR".into(), mensaje: e.to_string() })?;
    }
    Ok(())
}
