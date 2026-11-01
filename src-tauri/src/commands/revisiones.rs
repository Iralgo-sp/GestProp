/// Revisiones de renta de un contrato. A diferencia de `previsiones.rs`, el
/// contrato no guarda periodicidad ni índice de revisión en su esquema, así
/// que no hay generación automática: cada revisión se propone a mano
/// (fecha prevista, índice de referencia como texto libre, importe
/// propuesto) y se confirma más tarde con el importe real. Confirmarla crea
/// una nueva fila en `contrato_condicion` (concepto='renta') que pasa a ser
/// la renta vigente desde su fecha de efecto — la condición anterior no se
/// borra, queda como historial (ver Modelo de datos · contrato_condicion).
use std::time::Duration;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

/// Último valor publicado de una serie del INE (API Tempus3).
#[derive(Debug, Serialize)]
pub struct IndiceIneValor {
    pub valor:   f64,    // variación interanual, en %
    pub periodo: String, // "YYYY-MM" del dato
}

fn obtener_serie_ine(serie: &str) -> Result<IndiceIneValor, AppError> {
    let url = format!("https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/{serie}?nult=1");
    let error_conexion = || AppError {
        codigo:  "INE_ERROR".into(),
        mensaje: "No se pudo contactar con el INE. Introduce el porcentaje a mano.".into(),
    };
    let resp = ureq::get(&url)
        .timeout(Duration::from_secs(8))
        .call()
        .map_err(|_| error_conexion())?;
    let json: serde_json::Value = resp.into_json().map_err(|_| error_conexion())?;
    let dato = json.get("Data").and_then(|d| d.as_array()).and_then(|a| a.last());
    let (valor, anyo, periodo) = match dato {
        Some(d) => (
            d.get("Valor").and_then(|v| v.as_f64()),
            d.get("Anyo").and_then(|v| v.as_i64()),
            d.get("FK_Periodo").and_then(|v| v.as_i64()),
        ),
        None => (None, None, None),
    };
    match (valor, anyo, periodo) {
        (Some(valor), Some(anyo), Some(periodo)) => Ok(IndiceIneValor {
            valor,
            periodo: format!("{anyo:04}-{periodo:02}"),
        }),
        _ => Err(AppError {
            codigo:  "INE_ERROR".into(),
            mensaje: "El INE no devolvió un dato reconocible. Introduce el porcentaje a mano.".into(),
        }),
    }
}

/// IPC general, variación interanual (serie IPC251856). Método de revisión
/// para contratos firmados antes de la Ley 12/2023.
#[tauri::command]
pub fn obtener_ipc_ine() -> Result<IndiceIneValor, AppError> {
    obtener_serie_ine("IPC251856")
}

/// IRAV — Índice de Referencia para la Actualización de Alquiler de
/// Vivienda (serie IRAV1), publicado por el INE desde enero de 2025. Método
/// de revisión para contratos firmados desde la Ley 12/2023 (26/05/2023).
#[tauri::command]
pub fn obtener_irav_ine() -> Result<IndiceIneValor, AppError> {
    obtener_serie_ine("IRAV1")
}

#[derive(Debug, Serialize)]
pub struct RevisionRentaItem {
    pub id:                 i64,
    pub contrato_id:        i64,
    pub fecha_prevista:     String,
    pub fecha_efecto:       Option<String>, // fecha real de la condición creada al confirmar (puede diferir de fecha_prevista)
    pub indice_referencia:  Option<String>,
    pub importe_propuesto:  Option<i64>,  // céntimos
    pub importe_confirmado: Option<i64>,  // céntimos
    pub estado:             String,       // pendiente | confirmada | descartada
    pub motivo:             Option<String>,
    pub importe_anterior:   Option<i64>,  // renta vigente justo antes de esta revisión (informativo)
}

#[derive(Debug, Deserialize)]
pub struct RevisionRentaInput {
    pub contrato_id:       i64,
    pub fecha_prevista:    String,
    pub indice_referencia: Option<String>,
    pub importe_propuesto: Option<i64>, // céntimos
    pub motivo:            Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ConfirmarRevisionInput {
    pub id:                 i64,
    pub importe_confirmado: i64,    // céntimos
    pub fecha_efecto:       String,
}

/// Renta vigente justo ANTES de `antes_de` (estrictamente, para no toparse
/// con la propia condición que una revisión ya confirmada pudo crear en esa
/// misma fecha).
fn renta_anterior_a(conn: &Connection, contrato_id: i64, antes_de: &str) -> Option<i64> {
    conn.query_row(
        "SELECT importe FROM contrato_condicion
         WHERE contrato_id = ?1 AND concepto = 'renta' AND fecha_efecto < ?2
         ORDER BY fecha_efecto DESC LIMIT 1",
        params![contrato_id, antes_de],
        |r| r.get(0),
    ).ok()
}

#[tauri::command]
pub fn listar_revisiones_contrato(contrato_id: i64, state: State<DbState>) -> Result<Vec<RevisionRentaItem>, AppError> {
    let conn = state.0.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT r.id, r.contrato_id, r.fecha_prevista, r.indice_referencia,
                r.importe_propuesto, r.importe_confirmado, r.estado, r.motivo,
                cc.fecha_efecto
         FROM revision_renta r
         LEFT JOIN contrato_condicion cc ON cc.id = r.condicion_id
         WHERE r.contrato_id = ?1 ORDER BY r.fecha_prevista DESC, r.id DESC",
    )?;
    #[allow(clippy::type_complexity)]
    let filas: Vec<(i64, i64, String, Option<String>, Option<i64>, Option<i64>, String, Option<String>, Option<String>)> = stmt
        .query_map(params![contrato_id], |r| Ok((
            r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?,
        )))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut out = Vec::with_capacity(filas.len());
    for (id, cid, fecha_prevista, indice_referencia, importe_propuesto, importe_confirmado, estado, motivo, fecha_efecto) in filas {
        let importe_anterior = renta_anterior_a(&conn, cid, &fecha_prevista);
        out.push(RevisionRentaItem {
            id, contrato_id: cid, fecha_prevista, fecha_efecto, indice_referencia,
            importe_propuesto, importe_confirmado, estado, motivo, importe_anterior,
        });
    }
    Ok(out)
}

#[tauri::command]
pub fn crear_revision(data: RevisionRentaInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    conn.execute(
        "INSERT INTO revision_renta (contrato_id, fecha_prevista, indice_referencia, importe_propuesto, estado, motivo)
         VALUES (?1, ?2, ?3, ?4, 'pendiente', ?5)",
        params![data.contrato_id, data.fecha_prevista, data.indice_referencia, data.importe_propuesto, data.motivo],
    )?;
    Ok(())
}

#[tauri::command]
pub fn confirmar_revision(data: ConfirmarRevisionInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();

    let (contrato_id, estado): (i64, String) = conn.query_row(
        "SELECT contrato_id, estado FROM revision_renta WHERE id = ?1",
        params![data.id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if estado != "pendiente" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Esta revisión ya no está pendiente (ya fue confirmada o descartada).".into(),
        });
    }

    // Mantiene la misma periodicidad que la renta vigente, en vez de forzar 'mensual'.
    let periodicidad: String = conn.query_row(
        "SELECT periodicidad FROM contrato_condicion
         WHERE contrato_id = ?1 AND concepto = 'renta' ORDER BY fecha_efecto DESC LIMIT 1",
        params![contrato_id],
        |r| r.get(0),
    ).unwrap_or_else(|_| "mensual".to_string());

    conn.execute(
        "INSERT INTO contrato_condicion (contrato_id, concepto, importe, periodicidad, fecha_efecto, motivo)
         VALUES (?1, 'renta', ?2, ?3, ?4, 'Revisión de renta confirmada')",
        params![contrato_id, data.importe_confirmado, periodicidad, data.fecha_efecto],
    )?;
    let condicion_id = conn.last_insert_rowid();

    conn.execute(
        "UPDATE revision_renta SET estado = 'confirmada', importe_confirmado = ?2, condicion_id = ?3
         WHERE id = ?1",
        params![data.id, data.importe_confirmado, condicion_id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn descartar_revision(id: i64, motivo: Option<String>, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let estado: String = conn.query_row(
        "SELECT estado FROM revision_renta WHERE id = ?1", params![id], |r| r.get(0),
    )?;
    if estado != "pendiente" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Esta revisión ya no está pendiente.".into(),
        });
    }
    conn.execute(
        "UPDATE revision_renta SET estado = 'descartada', motivo = COALESCE(?2, motivo) WHERE id = ?1",
        params![id, motivo],
    )?;
    Ok(())
}

#[tauri::command]
pub fn eliminar_revision(id: i64, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();

    let (estado, condicion_id): (String, Option<i64>) = conn.query_row(
        "SELECT estado, condicion_id FROM revision_renta WHERE id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    if estado == "confirmada" {
        if let Some(cond_id) = condicion_id {
            let usada: i64 = conn.query_row(
                "SELECT COUNT(*) FROM factura_linea WHERE condicion_id = ?1",
                params![cond_id],
                |r| r.get(0),
            ).unwrap_or(0);
            if usada > 0 {
                return Err(AppError {
                    codigo:  "REVISION_EN_USO".into(),
                    mensaje: "No se puede eliminar esta revisión: su condición de renta ya está referenciada en una o más líneas de factura.".into(),
                });
            }
            conn.execute("DELETE FROM revision_renta WHERE id = ?1", params![id])?;
            conn.execute("DELETE FROM contrato_condicion WHERE id = ?1", params![cond_id])?;
            return Ok(());
        }
    }

    conn.execute("DELETE FROM revision_renta WHERE id = ?1", params![id])?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct ActualizarRevisionInput {
    pub fecha_prevista:    String,
    pub indice_referencia: Option<String>,
    pub importe_propuesto: Option<i64>,
    pub motivo:            Option<String>,
}

#[tauri::command]
pub fn actualizar_revision(id: i64, data: ActualizarRevisionInput, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let estado: String = conn.query_row(
        "SELECT estado FROM revision_renta WHERE id = ?1", params![id], |r| r.get(0),
    )?;
    if estado != "pendiente" {
        return Err(AppError {
            codigo:  "ESTADO_INVALIDO".into(),
            mensaje: "Solo se pueden editar revisiones en estado pendiente.".into(),
        });
    }
    conn.execute(
        "UPDATE revision_renta
         SET fecha_prevista = ?2, indice_referencia = ?3, importe_propuesto = ?4, motivo = ?5
         WHERE id = ?1",
        params![id, data.fecha_prevista, data.indice_referencia, data.importe_propuesto, data.motivo],
    )?;
    Ok(())
}
