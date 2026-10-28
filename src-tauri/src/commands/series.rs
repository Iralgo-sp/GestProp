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
    if data.numero_inicial < 1 {
        return Err(AppError { codigo: "NUMERO_INVALIDO".into(), mensaje: "La numeración de inicio debe ser 1 o mayor.".into() });
    }
    let conn = state.0.lock().unwrap();

    // La serie del año en curso (si ya se creó) es la única que podría verse
    // afectada por este cambio — las de años anteriores quedan congeladas, y
    // las de años futuros todavía no existen (se crearán respetando esta
    // config, cuando se emita la primera factura de ese tipo ese año).
    let ejercicio: i64 = conn.query_row("SELECT CAST(strftime('%Y','now') AS INTEGER)", [], |row| row.get(0))?;
    let codigo_serie = format!("{}-{}-{}", data.documento.to_uppercase(), data.tipo, ejercicio);

    let existente: Option<i64> = conn.query_row(
        "SELECT id FROM serie_factura WHERE titular_id = ?1 AND codigo = ?2 AND ejercicio = ?3",
        params![data.titular_id, codigo_serie, ejercicio],
        |row| row.get(0),
    ).ok();

    if let Some(serie_id) = existente {
        let num_facturas: i64 = conn.query_row(
            "SELECT COUNT(*) FROM factura WHERE serie_id = ?1", params![serie_id], |row| row.get(0),
        )?;
        if num_facturas > 0 {
            return Err(AppError {
                codigo:  "SERIE_EN_USO".into(),
                mensaje: "Ya se han emitido facturas con esta serie este año. No se puede cambiar su prefijo ni la numeración de inicio (crea una rectificativa o espera al año siguiente).".into(),
            });
        }
        // La fila del año ya existe pero todavía no se ha emitido ninguna
        // factura con ella (p. ej. se emitió y se borró una de prueba antes de
        // configurar esto) — aplicar el cambio también aquí, para que surta
        // efecto ya en la próxima emisión, no solo a partir del año siguiente.
        let prefijo_nueva = format!("{}{}-", data.prefijo, ejercicio);
        conn.execute(
            "UPDATE serie_factura SET prefijo = ?2, ultimo_numero = ?3 WHERE id = ?1",
            params![serie_id, prefijo_nueva, data.numero_inicial - 1],
        )?;
    }

    conn.execute(
        "INSERT INTO serie_factura_config (titular_id, documento, tipo, prefijo, numero_inicial)
         VALUES (?1,?2,?3,?4,?5)
         ON CONFLICT (titular_id, documento, tipo) DO UPDATE SET prefijo = excluded.prefijo, numero_inicial = excluded.numero_inicial",
        params![data.titular_id, data.documento, data.tipo, data.prefijo, data.numero_inicial],
    )?;
    Ok(())
}
