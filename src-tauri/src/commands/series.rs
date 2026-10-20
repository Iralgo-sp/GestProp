/// Configuración de las series de facturación: cuatro por titular y año
/// (factura/recibo × ordinaria/rectificativa), con prefijo y numeración de
/// inicio editables desde Configuración. "Factura" = inmuebles sujetos a
/// IVA (locales, negocios); "Recibo" = vivienda (exenta).
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

const DOCUMENTOS: [&str; 2] = ["factura", "recibo"];
const TIPOS: [&str; 2] = ["ordinaria", "rectificativa"];

/// Prefijo sugerido cuando el titular todavía no ha configurado nada.
pub fn prefijo_defecto(documento: &str, tipo: &str) -> &'static str {
    match (documento, tipo) {
        ("recibo", "ordinaria")      => "",
        ("recibo", "rectificativa")  => "R",
        ("factura", "ordinaria")     => "F",
        ("factura", "rectificativa") => "RF",
        _ => "",
    }
}

#[derive(Debug, Serialize)]
pub struct SerieConfigItem {
    pub documento:     String,
    pub tipo:           String,
    pub prefijo:         String,
    pub numero_inicial:  i64,
}

#[tauri::command]
pub fn listar_series_config(titular_id: i64, state: State<DbState>) -> Result<Vec<SerieConfigItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut out = Vec::new();
    for documento in DOCUMENTOS {
        for tipo in TIPOS {
            let existente: Option<(String, i64)> = conn.query_row(
                "SELECT prefijo, numero_inicial FROM serie_factura_config WHERE titular_id = ?1 AND documento = ?2 AND tipo = ?3",
                params![titular_id, documento, tipo],
                |r| Ok((r.get(0)?, r.get(1)?)),
            ).ok();
            let (prefijo, numero_inicial) = existente
                .unwrap_or_else(|| (prefijo_defecto(documento, tipo).to_string(), 1));
            out.push(SerieConfigItem { documento: documento.into(), tipo: tipo.into(), prefijo, numero_inicial });
        }
    }
    Ok(out)
}

#[derive(Debug, Deserialize)]
pub struct SerieConfigInput {
    pub titular_id:     i64,
    pub documento:      String,
    pub tipo:           String,
    pub prefijo:        String,
    pub numero_inicial: i64,
}

#[tauri::command]
pub fn guardar_serie_config(data: SerieConfigInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "INSERT INTO serie_factura_config (titular_id, documento, tipo, prefijo, numero_inicial)
         VALUES (?1,?2,?3,?4,?5)
         ON CONFLICT (titular_id, documento, tipo) DO UPDATE SET prefijo = excluded.prefijo, numero_inicial = excluded.numero_inicial",
        params![data.titular_id, data.documento, data.tipo, data.prefijo, data.numero_inicial],
    )?;
    Ok(())
}
