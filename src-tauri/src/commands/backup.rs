use crate::{db::DbState, error::AppError};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use tauri::{AppHandle, Manager, State};

// ── Tipos públicos ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct TitularBackupInfo {
    pub id:     i64,
    pub codigo: String,
    pub nombre: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BackupManifest {
    pub version:             u32,
    pub app:                 String,
    pub fecha_exportacion:   String,
    pub titulares_incluidos: Vec<TitularInfo>,
    pub archivos_count:      u32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TitularInfo {
    pub id:     i64,
    pub codigo: String,
    pub nombre: String,
}

#[derive(Debug, Serialize)]
pub struct ExportResult {
    pub titulares_exportados: u32,
    pub archivos_exportados:  u32,
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub titulares_importados: u32,
    pub advertencias:         Vec<String>,
}

// ── Helpers ───────────────────────────────────────────────────────────────────

fn ids_str(ids: &[i64]) -> String {
    if ids.is_empty() {
        "-1".to_string()
    } else {
        ids.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",")
    }
}

fn serialize_rows(conn: &Connection, sql: &str) -> rusqlite::Result<Vec<serde_json::Value>> {
    let mut stmt = conn.prepare(sql)?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let n = col_names.len();
    let mut results = Vec::new();
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let mut map = serde_json::Map::new();
        for i in 0..n {
            let v = match row.get_ref(i)? {
                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                rusqlite::types::ValueRef::Integer(x) => serde_json::json!(x),
                rusqlite::types::ValueRef::Real(x) => serde_json::Number::from_f64(x)
                    .map(serde_json::Value::Number)
                    .unwrap_or(serde_json::Value::Null),
                rusqlite::types::ValueRef::Text(s) => serde_json::Value::String(
                    std::str::from_utf8(s).unwrap_or("").to_owned(),
                ),
                rusqlite::types::ValueRef::Blob(_) => serde_json::Value::Null,
            };
            map.insert(col_names[i].clone(), v);
        }
        results.push(serde_json::Value::Object(map));
    }
    Ok(results)
}

fn get_ids(conn: &Connection, sql: &str) -> rusqlite::Result<Vec<i64>> {
    let mut stmt = conn.prepare(sql)?;
    let ids = stmt.query_map([], |r| r.get::<_, i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(ids)
}

fn val_i64(v: &serde_json::Value, key: &str) -> Option<i64> {
    v.get(key).and_then(|x| x.as_i64())
}

fn val_str(v: &serde_json::Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.to_owned())
}

// ── Comandos públicos ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn listar_titulares_backup(state: State<DbState>) -> Result<Vec<TitularBackupInfo>, AppError> {
    let db = state.0.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT id, codigo, nombre FROM titular WHERE estado != 'archivado' ORDER BY nombre",
    )?;
    let items = stmt
        .query_map([], |r| {
            Ok(TitularBackupInfo {
                id:     r.get(0)?,
                codigo: r.get(1)?,
                nombre: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(items)
}

#[tauri::command]
pub fn exportar_backup(
    app: AppHandle,
    state: State<DbState>,
    titular_ids: Vec<i64>,
    ruta_destino: String,
) -> Result<ExportResult, AppError> {
    if titular_ids.is_empty() {
        return Err("No se han seleccionado titulares".into());
    }
    let db = state.0.lock().unwrap();
    let app_data = app.path().app_data_dir().unwrap();

    let tit_str = ids_str(&titular_ids);

    // ── Recopilar IDs relacionados ───────────────────────────────────────────
    let inmueble_ids = get_ids(&db, &format!(
        "SELECT DISTINCT inmueble_id FROM titularidad WHERE titular_id IN ({tit_str})"
    ))?;
    let inm_str = ids_str(&inmueble_ids);

    let contrato_ids = get_ids(&db, &format!(
        "SELECT DISTINCT contrato_id FROM contrato_inmueble WHERE inmueble_id IN ({inm_str})"
    ))?;
    let ctr_str = ids_str(&contrato_ids);

    let arr_ids = get_ids(&db, &format!(
        "SELECT DISTINCT arrendatario_id FROM contrato_participante WHERE contrato_id IN ({ctr_str})"
    ))?;
    let arr_str = ids_str(&arr_ids);

    let factura_ids = get_ids(&db, &format!(
        "SELECT id FROM factura WHERE titular_id IN ({tit_str})"
    ))?;
    let fac_str = ids_str(&factura_ids);

    let cobro_ids = get_ids(&db, &format!(
        "SELECT id FROM cobro WHERE titular_id IN ({tit_str})"
    ))?;
    let cob_str = ids_str(&cobro_ids);

    let gasto_ids = get_ids(&db, &format!(
        "SELECT id FROM gasto WHERE titular_id IN ({tit_str})"
    ))?;
    let gas_str = ids_str(&gasto_ids);

    let pago_ids = get_ids(&db, &format!(
        "SELECT id FROM pago WHERE titular_id IN ({tit_str})"
    ))?;
    let pag_str = ids_str(&pago_ids);

    let prevision_ids = get_ids(&db, &format!(
        "SELECT id FROM prevision_gasto WHERE inmueble_id IN ({inm_str})"
    ))?;
    let prev_str = ids_str(&prevision_ids);

    let fianza_ids = get_ids(&db, &format!(
        "SELECT id FROM fianza WHERE contrato_id IN ({ctr_str})"
    ))?;
    let fianza_str = ids_str(&fianza_ids);

    let incidencia_ids = get_ids(&db, &format!(
        "SELECT id FROM incidencia WHERE inmueble_id IN ({inm_str})"
    ))?;
    let inc_str = ids_str(&incidencia_ids);

    let prov_ids = get_ids(&db, &format!(
        "SELECT DISTINCT proveedor_id FROM gasto WHERE titular_id IN ({tit_str}) AND proveedor_id IS NOT NULL
         UNION
         SELECT DISTINCT proveedor_id FROM incidencia WHERE inmueble_id IN ({inm_str}) AND proveedor_id IS NOT NULL
         UNION
         SELECT DISTINCT proveedor_id FROM prevision_gasto WHERE inmueble_id IN ({inm_str}) AND proveedor_id IS NOT NULL"
    ))?;
    let prov_str = ids_str(&prov_ids);

    // ── Documentos vinculados ────────────────────────────────────────────────
    let mut doc_sql_parts: Vec<String> = vec![];
    let all_entities = [
        ("inmueble", &inm_str), ("contrato", &ctr_str), ("arrendatario", &arr_str),
        ("factura", &fac_str), ("cobro", &cob_str), ("gasto", &gas_str),
        ("pago", &pag_str), ("fianza", &fianza_str), ("incidencia", &inc_str),
        ("titular", &tit_str), ("proveedor", &prov_str),
    ];
    for (tipo, id_str) in &all_entities {
        doc_sql_parts.push(format!(
            "SELECT d.id FROM documento d JOIN documento_vinculo dv ON dv.documento_id = d.id \
             WHERE dv.entidad_tipo = '{tipo}' AND dv.entidad_id IN ({id_str})"
        ));
    }
    let doc_sql = doc_sql_parts.join(" UNION ");
    let doc_ids = if !doc_sql.is_empty() {
        get_ids(&db, &doc_sql)?
    } else {
        Vec::new()
    };
    let doc_str = ids_str(&doc_ids);

    // ── Recopilar archivos de documentos ─────────────────────────────────────
    let doc_rutas: Vec<(i64, Option<String>)> = {
        let sql = format!("SELECT id, ruta FROM documento WHERE id IN ({doc_str})");
        let mut stmt = db.prepare(&sql)?;
        let r = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        r
    };

    // ── Serializar todas las tablas ───────────────────────────────────────────
    let mut datos = serde_json::Map::new();

    macro_rules! tabla {
        ($nombre:expr, $sql:expr) => {
            datos.insert($nombre.to_string(), serde_json::Value::Array(
                serialize_rows(&db, $sql).map_err(|e| AppError::from(e))?
            ));
        };
    }

    tabla!("titular",               &format!("SELECT * FROM titular WHERE id IN ({tit_str})"));
    tabla!("prorrata_titular",      &format!("SELECT * FROM prorrata_titular WHERE titular_id IN ({tit_str})"));
    tabla!("cuenta_bancaria",       &format!("SELECT * FROM cuenta_bancaria WHERE titular_id IN ({tit_str})"));
    tabla!("serie_factura",         &format!("SELECT * FROM serie_factura WHERE titular_id IN ({tit_str})"));
    tabla!("inmueble",              &format!("SELECT * FROM inmueble WHERE id IN ({inm_str})"));
    tabla!("titularidad",           &format!("SELECT * FROM titularidad WHERE titular_id IN ({tit_str})"));
    tabla!("arrendatario",          &format!("SELECT * FROM arrendatario WHERE id IN ({arr_str})"));
    tabla!("proveedor",             &format!("SELECT * FROM proveedor WHERE id IN ({prov_str})"));
    tabla!("contrato",              &format!("SELECT * FROM contrato WHERE id IN ({ctr_str})"));
    tabla!("contrato_inmueble",     &format!("SELECT * FROM contrato_inmueble WHERE contrato_id IN ({ctr_str})"));
    tabla!("contrato_participante", &format!("SELECT * FROM contrato_participante WHERE contrato_id IN ({ctr_str})"));
    tabla!("contrato_condicion",    &format!("SELECT * FROM contrato_condicion WHERE contrato_id IN ({ctr_str})"));
    tabla!("revision_renta",        &format!("SELECT * FROM revision_renta WHERE contrato_id IN ({ctr_str})"));
    tabla!("fianza",                &format!("SELECT * FROM fianza WHERE id IN ({fianza_str})"));
    tabla!("fianza_movimiento",     &format!("SELECT * FROM fianza_movimiento WHERE fianza_id IN ({fianza_str})"));
    tabla!("incidencia",            &format!("SELECT * FROM incidencia WHERE id IN ({inc_str})"));
    tabla!("factura",               &format!("SELECT * FROM factura WHERE id IN ({fac_str})"));
    tabla!("factura_linea",         &format!("SELECT * FROM factura_linea WHERE factura_id IN ({fac_str})"));
    tabla!("factura_destinatario",  &format!("SELECT * FROM factura_destinatario WHERE factura_id IN ({fac_str})"));
    tabla!("cobro",                 &format!("SELECT * FROM cobro WHERE id IN ({cob_str})"));
    tabla!("cobro_asignacion",      &format!("SELECT * FROM cobro_asignacion WHERE cobro_id IN ({cob_str})"));
    tabla!("gasto",                 &format!("SELECT * FROM gasto WHERE id IN ({gas_str})"));
    tabla!("gasto_imputacion",      &format!("SELECT * FROM gasto_imputacion WHERE gasto_id IN ({gas_str})"));
    tabla!("gasto_repercusion",     &format!("SELECT * FROM gasto_repercusion WHERE gasto_id IN ({gas_str})"));
    tabla!("pago",                  &format!("SELECT * FROM pago WHERE id IN ({pag_str})"));
    tabla!("pago_asignacion",       &format!("SELECT * FROM pago_asignacion WHERE pago_id IN ({pag_str})"));
    tabla!("prevision_gasto",       &format!("SELECT * FROM prevision_gasto WHERE id IN ({prev_str})"));
    tabla!("prevision_ocurrencia",  &format!("SELECT * FROM prevision_ocurrencia WHERE prevision_id IN ({prev_str})"));
    tabla!("documento",             &format!("SELECT * FROM documento WHERE id IN ({doc_str})"));
    tabla!("documento_vinculo",     &format!("SELECT * FROM documento_vinculo WHERE documento_id IN ({doc_str})"));
    tabla!("incidencia_vinculo",    &format!("SELECT * FROM incidencia_vinculo WHERE incidencia_id IN ({inc_str})"));

    // ── Manifest ──────────────────────────────────────────────────────────────
    let titulares_info = serialize_rows(&db, &format!(
        "SELECT id, codigo, nombre FROM titular WHERE id IN ({tit_str})"
    ))?;

    let fecha = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    // Mapear ruta_rel → zip_path
    let archivos_meta: Vec<serde_json::Value> = doc_rutas.iter()
        .filter_map(|(id, ruta)| {
            ruta.as_ref().map(|r| serde_json::json!({
                "doc_id": id,
                "ruta_relativa": r,
                "en_zip": format!("archivos/{}", std::path::Path::new(r).file_name()
                    .and_then(|n| n.to_str()).unwrap_or(""))
            }))
        })
        .collect();

    let backup_json = serde_json::json!({
        "version": 1,
        "app": "gestprop",
        "fecha_exportacion": fecha,
        "titulares_incluidos": titulares_info,
        "datos": serde_json::Value::Object(datos),
        "archivos": archivos_meta,
    });

    // ── Escribir ZIP ──────────────────────────────────────────────────────────
    drop(db); // liberar lock antes de I/O
    let file = std::fs::File::create(&ruta_destino)?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    zip.start_file("backup.json", opts)
        .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;
    zip.write_all(serde_json::to_string(&backup_json).unwrap().as_bytes())?;

    let mut archivos_exportados = 0u32;
    for (_, ruta) in &doc_rutas {
        if let Some(r) = ruta {
            let abs = if std::path::Path::new(r).is_absolute() {
                std::path::PathBuf::from(r)
            } else {
                app_data.join(r)
            };
            if abs.exists() {
                let zip_name = format!(
                    "archivos/{}",
                    abs.file_name().and_then(|n| n.to_str()).unwrap_or("archivo")
                );
                zip.start_file(&zip_name, opts)
                    .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;
                let mut f = std::fs::File::open(&abs)?;
                let mut buf = Vec::new();
                f.read_to_end(&mut buf)?;
                zip.write_all(&buf)?;
                archivos_exportados += 1;
            }
        }
    }

    zip.finish()
        .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;
    Ok(ExportResult {
        titulares_exportados: titular_ids.len() as u32,
        archivos_exportados,
    })
}

#[tauri::command]
pub fn leer_manifest_backup(ruta_zip: String) -> Result<BackupManifest, AppError> {
    let file = std::fs::File::open(&ruta_zip)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;
    let mut entry = archive.by_name("backup.json")
        .map_err(|_| AppError { codigo: "FORMAT_ERROR".into(), mensaje: "El archivo no es un backup de GestProp".to_owned() })?;
    let mut json_str = String::new();
    entry.read_to_string(&mut json_str)?;
    drop(entry);
    let v: serde_json::Value = serde_json::from_str(&json_str)
        .map_err(|e| AppError { codigo: "FORMAT_ERROR".into(), mensaje: e.to_string() })?;

    // Validar mínimos
    if v.get("app").and_then(|x| x.as_str()) != Some("gestprop") {
        return Err(AppError { codigo: "FORMAT_ERROR".into(), mensaje: "El archivo no es un backup de GestProp".to_owned() });
    }

    let titulares_incluidos: Vec<TitularInfo> = v["titulares_incluidos"]
        .as_array()
        .unwrap_or(&vec![])
        .iter()
        .filter_map(|t| {
            Some(TitularInfo {
                id:     t.get("id")?.as_i64()?,
                codigo: t.get("codigo")?.as_str()?.to_owned(),
                nombre: t.get("nombre")?.as_str()?.to_owned(),
            })
        })
        .collect();

    let archivos_count = v["archivos"]
        .as_array()
        .map(|a| a.len() as u32)
        .unwrap_or(0);

    Ok(BackupManifest {
        version:             v["version"].as_u64().unwrap_or(1) as u32,
        app:                 "gestprop".to_owned(),
        fecha_exportacion:   v["fecha_exportacion"].as_str().unwrap_or("").to_owned(),
        titulares_incluidos,
        archivos_count,
    })
}

// ── Importar ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn importar_backup(
    app: AppHandle,
    state: State<DbState>,
    ruta_zip: String,
    titular_ids_backup: Vec<i64>,
) -> Result<ImportResult, AppError> {
    if titular_ids_backup.is_empty() {
        return Err("No se han seleccionado titulares".into());
    }

    // ── Leer JSON del ZIP ─────────────────────────────────────────────────────
    let file = std::fs::File::open(&ruta_zip)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;

    let json_str = {
        let mut entry = archive.by_name("backup.json")
            .map_err(|_| AppError { codigo: "FORMAT_ERROR".into(), mensaje: "Backup inválido".to_owned() })?;
        let mut s = String::new();
        entry.read_to_string(&mut s)?;
        s
    };
    let bk: serde_json::Value = serde_json::from_str(&json_str)
        .map_err(|e| AppError { codigo: "FORMAT_ERROR".into(), mensaje: e.to_string() })?;
    let datos = bk.get("datos").and_then(|d| d.as_object())
        .ok_or_else(|| AppError { codigo: "FORMAT_ERROR".into(), mensaje: "Backup sin datos".to_owned() })?;

    let app_data = app.path().app_data_dir().unwrap();
    let docs_dir = app_data.join("documentos");
    std::fs::create_dir_all(&docs_dir)?;

    let db = state.0.lock().unwrap();
    db.execute_batch("PRAGMA foreign_keys=OFF;")?;

    let mut advertencias = Vec::new();
    let mut titulares_importados = 0u32;

    let arr_of = |key: &str| -> &[serde_json::Value] {
        datos.get(key).and_then(|v| v.as_array()).map(|a| a.as_slice()).unwrap_or(&[])
    };

    for titular_old_id in &titular_ids_backup {
        // Localizar datos de este titular en el backup
        let titular_row = match arr_of("titular").iter().find(|r| val_i64(r, "id") == Some(*titular_old_id)) {
            Some(r) => r.clone(),
            None => { advertencias.push(format!("Titular {titular_old_id} no encontrado en el backup")); continue; }
        };

        let old_tit_id = *titular_old_id;
        let tit_codigo = val_str(&titular_row, "codigo").unwrap_or_default();

        // ── Borrar datos existentes de este titular (por código) ──────────────
        if let Ok(existing_id) = db.query_row::<i64, _, _>(
            "SELECT id FROM titular WHERE codigo = ?1",
            [&tit_codigo],
            |r| r.get(0),
        ) {
            borrar_datos_titular(&db, existing_id)?;
        }

        // ── MAPS de IDs old → new ─────────────────────────────────────────────
        let mut tit_map:      HashMap<i64, i64> = HashMap::new();
        let mut inm_map:      HashMap<i64, i64> = HashMap::new();
        let mut arr_map:      HashMap<i64, i64> = HashMap::new();
        let mut prov_map:     HashMap<i64, i64> = HashMap::new();
        let mut serie_map:    HashMap<i64, i64> = HashMap::new();
        let mut ctr_map:      HashMap<i64, i64> = HashMap::new();
        let mut cond_map:     HashMap<i64, i64> = HashMap::new();
        let mut fianza_map:   HashMap<i64, i64> = HashMap::new();
        let mut inc_map:      HashMap<i64, i64> = HashMap::new();
        let mut fac_map:      HashMap<i64, i64> = HashMap::new();
        let mut fac_lin_map:  HashMap<i64, i64> = HashMap::new();
        let mut cob_map:      HashMap<i64, i64> = HashMap::new();
        let mut gas_map:      HashMap<i64, i64> = HashMap::new();
        let mut gas_rep_map:  HashMap<i64, i64> = HashMap::new();
        let mut pag_map:      HashMap<i64, i64> = HashMap::new();
        let mut prev_map:     HashMap<i64, i64> = HashMap::new();
        let mut prev_occ_map: HashMap<i64, i64> = HashMap::new();
        let mut doc_map:      HashMap<i64, i64> = HashMap::new();

        // ── 1. Titular ────────────────────────────────────────────────────────
        let new_tit_id = insert_titular(&db, &titular_row)?;
        tit_map.insert(old_tit_id, new_tit_id);

        // ── 2. Proveedores (globales — crear si no existe) ────────────────────
        for row in arr_of("proveedor") {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            let codigo = val_str(row, "codigo").unwrap_or_default();
            let new_id = if let Ok(eid) = db.query_row::<i64,_,_>("SELECT id FROM proveedor WHERE codigo=?1", [&codigo], |r| r.get(0)) {
                eid
            } else {
                insert_proveedor(&db, row)?
            };
            prov_map.insert(old_id, new_id);
        }

        // ── 3. Arrendatarios (globales — crear si no existe) ──────────────────
        for row in arr_of("arrendatario") {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            let codigo = val_str(row, "codigo").unwrap_or_default();
            let new_id = if let Ok(eid) = db.query_row::<i64,_,_>("SELECT id FROM arrendatario WHERE codigo=?1", [&codigo], |r| r.get(0)) {
                eid
            } else {
                insert_arrendatario(&db, row)?
            };
            arr_map.insert(old_id, new_id);
        }

        // ── 4. Prorrata titular ───────────────────────────────────────────────
        for row in arr_of("prorrata_titular").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            db.execute(
                "INSERT OR IGNORE INTO prorrata_titular (titular_id, ejercicio, porcentaje_provisional, porcentaje_definitivo, notas) VALUES (?1,?2,?3,?4,?5)",
                rusqlite::params![new_tit_id, val_i64(row,"ejercicio"), val_i64(row,"porcentaje_provisional").unwrap_or(0), val_i64(row,"porcentaje_definitivo"), val_str(row,"notas")],
            )?;
        }

        // ── 5. Cuentas bancarias ──────────────────────────────────────────────
        for row in arr_of("cuenta_bancaria").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            // compatibilidad con backups antiguos: "nombre" → "alias", "activa" → "es_predeterminada"
            let alias = val_str(row, "alias").or_else(|| val_str(row, "nombre")).unwrap_or_default();
            let es_pred = val_i64(row, "es_predeterminada").or_else(|| val_i64(row, "activa")).unwrap_or(0);
            db.execute(
                "INSERT INTO cuenta_bancaria (titular_id, alias, iban, es_predeterminada, notas) VALUES (?1,?2,?3,?4,?5)",
                rusqlite::params![new_tit_id, alias, val_str(row,"iban"), es_pred, val_str(row,"notas")],
            )?;
        }

        // ── 6. Series de factura ──────────────────────────────────────────────
        for row in arr_of("serie_factura").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            db.execute(
                "INSERT INTO serie_factura (titular_id, codigo, prefijo, tipo, ejercicio, ultimo_numero, activa) VALUES (?1,?2,?3,?4,?5,?6,?7)",
                rusqlite::params![new_tit_id, val_str(row,"codigo"), val_str(row,"prefijo"), val_str(row,"tipo").unwrap_or_else(||"ordinaria".to_string()), val_i64(row,"ejercicio"), val_i64(row,"ultimo_numero").unwrap_or(0), val_i64(row,"activa").unwrap_or(1)],
            )?;
            serie_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 7. Inmuebles ──────────────────────────────────────────────────────
        let inmueble_rows: Vec<serde_json::Value> = {
            let titularidad_inmueble_ids: Vec<i64> = arr_of("titularidad").iter()
                .filter(|r| val_i64(r, "titular_id") == Some(old_tit_id))
                .filter_map(|r| val_i64(r, "inmueble_id"))
                .collect();
            arr_of("inmueble").iter()
                .filter(|r| val_i64(r, "id").map(|id| titularidad_inmueble_ids.contains(&id)).unwrap_or(false))
                .cloned().collect()
        };
        for row in &inmueble_rows {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            let new_id = insert_inmueble(&db, row)?;
            inm_map.insert(old_id, new_id);
        }

        // ── 8. Titularidades ──────────────────────────────────────────────────
        for row in arr_of("titularidad").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_inm_id = match val_i64(row, "inmueble_id") { Some(x) => x, None => continue };
            let new_inm_id = match inm_map.get(&old_inm_id) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT INTO titularidad (inmueble_id, titular_id, fecha_inicio, fecha_fin, fecha_adquisicion, precio_adquisicion, gastos_adquisicion, notario, promotora, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![new_inm_id, new_tit_id, val_str(row,"fecha_inicio"), val_str(row,"fecha_fin"), val_str(row,"fecha_adquisicion"), val_i64(row,"precio_adquisicion"), val_i64(row,"gastos_adquisicion"), val_str(row,"notario"), val_str(row,"promotora"), val_str(row,"notas")],
            )?;
        }

        // ── 9. Contratos ──────────────────────────────────────────────────────
        // Sólo los contratos cuyo inmueble principal pertenece a este titular
        let contrato_rows: Vec<serde_json::Value> = {
            let new_inm_ids: Vec<i64> = inm_map.values().copied().collect();
            let ctr_ids_for_this: Vec<i64> = arr_of("contrato_inmueble").iter()
                .filter(|r| {
                    let old_inm = val_i64(r, "inmueble_id").unwrap_or(-1);
                    inm_map.contains_key(&old_inm)
                })
                .filter_map(|r| val_i64(r, "contrato_id"))
                .collect();
            let _ = new_inm_ids;
            arr_of("contrato").iter()
                .filter(|r| val_i64(r, "id").map(|id| ctr_ids_for_this.contains(&id)).unwrap_or(false))
                .cloned().collect()
        };
        for row in &contrato_rows {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_serie_id = val_i64(row, "serie_factura_id");
            let new_serie_id = old_serie_id.and_then(|sid| serie_map.get(&sid).copied());
            let new_id = insert_contrato(&db, row, new_serie_id)?;
            ctr_map.insert(old_id, new_id);
        }

        // ── 10. Contrato_inmueble ─────────────────────────────────────────────
        for row in arr_of("contrato_inmueble") {
            let old_ctr = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let old_inm = match val_i64(row, "inmueble_id") { Some(x) => x, None => continue };
            let new_ctr = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            let new_inm = match inm_map.get(&old_inm) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO contrato_inmueble (contrato_id, inmueble_id, es_principal, fecha_inicio, fecha_fin, notas) VALUES (?1,?2,?3,?4,?5,?6)",
                rusqlite::params![new_ctr, new_inm, val_i64(row,"es_principal").unwrap_or(1), val_str(row,"fecha_inicio"), val_str(row,"fecha_fin"), val_str(row,"notas")],
            )?;
        }

        // ── 11. Contrato_participante ─────────────────────────────────────────
        for row in arr_of("contrato_participante") {
            let old_ctr = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let old_arr = match val_i64(row, "arrendatario_id") { Some(x) => x, None => continue };
            let new_ctr = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            let new_arr = match arr_map.get(&old_arr) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO contrato_participante (contrato_id, arrendatario_id, fecha_desde, fecha_hasta, porcentaje, recibe_factura, obligado_pago) VALUES (?1,?2,?3,?4,?5,?6,?7)",
                rusqlite::params![new_ctr, new_arr, val_str(row,"fecha_desde"), val_str(row,"fecha_hasta"), val_i64(row,"porcentaje").unwrap_or(10000), val_i64(row,"recibe_factura").unwrap_or(1), val_i64(row,"obligado_pago").unwrap_or(1)],
            )?;
        }

        // ── 12. Condiciones ───────────────────────────────────────────────────
        for row in arr_of("contrato_condicion") {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_ctr = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let new_ctr = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO contrato_condicion (contrato_id, concepto, descripcion, importe, periodicidad, fecha_efecto, fecha_acuerdo, criterio_reparto, motivo) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                rusqlite::params![new_ctr, val_str(row,"concepto"), val_str(row,"descripcion"), val_i64(row,"importe").unwrap_or(0), val_str(row,"periodicidad").unwrap_or_else(||"mensual".to_string()), val_str(row,"fecha_efecto"), val_str(row,"fecha_acuerdo"), val_str(row,"criterio_reparto").unwrap_or_else(||"participacion".to_string()), val_str(row,"motivo")],
            )?;
            cond_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 13. Revisiones de renta ───────────────────────────────────────────
        for row in arr_of("revision_renta") {
            let old_ctr  = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let new_ctr  = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            let old_cond = val_i64(row, "condicion_id");
            let new_cond = old_cond.and_then(|c| cond_map.get(&c).copied());
            db.execute(
                "INSERT OR IGNORE INTO revision_renta (contrato_id, fecha_prevista, indice_referencia, importe_propuesto, importe_confirmado, estado, motivo, condicion_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
                rusqlite::params![new_ctr, val_str(row,"fecha_prevista"), val_str(row,"indice_referencia"), val_i64(row,"importe_propuesto"), val_i64(row,"importe_confirmado"), val_str(row,"estado").unwrap_or_else(||"pendiente".to_string()), val_str(row,"motivo"), new_cond],
            )?;
        }

        // ── 14. Fianzas ───────────────────────────────────────────────────────
        for row in arr_of("fianza") {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_ctr = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let new_ctr = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT INTO fianza (contrato_id, tipo, importe_pactado, mensualidades, estado, notas) VALUES (?1,?2,?3,?4,?5,?6)",
                rusqlite::params![new_ctr, val_str(row,"tipo"), val_i64(row,"importe_pactado").unwrap_or(0), row.get("mensualidades").and_then(|v: &serde_json::Value| v.as_f64()), val_str(row,"estado").unwrap_or_else(||"pendiente".to_string()), val_str(row,"notas")],
            )?;
            fianza_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 15. Fianza_movimiento ─────────────────────────────────────────────
        for row in arr_of("fianza_movimiento") {
            let old_fz = match val_i64(row, "fianza_id") { Some(x) => x, None => continue };
            let new_fz = match fianza_map.get(&old_fz) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT INTO fianza_movimiento (fianza_id, tipo, fecha, importe, motivo) VALUES (?1,?2,?3,?4,?5)",
                rusqlite::params![new_fz, val_str(row,"tipo"), val_str(row,"fecha"), val_i64(row,"importe").unwrap_or(0), val_str(row,"motivo")],
            )?;
        }

        // ── 16. Incidencias ───────────────────────────────────────────────────
        for row in arr_of("incidencia") {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_inm = match val_i64(row, "inmueble_id") { Some(x) => x, None => continue };
            let new_inm = match inm_map.get(&old_inm) { Some(&x) => x, None => continue };
            let old_prov = val_i64(row, "proveedor_id");
            let new_prov = old_prov.and_then(|p| prov_map.get(&p).copied());
            let new_codigo = crate::db::siguiente_codigo(&db, "INC", "incidencia")?;
            db.execute(
                "INSERT INTO incidencia (codigo, inmueble_id, fecha_apertura, descripcion, prioridad, estado, proveedor_id, fecha_resolucion, resolucion, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![new_codigo, new_inm, val_str(row,"fecha_apertura"), val_str(row,"descripcion"), val_str(row,"prioridad").unwrap_or_else(||"normal".to_string()), val_str(row,"estado").unwrap_or_else(||"abierta".to_string()), new_prov, val_str(row,"fecha_resolucion"), val_str(row,"resolucion"), val_str(row,"notas")],
            )?;
            inc_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 17. Previsiones de gasto ──────────────────────────────────────────
        for row in arr_of("prevision_gasto") {
            let old_id   = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_inm  = val_i64(row, "inmueble_id");
            let new_inm  = old_inm.and_then(|i| inm_map.get(&i).copied());
            let old_prov = val_i64(row, "proveedor_id");
            let new_prov = old_prov.and_then(|p| prov_map.get(&p).copied());
            let new_codigo = crate::db::siguiente_codigo(&db, "PREV", "prevision_gasto")?;
            db.execute(
                "INSERT INTO prevision_gasto (codigo, descripcion, proveedor_id, inmueble_id, importe_estimado, fijo_o_variable, periodicidad, proxima_fecha, fecha_inicio, fecha_fin, estado, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
                rusqlite::params![new_codigo, val_str(row,"descripcion"), new_prov, new_inm, val_i64(row,"importe_estimado").unwrap_or(0), val_str(row,"fijo_o_variable").unwrap_or_else(||"fijo".to_string()), val_str(row,"periodicidad").unwrap_or_else(||"anual".to_string()), val_str(row,"proxima_fecha"), val_str(row,"fecha_inicio"), val_str(row,"fecha_fin"), val_str(row,"estado").unwrap_or_else(||"activa".to_string()), val_str(row,"notas")],
            )?;
            prev_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 18. Prevision_ocurrencia ──────────────────────────────────────────
        for row in arr_of("prevision_ocurrencia") {
            let old_id   = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_prev = match val_i64(row, "prevision_id") { Some(x) => x, None => continue };
            let new_prev = match prev_map.get(&old_prev) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO prevision_ocurrencia (prevision_id, fecha_prevista, estado, fecha_nueva, motivo) VALUES (?1,?2,?3,?4,?5)",
                rusqlite::params![new_prev, val_str(row,"fecha_prevista"), val_str(row,"estado").unwrap_or_else(||"pendiente".to_string()), val_str(row,"fecha_nueva"), val_str(row,"motivo")],
            )?;
            prev_occ_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 19. Facturas ──────────────────────────────────────────────────────
        for row in arr_of("factura").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_id      = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_ctr     = val_i64(row, "contrato_id");
            let new_ctr     = old_ctr.and_then(|c| ctr_map.get(&c).copied());
            let old_inm     = val_i64(row, "inmueble_id");
            let new_inm     = old_inm.and_then(|i| inm_map.get(&i).copied());
            let old_serie   = val_i64(row, "serie_id");
            let new_serie   = old_serie.and_then(|s| serie_map.get(&s).copied());
            let new_codigo  = crate::db::siguiente_codigo(&db, "FAC", "factura")?;
            db.execute(
                "INSERT INTO factura (codigo, serie_id, titular_id, contrato_id, inmueble_id, fecha_emision, fecha_operacion, periodo_desde, periodo_hasta, fecha_vencimiento, estado, es_rectificativa, motivo_rectificacion, snapshot_emisor, snapshot_destinatario, base_total, cuota_iva_total, retencion_total, total, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
                rusqlite::params![new_codigo, new_serie, new_tit_id, new_ctr, new_inm, val_str(row,"fecha_emision"), val_str(row,"fecha_operacion"), val_str(row,"periodo_desde"), val_str(row,"periodo_hasta"), val_str(row,"fecha_vencimiento"), val_str(row,"estado").unwrap_or_else(||"borrador".to_string()), val_i64(row,"es_rectificativa").unwrap_or(0), val_str(row,"motivo_rectificacion"), val_str(row,"snapshot_emisor"), val_str(row,"snapshot_destinatario"), val_i64(row,"base_total").unwrap_or(0), val_i64(row,"cuota_iva_total").unwrap_or(0), val_i64(row,"retencion_total").unwrap_or(0), val_i64(row,"total").unwrap_or(0), val_str(row,"notas")],
            )?;
            fac_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 20. Factura_linea ─────────────────────────────────────────────────
        for row in arr_of("factura_linea") {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_fac = match val_i64(row, "factura_id") { Some(x) => x, None => continue };
            let new_fac = match fac_map.get(&old_fac) { Some(&x) => x, None => continue };
            let old_cond = val_i64(row, "condicion_id");
            let new_cond = old_cond.and_then(|c| cond_map.get(&c).copied());
            db.execute(
                "INSERT INTO factura_linea (factura_id, orden, concepto, descripcion, periodo_desde, periodo_hasta, cantidad, precio_unitario, base, tipo_iva, cuota_iva, calificacion_iva, tipo_retencion, cuota_retencion, condicion_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
                rusqlite::params![new_fac, val_i64(row,"orden").unwrap_or(1), val_str(row,"concepto"), val_str(row,"descripcion"), val_str(row,"periodo_desde"), val_str(row,"periodo_hasta"), val_i64(row,"cantidad").unwrap_or(100), val_i64(row,"precio_unitario").unwrap_or(0), val_i64(row,"base").unwrap_or(0), val_i64(row,"tipo_iva").unwrap_or(0), val_i64(row,"cuota_iva").unwrap_or(0), val_str(row,"calificacion_iva").unwrap_or_else(||"gravada".to_string()), val_i64(row,"tipo_retencion").unwrap_or(0), val_i64(row,"cuota_retencion").unwrap_or(0), new_cond],
            )?;
            fac_lin_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 21. Factura_destinatario ──────────────────────────────────────────
        for row in arr_of("factura_destinatario") {
            let old_fac = match val_i64(row, "factura_id") { Some(x) => x, None => continue };
            let old_arr = match val_i64(row, "arrendatario_id") { Some(x) => x, None => continue };
            let new_fac = match fac_map.get(&old_fac) { Some(&x) => x, None => continue };
            let new_arr = match arr_map.get(&old_arr) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO factura_destinatario (factura_id, arrendatario_id, porcentaje, snapshot_datos) VALUES (?1,?2,?3,?4)",
                rusqlite::params![new_fac, new_arr, val_i64(row,"porcentaje").unwrap_or(10000), val_str(row,"snapshot_datos").unwrap_or_default()],
            )?;
        }

        // ── 22. Cobros ────────────────────────────────────────────────────────
        for row in arr_of("cobro").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_arr = val_i64(row, "arrendatario_id");
            let new_arr = old_arr.and_then(|a| arr_map.get(&a).copied());
            let new_codigo = crate::db::siguiente_codigo(&db, "COB", "cobro")?;
            db.execute(
                "INSERT INTO cobro (codigo, fecha, importe, medio, referencia, arrendatario_id, titular_id, estado, motivo_anulacion, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![new_codigo, val_str(row,"fecha"), val_i64(row,"importe").unwrap_or(0), val_str(row,"medio").unwrap_or_else(||"transferencia".to_string()), val_str(row,"referencia"), new_arr, new_tit_id, val_str(row,"estado").unwrap_or_else(||"sin_asignar".to_string()), val_str(row,"motivo_anulacion"), val_str(row,"notas")],
            )?;
            cob_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 23. Cobro_asignacion ──────────────────────────────────────────────
        for row in arr_of("cobro_asignacion") {
            let old_cob = match val_i64(row, "cobro_id") { Some(x) => x, None => continue };
            let old_fac = match val_i64(row, "factura_id") { Some(x) => x, None => continue };
            let new_cob = match cob_map.get(&old_cob) { Some(&x) => x, None => continue };
            let new_fac = match fac_map.get(&old_fac) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT INTO cobro_asignacion (cobro_id, factura_id, importe, fecha, anulada, motivo) VALUES (?1,?2,?3,?4,?5,?6)",
                rusqlite::params![new_cob, new_fac, val_i64(row,"importe").unwrap_or(0), val_str(row,"fecha"), val_i64(row,"anulada").unwrap_or(0), val_str(row,"motivo")],
            )?;
        }

        // ── 24. Gastos ────────────────────────────────────────────────────────
        for row in arr_of("gasto").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_id   = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_prov = val_i64(row, "proveedor_id");
            let new_prov = old_prov.and_then(|p| prov_map.get(&p).copied());
            let new_codigo = crate::db::siguiente_codigo(&db, "GAS", "gasto")?;
            db.execute(
                "INSERT INTO gasto (codigo, tipo_documento, proveedor_id, snapshot_proveedor, numero_documento, fecha_documento, fecha_recepcion, fecha_vencimiento, periodo_desde, periodo_hasta, descripcion, titular_id, base, cuota_iva, otros_impuestos, retencion, total, iva_deducible, iva_no_deducible, revision_fiscal, repercutible, estado, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)",
                rusqlite::params![new_codigo, val_str(row,"tipo_documento").unwrap_or_else(||"factura".to_string()), new_prov, val_str(row,"snapshot_proveedor"), val_str(row,"numero_documento"), val_str(row,"fecha_documento"), val_str(row,"fecha_recepcion"), val_str(row,"fecha_vencimiento"), val_str(row,"periodo_desde"), val_str(row,"periodo_hasta"), val_str(row,"descripcion"), new_tit_id, val_i64(row,"base").unwrap_or(0), val_i64(row,"cuota_iva").unwrap_or(0), val_i64(row,"otros_impuestos").unwrap_or(0), val_i64(row,"retencion").unwrap_or(0), val_i64(row,"total").unwrap_or(0), val_i64(row,"iva_deducible").unwrap_or(0), val_i64(row,"iva_no_deducible").unwrap_or(0), val_str(row,"revision_fiscal").unwrap_or_else(||"pendiente".to_string()), val_str(row,"repercutible").unwrap_or_else(||"no".to_string()), val_str(row,"estado").unwrap_or_else(||"borrador".to_string()), val_str(row,"notas")],
            )?;
            gas_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 25. Gasto_imputacion ──────────────────────────────────────────────
        for row in arr_of("gasto_imputacion") {
            let old_gas = match val_i64(row, "gasto_id") { Some(x) => x, None => continue };
            let old_inm = match val_i64(row, "inmueble_id") { Some(x) => x, None => continue };
            let new_gas = match gas_map.get(&old_gas) { Some(&x) => x, None => continue };
            let new_inm = match inm_map.get(&old_inm) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO gasto_imputacion (gasto_id, inmueble_id, importe, criterio) VALUES (?1,?2,?3,?4)",
                rusqlite::params![new_gas, new_inm, val_i64(row,"importe").unwrap_or(0), val_str(row,"criterio").unwrap_or_else(||"fijo".to_string())],
            )?;
        }

        // ── 26. Gasto_repercusion ─────────────────────────────────────────────
        for row in arr_of("gasto_repercusion") {
            let old_id  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_gas = match val_i64(row, "gasto_id") { Some(x) => x, None => continue };
            let old_ctr = match val_i64(row, "contrato_id") { Some(x) => x, None => continue };
            let new_gas = match gas_map.get(&old_gas) { Some(&x) => x, None => continue };
            let new_ctr = match ctr_map.get(&old_ctr) { Some(&x) => x, None => continue };
            let old_fl  = val_i64(row, "factura_linea_id");
            let new_fl  = old_fl.and_then(|l| fac_lin_map.get(&l).copied());
            db.execute(
                "INSERT INTO gasto_repercusion (gasto_id, contrato_id, concepto, importe_repercutido, importe_titular, fecha_prevista, factura_linea_id, estado) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
                rusqlite::params![new_gas, new_ctr, val_str(row,"concepto"), val_i64(row,"importe_repercutido").unwrap_or(0), val_i64(row,"importe_titular").unwrap_or(0), val_str(row,"fecha_prevista"), new_fl, val_str(row,"estado").unwrap_or_else(||"pendiente".to_string())],
            )?;
            gas_rep_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 27. Pagos ─────────────────────────────────────────────────────────
        for row in arr_of("pago").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_id   = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_prov = val_i64(row, "proveedor_id");
            let new_prov = old_prov.and_then(|p| prov_map.get(&p).copied());
            let new_codigo = crate::db::siguiente_codigo(&db, "PAG", "pago")?;
            db.execute(
                "INSERT INTO pago (codigo, fecha, importe, medio, referencia, proveedor_id, titular_id, estado, motivo_anulacion, notas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![new_codigo, val_str(row,"fecha"), val_i64(row,"importe").unwrap_or(0), val_str(row,"medio").unwrap_or_else(||"transferencia".to_string()), val_str(row,"referencia"), new_prov, new_tit_id, val_str(row,"estado").unwrap_or_else(||"sin_asignar".to_string()), val_str(row,"motivo_anulacion"), val_str(row,"notas")],
            )?;
            pag_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 28. Pago_asignacion ───────────────────────────────────────────────
        for row in arr_of("pago_asignacion") {
            let old_pag = match val_i64(row, "pago_id") { Some(x) => x, None => continue };
            let old_gas = match val_i64(row, "gasto_id") { Some(x) => x, None => continue };
            let new_pag = match pag_map.get(&old_pag) { Some(&x) => x, None => continue };
            let new_gas = match gas_map.get(&old_gas) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT INTO pago_asignacion (pago_id, gasto_id, importe, fecha, anulada, motivo) VALUES (?1,?2,?3,?4,?5,?6)",
                rusqlite::params![new_pag, new_gas, val_i64(row,"importe").unwrap_or(0), val_str(row,"fecha"), val_i64(row,"anulada").unwrap_or(0), val_str(row,"motivo")],
            )?;
        }

        // ── 29. Actualizar forward refs ───────────────────────────────────────
        // prevision_ocurrencia.gasto_id
        for row in arr_of("prevision_ocurrencia") {
            let old_occ = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_gas = match val_i64(row, "gasto_id") { Some(x) => x, None => continue };
            let new_occ = match prev_occ_map.get(&old_occ) { Some(&x) => x, None => continue };
            let new_gas = match gas_map.get(&old_gas) { Some(&x) => x, None => continue };
            db.execute("UPDATE prevision_ocurrencia SET gasto_id = ?1 WHERE id = ?2", rusqlite::params![new_gas, new_occ])?;
        }
        // factura_linea.gasto_repercusion_id
        for row in arr_of("factura_linea") {
            let old_fl  = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_gr  = match val_i64(row, "gasto_repercusion_id") { Some(x) => x, None => continue };
            let new_fl  = match fac_lin_map.get(&old_fl) { Some(&x) => x, None => continue };
            let new_gr  = match gas_rep_map.get(&old_gr) { Some(&x) => x, None => continue };
            db.execute("UPDATE factura_linea SET gasto_repercusion_id = ?1 WHERE id = ?2", rusqlite::params![new_gr, new_fl])?;
        }
        // factura.factura_rectificada_id
        for row in arr_of("factura").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_fac = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_rect = match val_i64(row, "factura_rectificada_id") { Some(x) => x, None => continue };
            let new_fac  = match fac_map.get(&old_fac) { Some(&x) => x, None => continue };
            let new_rect = match fac_map.get(&old_rect) { Some(&x) => x, None => continue };
            db.execute("UPDATE factura SET factura_rectificada_id = ?1 WHERE id = ?2", rusqlite::params![new_rect, new_fac])?;
        }
        // gasto.prevision_ocurrencia_id
        for row in arr_of("gasto").iter().filter(|r| val_i64(r, "titular_id") == Some(old_tit_id)) {
            let old_gas = match val_i64(row, "id") { Some(x) => x, None => continue };
            let old_occ = match val_i64(row, "prevision_ocurrencia_id") { Some(x) => x, None => continue };
            let new_gas = match gas_map.get(&old_gas) { Some(&x) => x, None => continue };
            let new_occ = match prev_occ_map.get(&old_occ) { Some(&x) => x, None => continue };
            db.execute("UPDATE gasto SET prevision_ocurrencia_id = ?1 WHERE id = ?2", rusqlite::params![new_occ, new_gas])?;
        }

        // ── 30. Documentos ────────────────────────────────────────────────────
        // Recopilar todos los new IDs de entidades para el remapeo de vínculos
        let entity_maps: Vec<(&str, &HashMap<i64,i64>)> = vec![
            ("inmueble",      &inm_map),
            ("contrato",      &ctr_map),
            ("arrendatario",  &arr_map),
            ("factura",       &fac_map),
            ("cobro",         &cob_map),
            ("gasto",         &gas_map),
            ("pago",          &pag_map),
            ("fianza",        &fianza_map),
            ("incidencia",    &inc_map),
            ("titular",       &tit_map),
            ("proveedor",     &prov_map),
        ];

        for row in arr_of("documento") {
            let old_id = match val_i64(row, "id") { Some(x) => x, None => continue };
            // ¿tiene vínculo con alguna entidad de este titular?
            let tiene_vinculo = arr_of("documento_vinculo").iter().any(|dv| {
                if val_i64(dv, "documento_id") != Some(old_id) { return false; }
                let et = val_str(dv, "entidad_tipo").unwrap_or_default();
                let eid = val_i64(dv, "entidad_id").unwrap_or(-1);
                entity_maps.iter().any(|(tipo, m)| *tipo == et.as_str() && m.contains_key(&eid))
            });
            if !tiene_vinculo { continue; }

            let new_codigo = crate::db::siguiente_codigo(&db, "DOC", "documento")?;
            let ruta_rel = val_str(row, "ruta");
            db.execute(
                "INSERT INTO documento (codigo, tipo, nombre, fecha_documento, fecha_caducidad, ruta, notas) VALUES (?1,?2,?3,?4,?5,?6,?7)",
                rusqlite::params![new_codigo, val_str(row,"tipo"), val_str(row,"nombre"), val_str(row,"fecha_documento"), val_str(row,"fecha_caducidad"), ruta_rel, val_str(row,"notas")],
            )?;
            doc_map.insert(old_id, db.last_insert_rowid());
        }

        // ── 31. Documento_vinculo ─────────────────────────────────────────────
        for row in arr_of("documento_vinculo") {
            let old_doc = match val_i64(row, "documento_id") { Some(x) => x, None => continue };
            let new_doc = match doc_map.get(&old_doc) { Some(&x) => x, None => continue };
            let et  = val_str(row, "entidad_tipo").unwrap_or_default();
            let old_eid = match val_i64(row, "entidad_id") { Some(x) => x, None => continue };
            let new_eid = entity_maps.iter()
                .find(|(tipo, _)| *tipo == et.as_str())
                .and_then(|(_, m)| m.get(&old_eid).copied());
            if let Some(new_eid) = new_eid {
                db.execute(
                    "INSERT OR IGNORE INTO documento_vinculo (documento_id, entidad_tipo, entidad_id) VALUES (?1,?2,?3)",
                    rusqlite::params![new_doc, et, new_eid],
                )?;
            }
        }

        // ── 32. Incidencia_vinculo ────────────────────────────────────────────
        for row in arr_of("incidencia_vinculo") {
            let old_inc = match val_i64(row, "incidencia_id") { Some(x) => x, None => continue };
            let new_inc = match inc_map.get(&old_inc) { Some(&x) => x, None => continue };
            db.execute(
                "INSERT OR IGNORE INTO incidencia_vinculo (incidencia_id, entidad_tipo, entidad_id) VALUES (?1,?2,?3)",
                rusqlite::params![new_inc, val_str(row,"entidad_tipo"), val_i64(row,"entidad_id")],
            )?;
        }

        titulares_importados += 1;
    } // fin loop por titular

    db.execute_batch("PRAGMA foreign_keys=ON;")?;
    drop(db);

    // ── Extraer archivos del ZIP ──────────────────────────────────────────────
    let app_data = app.path().app_data_dir().unwrap();
    let docs_dir = app_data.join("documentos");
    std::fs::create_dir_all(&docs_dir)?;

    let file2 = std::fs::File::open(&ruta_zip)?;
    let mut archive2 = zip::ZipArchive::new(file2)
        .map_err(|e| AppError { codigo: "ZIP_ERROR".into(), mensaje: e.to_string() })?;
    for i in 0..archive2.len() {
        if let Ok(mut entry) = archive2.by_index(i) {
            let name = entry.name().to_owned();
            if name.starts_with("archivos/") {
                let filename = &name["archivos/".len()..];
                if !filename.is_empty() {
                    let dest = docs_dir.join(filename);
                    if !dest.exists() {
                        let mut buf = Vec::new();
                        entry.read_to_end(&mut buf)?;
                        std::fs::write(dest, buf)?;
                    }
                }
            }
        }
    }

    Ok(ImportResult { titulares_importados, advertencias })
}

// ── Helpers de eliminación ────────────────────────────────────────────────────

fn borrar_datos_titular(db: &Connection, titular_id: i64) -> rusqlite::Result<()> {
    let tit_str = titular_id.to_string();
    let inm_ids = {
        let mut s = db.prepare(&format!("SELECT inmueble_id FROM titularidad WHERE titular_id={tit_str}"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let inm = ids_str(&inm_ids);
    let ctr_ids = {
        let mut s = db.prepare(&format!("SELECT DISTINCT contrato_id FROM contrato_inmueble WHERE inmueble_id IN ({inm})"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let ctr = ids_str(&ctr_ids);
    let fac_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM factura WHERE titular_id={tit_str}"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let fac = ids_str(&fac_ids);
    let gas_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM gasto WHERE titular_id={tit_str}"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let gas = ids_str(&gas_ids);
    let cob_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM cobro WHERE titular_id={tit_str}"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let cob = ids_str(&cob_ids);
    let pag_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM pago WHERE titular_id={tit_str}"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let pag = ids_str(&pag_ids);
    let prev_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM prevision_gasto WHERE inmueble_id IN ({inm})"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let prev = ids_str(&prev_ids);
    let fz_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM fianza WHERE contrato_id IN ({ctr})"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let fz = ids_str(&fz_ids);
    let inc_ids = {
        let mut s = db.prepare(&format!("SELECT id FROM incidencia WHERE inmueble_id IN ({inm})"))?;
        let r = s.query_map([], |r| r.get::<_,i64>(0))?.collect::<rusqlite::Result<Vec<_>>>()?; r
    };
    let inc = ids_str(&inc_ids);

    db.execute_batch(&format!("
        DELETE FROM pago_asignacion    WHERE pago_id IN ({pag});
        DELETE FROM cobro_asignacion   WHERE cobro_id IN ({cob});
        DELETE FROM factura_destinatario WHERE factura_id IN ({fac});
        DELETE FROM factura_linea      WHERE factura_id IN ({fac});
        DELETE FROM gasto_repercusion  WHERE gasto_id IN ({gas});
        DELETE FROM gasto_imputacion   WHERE gasto_id IN ({gas});
        DELETE FROM pago               WHERE id IN ({pag});
        DELETE FROM cobro              WHERE id IN ({cob});
        DELETE FROM gasto              WHERE id IN ({gas});
        DELETE FROM factura            WHERE id IN ({fac});
        DELETE FROM revision_renta     WHERE contrato_id IN ({ctr});
        DELETE FROM contrato_condicion WHERE contrato_id IN ({ctr});
        DELETE FROM contrato_participante WHERE contrato_id IN ({ctr});
        DELETE FROM contrato_inmueble  WHERE contrato_id IN ({ctr});
        DELETE FROM fianza_movimiento  WHERE fianza_id IN ({fz});
        DELETE FROM fianza             WHERE id IN ({fz});
        DELETE FROM contrato           WHERE id IN ({ctr});
        DELETE FROM prevision_ocurrencia WHERE prevision_id IN ({prev});
        DELETE FROM prevision_gasto    WHERE id IN ({prev});
        DELETE FROM incidencia_vinculo WHERE incidencia_id IN ({inc});
        DELETE FROM incidencia         WHERE id IN ({inc});
        DELETE FROM titularidad        WHERE titular_id = {tit_str};
        DELETE FROM serie_factura      WHERE titular_id = {tit_str};
        DELETE FROM cuenta_bancaria    WHERE titular_id = {tit_str};
        DELETE FROM prorrata_titular   WHERE titular_id = {tit_str};
        DELETE FROM inmueble           WHERE id IN ({inm});
        DELETE FROM titular            WHERE id = {tit_str};
    "))
}

// ── Helpers de inserción ──────────────────────────────────────────────────────

fn insert_titular(db: &Connection, row: &serde_json::Value) -> rusqlite::Result<i64> {
    db.execute(
        "INSERT INTO titular (codigo, tipo_persona, nombre, nif, nombre_comercial, telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia, regimen_iva, deducibilidad_iva, email_facturacion, idioma, plazo_pago_dias, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        rusqlite::params![
            val_str(row,"codigo"), val_str(row,"tipo_persona").unwrap_or_else(||"fisica".to_string()),
            val_str(row,"nombre"), val_str(row,"nif"), val_str(row,"nombre_comercial"),
            val_str(row,"telefono"), val_str(row,"email"), val_str(row,"direccion"),
            val_str(row,"cp"), val_str(row,"municipio"), val_str(row,"provincia"),
            val_str(row,"domicilio_fiscal"), val_str(row,"pais_residencia").unwrap_or_else(||"ES".to_string()),
            val_str(row,"regimen_iva").unwrap_or_else(||"general".to_string()),
            val_str(row,"deducibilidad_iva").unwrap_or_else(||"total".to_string()),
            val_str(row,"email_facturacion"), val_str(row,"idioma").unwrap_or_else(||"es".to_string()),
            val_i64(row,"plazo_pago_dias").unwrap_or(30),
            val_str(row,"estado").unwrap_or_else(||"activo".to_string()),
            val_str(row,"notas"),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

fn insert_inmueble(db: &Connection, row: &serde_json::Value) -> rusqlite::Result<i64> {
    let new_codigo = crate::db::siguiente_codigo(db, "INM", "inmueble")?;
    db.execute(
        "INSERT INTO inmueble (codigo, nombre, tipo, direccion, cp, municipio, provincia, comunidad_autonoma, ref_catastral, ref_registral, superficie_m2, superficie_util_m2, descripcion, uso_fiscal, estado_manual, motivo_estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
        rusqlite::params![
            new_codigo, val_str(row,"nombre"),
            val_str(row,"tipo").unwrap_or_else(||"vivienda".to_string()),
            val_str(row,"direccion").unwrap_or_default(),
            val_str(row,"cp"), val_str(row,"municipio"), val_str(row,"provincia"),
            val_str(row,"comunidad_autonoma"), val_str(row,"ref_catastral"), val_str(row,"ref_registral"),
            row.get("superficie_m2").and_then(|v: &serde_json::Value| v.as_f64()),
            row.get("superficie_util_m2").and_then(|v: &serde_json::Value| v.as_f64()),
            val_str(row,"descripcion"),
            val_str(row,"uso_fiscal").unwrap_or_else(||"vivienda".to_string()),
            val_str(row,"estado_manual"), val_str(row,"motivo_estado"), val_str(row,"notas"),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

fn insert_arrendatario(db: &Connection, row: &serde_json::Value) -> rusqlite::Result<i64> {
    let new_codigo = crate::db::siguiente_codigo(db, "ARR", "arrendatario")?;
    db.execute(
        "INSERT INTO arrendatario (codigo, tipo_persona, nombre, nif, nombre_comercial, es_empresario, telefono, email, direccion, cp, municipio, provincia, domicilio_fiscal, pais_residencia, idioma, email_facturacion, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
        rusqlite::params![
            new_codigo,
            val_str(row,"tipo_persona").unwrap_or_else(||"fisica".to_string()),
            val_str(row,"nombre").unwrap_or_default(),
            val_str(row,"nif"), val_str(row,"nombre_comercial"),
            val_i64(row,"es_empresario").unwrap_or(0),
            val_str(row,"telefono"), val_str(row,"email"), val_str(row,"direccion"),
            val_str(row,"cp"), val_str(row,"municipio"), val_str(row,"provincia"),
            val_str(row,"domicilio_fiscal"),
            val_str(row,"pais_residencia").unwrap_or_else(||"ES".to_string()),
            val_str(row,"idioma").unwrap_or_else(||"es".to_string()),
            val_str(row,"email_facturacion"),
            val_str(row,"estado").unwrap_or_else(||"activo".to_string()),
            val_str(row,"notas"),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

fn insert_proveedor(db: &Connection, row: &serde_json::Value) -> rusqlite::Result<i64> {
    let new_codigo = crate::db::siguiente_codigo(db, "PROV", "proveedor")?;
    db.execute(
        "INSERT INTO proveedor (codigo, tipo, nombre, nif, nombre_comercial, telefono, email, direccion, domicilio_fiscal, pais_residencia, plazo_pago_dias, forma_pago, iban, estado, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
        rusqlite::params![
            new_codigo,
            val_str(row,"tipo").unwrap_or_else(||"empresa".to_string()),
            val_str(row,"nombre").unwrap_or_default(),
            val_str(row,"nif"), val_str(row,"nombre_comercial"),
            val_str(row,"telefono"), val_str(row,"email"), val_str(row,"direccion"),
            val_str(row,"domicilio_fiscal"),
            val_str(row,"pais_residencia").unwrap_or_else(||"ES".to_string()),
            val_i64(row,"plazo_pago_dias").unwrap_or(30),
            val_str(row,"forma_pago").unwrap_or_else(||"transferencia".to_string()),
            val_str(row,"iban"),
            val_str(row,"estado").unwrap_or_else(||"activo".to_string()),
            val_str(row,"notas"),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

fn insert_contrato(db: &Connection, row: &serde_json::Value, new_serie_id: Option<i64>) -> rusqlite::Result<i64> {
    let new_codigo = crate::db::siguiente_codigo(db, "CTR", "contrato")?;
    db.execute(
        "INSERT INTO contrato (codigo, ref_externa, tipo, fecha_firma, fecha_inicio, fecha_fin_prevista, fecha_posesion, fecha_fin_real, motivo_fin, estado, modalidad_factura, serie_factura_id, dia_vencimiento, plazo_pago_dias, forma_pago, primer_periodo_facturable, prorratear_primer_mes, iva_defecto, retencion_defecto, notas)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        rusqlite::params![
            new_codigo, val_str(row,"ref_externa"),
            val_str(row,"tipo").unwrap_or_else(||"vivienda_habitual".to_string()),
            val_str(row,"fecha_firma"), val_str(row,"fecha_inicio").unwrap_or_default(),
            val_str(row,"fecha_fin_prevista"), val_str(row,"fecha_posesion"),
            val_str(row,"fecha_fin_real"), val_str(row,"motivo_fin"),
            val_str(row,"estado").unwrap_or_else(||"borrador".to_string()),
            val_str(row,"modalidad_factura").unwrap_or_else(||"individual".to_string()),
            new_serie_id,
            val_i64(row,"dia_vencimiento").unwrap_or(1),
            val_i64(row,"plazo_pago_dias").unwrap_or(30),
            val_str(row,"forma_pago").unwrap_or_else(||"transferencia".to_string()),
            val_str(row,"primer_periodo_facturable"),
            val_i64(row,"prorratear_primer_mes").unwrap_or(1),
            val_i64(row,"iva_defecto").unwrap_or(0),
            val_i64(row,"retencion_defecto").unwrap_or(0),
            val_str(row,"notas"),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

