use crate::{db::DbState, error::AppError};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ArchivoReciente {
    pub ruta:            String,
    pub nombre:          String,
    pub ultima_apertura: String,
    pub existe:          bool,
}

// ── Helpers internos (también usados desde lib.rs setup) ──────────────────────

fn ruta_lista(data_dir: &Path) -> PathBuf {
    data_dir.join("recientes.json")
}

pub fn leer_recientes_desde(data_dir: &Path) -> Vec<ArchivoReciente> {
    let Ok(bytes) = std::fs::read(ruta_lista(data_dir)) else { return vec![] };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn guardar_recientes_en(data_dir: &Path, lista: &[ArchivoReciente]) {
    if let Ok(json) = serde_json::to_string_pretty(lista) {
        let _ = std::fs::write(ruta_lista(data_dir), json);
    }
}

pub fn registrar_apertura_en(data_dir: &Path, ruta: &str) {
    let nombre = Path::new(ruta)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(ruta)
        .to_owned();
    let fecha = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let mut lista = leer_recientes_desde(data_dir);
    lista.retain(|r| r.ruta != ruta);
    lista.insert(0, ArchivoReciente {
        ruta:            ruta.to_owned(),
        nombre,
        ultima_apertura: fecha,
        existe:          true,
    });
    lista.truncate(10);
    guardar_recientes_en(data_dir, &lista);
}

// ── Comandos ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn listar_archivos_recientes(app: AppHandle) -> Vec<ArchivoReciente> {
    let data_dir = app.path().app_data_dir().unwrap();
    let mut lista = leer_recientes_desde(&data_dir);
    for item in &mut lista {
        item.existe = Path::new(&item.ruta).exists();
    }
    lista
}

#[tauri::command]
pub fn abrir_archivo(
    app:   AppHandle,
    state: State<DbState>,
    ruta:  String,
) -> Result<ArchivoReciente, AppError> {
    let path = Path::new(&ruta);
    let new_conn = crate::db::abrir(path)?;
    {
        let mut db = state.0.lock().unwrap();
        *db = new_conn;
    }
    let data_dir = app.path().app_data_dir().unwrap();
    registrar_apertura_en(&data_dir, &ruta);
    let nombre = path.file_name().and_then(|n| n.to_str()).unwrap_or(&ruta).to_owned();
    Ok(ArchivoReciente {
        ruta:            ruta.clone(),
        nombre,
        ultima_apertura: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
        existe:          true,
    })
}

#[tauri::command]
pub fn quitar_archivo_reciente(app: AppHandle, ruta: String) -> Result<(), AppError> {
    let data_dir = app.path().app_data_dir().unwrap();
    let mut lista = leer_recientes_desde(&data_dir);
    lista.retain(|r| r.ruta != ruta);
    guardar_recientes_en(&data_dir, &lista);
    Ok(())
}
