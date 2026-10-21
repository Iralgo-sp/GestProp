use crate::{db::DbState, error::AppError};
use rusqlite::params;
use serde::Serialize;
use std::path::{Path, PathBuf};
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

/// Resuelve una ruta guardada en la BD a ruta absoluta.
/// Las rutas absolutas se devuelven tal cual; las relativas se resuelven
/// respecto a app_data_dir (documentos legacy).
pub fn ruta_absoluta(app: &AppHandle, ruta: &str) -> PathBuf {
    let p = Path::new(ruta);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        app.path().app_data_dir().unwrap().join(ruta)
    }
}

/// Directorio padre del archivo de base de datos activo.
fn db_dir(conn: &rusqlite::Connection) -> Option<PathBuf> {
    conn.query_row("PRAGMA database_list", [], |r| r.get::<_, String>(2))
        .ok()
        .and_then(|p| {
            let path = Path::new(&p);
            if path.as_os_str().is_empty() { None } else { path.parent().map(|p| p.to_path_buf()) }
        })
}

/// Elimina de un string los caracteres inválidos en nombres de carpeta de Windows/Mac/Linux.
fn safe_name(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if (c as u32) < 32 => '_',
            c => c,
        })
        .collect::<String>()
        .trim()
        .trim_end_matches('.')
        .to_string()
}

/// Devuelve un PathBuf para el archivo de destino dentro de `dir`, usando el
/// nombre original y añadiendo un sufijo numérico si ya existe.
fn nombre_en_carpeta(dir: &Path, orig_name: &str) -> PathBuf {
    let stem = Path::new(orig_name).file_stem().and_then(|s| s.to_str()).unwrap_or("doc");
    let ext  = Path::new(orig_name).extension().and_then(|s| s.to_str()).unwrap_or("");
    let candidate = dir.join(orig_name);
    if !candidate.exists() { return candidate; }
    for i in 1..=999 {
        let name = if ext.is_empty() { format!("{stem}_{i}") } else { format!("{stem}_{i}.{ext}") };
        let p = dir.join(&name);
        if !p.exists() { return p; }
    }
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    dir.join(if ext.is_empty() { format!("{stem}_{ts}") } else { format!("{stem}_{ts}.{ext}") })
}

/// Calcula la carpeta de destino para un documento según la entidad:
///
/// ```
/// <db_dir>/
///   <Titular nombre>/
///     <Inmueble código>/
///       <Contrato código>/    ← contratos e inmuebles
///   Arrendatarios/
///     <Arrendatario nombre>/  ← arrendatarios sin contrato activo
///   Proveedores/
///     <Proveedor nombre>/
/// ```
///
/// Si el arrendatario tiene un contrato activo, sus documentos van dentro de
/// la carpeta de ese contrato (junto a los del contrato).
fn carpeta_entidad(
    conn: &rusqlite::Connection,
    base: &Path,
    entidad_tipo: &str,
    entidad_id: i64,
) -> Result<PathBuf, AppError> {
    match entidad_tipo {
        "titular" => {
            let nombre: String = conn.query_row(
                "SELECT nombre FROM titular WHERE id = ?1",
                [entidad_id], |r| r.get(0),
            )?;
            Ok(base.join(safe_name(&nombre)))
        }

        "inmueble" => {
            let (titular_nombre, inm_codigo): (String, String) = conn.query_row(
                "SELECT t.nombre, i.codigo
                 FROM inmueble i
                 JOIN titularidad ti ON ti.inmueble_id = i.id AND ti.fecha_fin IS NULL
                 JOIN titular t ON t.id = ti.titular_id
                 WHERE i.id = ?1",
                [entidad_id], |r| Ok((r.get(0)?, r.get(1)?)),
            ).map_err(|_| AppError {
                codigo: "SIN_TITULAR".into(),
                mensaje: "El inmueble no tiene titular vigente.".into(),
            })?;
            Ok(base.join(safe_name(&titular_nombre)).join(safe_name(&inm_codigo)))
        }

        "contrato" => {
            let (titular_nombre, inm_codigo, ctr_codigo): (String, String, String) = conn.query_row(
                "SELECT t.nombre, i.codigo, c.codigo
                 FROM contrato c
                 JOIN contrato_inmueble ci ON ci.contrato_id = c.id AND ci.es_principal = 1
                 JOIN inmueble i ON i.id = ci.inmueble_id
                 JOIN titularidad ti ON ti.inmueble_id = i.id AND ti.fecha_fin IS NULL
                 JOIN titular t ON t.id = ti.titular_id
                 WHERE c.id = ?1",
                [entidad_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            ).map_err(|_| AppError {
                codigo: "SIN_INMUEBLE".into(),
                mensaje: "El contrato no tiene inmueble principal asignado.".into(),
            })?;
            Ok(base
                .join(safe_name(&titular_nombre))
                .join(safe_name(&inm_codigo))
                .join(safe_name(&ctr_codigo)))
        }

        "arrendatario" => {
            // Buscar el contrato activo más reciente del arrendatario para
            // colocar su documentación junto a la del contrato.
            let contrato_id: Option<i64> = conn.query_row(
                "SELECT c.id FROM contrato c
                 WHERE c.arrendatario_id = ?1
                   AND (c.fecha_fin IS NULL OR c.fecha_fin >= date('now'))
                 ORDER BY c.fecha_inicio DESC LIMIT 1",
                [entidad_id], |r| r.get(0),
            ).ok();

            if let Some(cid) = contrato_id {
                carpeta_entidad(conn, base, "contrato", cid)
            } else {
                // Sin contrato activo → carpeta propia
                let nombre: String = conn.query_row(
                    "SELECT nombre FROM arrendatario WHERE id = ?1",
                    [entidad_id], |r| r.get(0),
                )?;
                Ok(base.join("Arrendatarios").join(safe_name(&nombre)))
            }
        }

        "gasto" => {
            let proveedor: Option<String> = conn.query_row(
                "SELECT p.nombre FROM gasto g JOIN proveedor p ON p.id = g.proveedor_id WHERE g.id = ?1",
                [entidad_id], |r| r.get(0),
            ).ok();
            if let Some(nombre) = proveedor {
                Ok(base.join("Proveedores").join(safe_name(&nombre)).join("Facturas recibidas"))
            } else {
                Ok(base.join("Gastos"))
            }
        }

        "proveedor" => {
            let nombre: String = conn.query_row(
                "SELECT nombre FROM proveedor WHERE id = ?1",
                [entidad_id], |r| r.get(0),
            )?;
            Ok(base.join("Proveedores").join(safe_name(&nombre)))
        }

        "incidencia" => {
            let inm_id: i64 = conn.query_row(
                "SELECT inmueble_id FROM incidencia WHERE id = ?1",
                [entidad_id], |r| r.get(0),
            )?;
            let inm_base = carpeta_entidad(conn, base, "inmueble", inm_id)?;
            Ok(inm_base.join("Incidencias"))
        }

        _ => Ok(base.join("Documentos")),
    }
}

// ── Comandos ─────────────────────────────────────────────────────────────────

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
    let origen = Path::new(&ruta_origen);
    let orig_name = origen
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("documento");

    let db = state.0.lock().unwrap();

    // Determinar directorio de destino
    let dir = if let Some(base) = db_dir(&db) {
        carpeta_entidad(&db, &base, &entidad_tipo, entidad_id)?
    } else {
        // Fallback legacy: app_data_dir/documentos/
        app.path().app_data_dir().unwrap().join("documentos")
    };

    std::fs::create_dir_all(&dir).map_err(|e| AppError {
        codigo: "IO_ERROR".into(),
        mensaje: format!("No se pudo crear la carpeta de destino: {e}"),
    })?;

    let destino = nombre_en_carpeta(&dir, orig_name);
    std::fs::copy(origen, &destino).map_err(|e| AppError {
        codigo: "IO_ERROR".into(),
        mensaje: format!("No se pudo copiar el archivo: {e}"),
    })?;

    // Guardar ruta absoluta en la BD
    let ruta_guardada = destino.to_string_lossy().into_owned();

    let codigo = crate::db::siguiente_codigo(&db, "DOC", "documento")?;
    db.execute(
        "INSERT INTO documento (codigo, tipo, nombre, fecha_documento, ruta, notas)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![codigo, tipo, nombre, fecha_documento, ruta_guardada, notas],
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
        [doc_id], |r| r.get(0),
    )?;

    Ok(DocItem {
        documento_id: doc_id,
        vinculo_id,
        codigo,
        tipo,
        nombre,
        fecha_documento,
        ruta: Some(ruta_guardada),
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
