/// Generación del PDF de una factura emitida. Se guarda en una carpeta por
/// titular junto a la base de datos (Especificación funcional §8.1/§20:
/// "la app genera el PDF al emitir y lo guarda en la carpeta del titular").
use printpdf::*;
use rusqlite::{params, Connection};
use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use crate::error::AppError;

fn mapear_error<E: std::fmt::Display>(e: E) -> AppError {
    AppError { codigo: "PDF_ERROR".into(), mensaje: e.to_string() }
}

fn eur(centimos: i64) -> String {
    format!("{:.2} €", centimos as f64 / 100.0)
}

fn sanear(s: &str) -> String {
    s.chars().map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect()
}

/// "2026-12-05" → "05-12-2026". Si el formato no es el esperado, se devuelve tal cual.
fn formatear_fecha(iso: &str) -> String {
    let partes: Vec<&str> = iso.split('-').collect();
    match partes.as_slice() {
        [a, m, d] if a.len() == 4 => format!("{}-{}-{}", d, m, a),
        _ => iso.to_string(),
    }
}

fn no_vacio(s: &Option<String>) -> Option<String> {
    s.as_ref().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

/// "CP Municipio (Provincia)", omitiendo las partes ausentes.
fn linea_localidad(cp: &Option<String>, municipio: &Option<String>, provincia: &Option<String>) -> Option<String> {
    let cp = no_vacio(cp);
    let municipio = no_vacio(municipio);
    let provincia = no_vacio(provincia);

    let mut base = String::new();
    if let Some(c) = &cp { base.push_str(c); }
    if let Some(m) = &municipio {
        if !base.is_empty() { base.push(' '); }
        base.push_str(m);
    }
    match &provincia {
        Some(p) if municipio.as_deref() != Some(p.as_str()) => {
            if base.is_empty() { Some(p.clone()) } else { Some(format!("{} ({})", base, p)) }
        }
        _ => if base.is_empty() { None } else { Some(base) },
    }
}

/// Clave normalizada de una dirección completa, para comparar si dos
/// direcciones (arrendatario vs. inmueble) son "la misma" a efectos de no
/// repetirla en el PDF.
fn clave_direccion(direccion: &Option<String>, cp: &Option<String>, municipio: &Option<String>, provincia: &Option<String>) -> String {
    let mut partes = vec![no_vacio(direccion), no_vacio(cp), no_vacio(municipio), no_vacio(provincia)];
    partes.retain(|p| p.is_some());
    partes.into_iter().flatten().collect::<Vec<_>>().join("|").to_lowercase()
}

struct Entidad {
    nombre:    String,
    direccion: Option<String>,
    cp:        Option<String>,
    municipio: Option<String>,
    provincia: Option<String>,
    nif:       Option<String>,
}

/// Escribe el bloque "Nombre // Dirección // CP Municipio (Provincia) // NIF: …",
/// una línea por dato presente, devolviendo la nueva posición Y.
fn escribir_bloque(layer: &PdfLayerReference, left: f32, mut y: f32, entidad: &Entidad, font: &IndirectFontRef) -> f32 {
    layer.use_text(&entidad.nombre, 10.0, Mm(left), Mm(y), font);
    y -= 5.0;
    if let Some(dir) = no_vacio(&entidad.direccion) {
        layer.use_text(dir, 10.0, Mm(left), Mm(y), font);
        y -= 5.0;
    }
    if let Some(loc) = linea_localidad(&entidad.cp, &entidad.municipio, &entidad.provincia) {
        layer.use_text(loc, 10.0, Mm(left), Mm(y), font);
        y -= 5.0;
    }
    if let Some(nif) = no_vacio(&entidad.nif) {
        layer.use_text(format!("NIF: {}", nif), 10.0, Mm(left), Mm(y), font);
        y -= 5.0;
    }
    y
}

pub fn generar_pdf_factura(conn: &Connection, factura_id: i64, carpeta_base: &Path) -> Result<PathBuf, AppError> {
    let (codigo, numero_completo, fecha_emision, periodo_desde, periodo_hasta,
         base_total, cuota_iva_total, retencion_total, total, titular_codigo, hash_registro): (
        String, Option<String>, Option<String>, Option<String>, Option<String>,
        i64, i64, i64, i64, String, Option<String>,
    ) = conn.query_row(
        "SELECT f.codigo, f.numero_completo, f.fecha_emision, f.periodo_desde, f.periodo_hasta,
                f.base_total, f.cuota_iva_total, f.retencion_total, f.total, t.codigo, f.hash_registro
         FROM factura f JOIN titular t ON t.id = f.titular_id
         WHERE f.id = ?1",
        params![factura_id],
        |row| Ok((
            row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?,
            row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?, row.get(10)?,
        )),
    )?;

    let emisor: Entidad = conn.query_row(
        "SELECT t.nombre, t.direccion, t.cp, t.municipio, t.provincia, t.nif
         FROM factura f JOIN titular t ON t.id = f.titular_id WHERE f.id = ?1",
        params![factura_id],
        |row| Ok(Entidad {
            nombre: row.get(0)?, direccion: row.get(1)?, cp: row.get(2)?,
            municipio: row.get(3)?, provincia: row.get(4)?, nif: row.get(5)?,
        }),
    )?;

    // IBAN de cobro: el del contrato si lo tiene fijado, si no la cuenta
    // predeterminada del titular (así distintos inquilinos pueden pagar en
    // cuentas distintas del mismo propietario).
    let iban: Option<String> = conn.query_row(
        "SELECT COALESCE(
             (SELECT cb.iban FROM factura f JOIN contrato c ON c.id = f.contrato_id
              JOIN cuenta_bancaria cb ON cb.id = c.cuenta_bancaria_id WHERE f.id = ?1),
             (SELECT cb2.iban FROM factura f2
              JOIN cuenta_bancaria cb2 ON cb2.titular_id = f2.titular_id AND cb2.es_predeterminada = 1 WHERE f2.id = ?1)
         )",
        params![factura_id], |row| row.get(0),
    )?;

    let arrendatario: Option<(String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>)> = conn.query_row(
        "SELECT a.nombre, a.direccion, a.cp, a.municipio, a.provincia, a.nif
         FROM factura_destinatario fd JOIN arrendatario a ON a.id = fd.arrendatario_id
         WHERE fd.factura_id = ?1 LIMIT 1",
        params![factura_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?)),
    ).ok();

    let inmueble: Option<(Option<String>, Option<String>, Option<String>, Option<String>, String)> = conn.query_row(
        "SELECT i.direccion, i.cp, i.municipio, i.provincia, i.uso_fiscal
         FROM factura f JOIN inmueble i ON i.id = f.inmueble_id WHERE f.id = ?1",
        params![factura_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
    ).ok();

    let es_vivienda = inmueble.as_ref().map(|i| i.4 == "vivienda").unwrap_or(true);

    // Destinatario: en vivienda, la dirección es la del inmueble (sin NIF propio de domicilio,
    // pero sí el NIF fiscal del arrendatario). En locales, la dirección fiscal es la del
    // arrendatario, y la del inmueble solo se menciona si es distinta.
    let (destinatario, inmueble_extra): (Entidad, Option<String>) = {
        let nombre = arrendatario.as_ref().map(|a| a.0.clone()).unwrap_or_else(|| "—".into());
        let nif = arrendatario.as_ref().and_then(|a| a.5.clone());
        if es_vivienda {
            let (direccion, cp, municipio, provincia) = inmueble.as_ref()
                .map(|i| (i.0.clone(), i.1.clone(), i.2.clone(), i.3.clone()))
                .unwrap_or((None, None, None, None));
            (Entidad { nombre, direccion, cp, municipio, provincia, nif }, None)
        } else {
            let (direccion, cp, municipio, provincia) = arrendatario.as_ref()
                .map(|a| (a.1.clone(), a.2.clone(), a.3.clone(), a.4.clone()))
                .unwrap_or((None, None, None, None));
            let extra = inmueble.as_ref().and_then(|i| {
                let clave_arr = clave_direccion(&direccion, &cp, &municipio, &provincia);
                let clave_inm = clave_direccion(&i.0, &i.1, &i.2, &i.3);
                if clave_arr == clave_inm || clave_inm.is_empty() {
                    None
                } else {
                    let loc = linea_localidad(&i.1, &i.2, &i.3);
                    let dir = no_vacio(&i.0);
                    match (dir, loc) {
                        (Some(d), Some(l)) => Some(format!("{}, {}", d, l)),
                        (Some(d), None)    => Some(d),
                        (None, Some(l))    => Some(l),
                        (None, None)       => None,
                    }
                }
            });
            (Entidad { nombre, direccion, cp, municipio, provincia, nif }, extra)
        }
    };

    let mut stmt = conn.prepare(
        "SELECT concepto, descripcion, base, tipo_iva, cuota_iva
         FROM factura_linea WHERE factura_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(String, Option<String>, i64, i64, i64)> = stmt
        .query_map(params![factura_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let (doc, page1, layer1) = PdfDocument::new("Factura", Mm(210.0), Mm(297.0), "Capa 1");
    let layer = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let mut y: f32 = 275.0;

    layer.use_text("FACTURA", 20.0, Mm(left), Mm(y), &font_bold);
    layer.use_text(numero_completo.clone().unwrap_or_else(|| codigo.clone()), 14.0, Mm(left + 70.0), Mm(y + 2.0), &font_bold);
    y -= 12.0;
    if let Some(fe) = &fecha_emision {
        layer.use_text(format!("Fecha de emisión: {}", formatear_fecha(fe)), 10.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }
    if let (Some(pd), Some(ph)) = (&periodo_desde, &periodo_hasta) {
        layer.use_text(format!("Período: {} – {}", formatear_fecha(pd), formatear_fecha(ph)), 10.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }

    y -= 6.0;
    layer.use_text("Emisor", 11.0, Mm(left), Mm(y), &font_bold);
    y -= 5.0;
    y = escribir_bloque(&layer, left, y, &emisor, &font);
    y -= 6.0;

    layer.use_text("Destinatario", 11.0, Mm(left), Mm(y), &font_bold);
    y -= 5.0;
    y = escribir_bloque(&layer, left, y, &destinatario, &font);
    if let Some(extra) = &inmueble_extra {
        layer.use_text(format!("Inmueble arrendado: {}", extra), 10.0, Mm(left), Mm(y), &font);
        y -= 5.0;
    }
    y -= 6.0;

    layer.use_text("Concepto", 10.0, Mm(left), Mm(y), &font_bold);
    layer.use_text("Base", 10.0, Mm(left + 110.0), Mm(y), &font_bold);
    layer.use_text("IVA", 10.0, Mm(left + 140.0), Mm(y), &font_bold);
    layer.use_text("Total línea", 10.0, Mm(left + 160.0), Mm(y), &font_bold);
    y -= 2.0;
    layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;

    for (concepto, descripcion, base, tipo_iva, cuota_iva) in &lineas {
        let texto = descripcion.clone().unwrap_or_else(|| concepto.clone());
        layer.use_text(texto, 10.0, Mm(left), Mm(y), &font);
        layer.use_text(eur(*base), 10.0, Mm(left + 110.0), Mm(y), &font);
        layer.use_text(format!("{:.0}%", *tipo_iva as f64 / 100.0), 10.0, Mm(left + 140.0), Mm(y), &font);
        layer.use_text(eur(base + cuota_iva), 10.0, Mm(left + 160.0), Mm(y), &font);
        y -= 6.0;
    }

    y -= 4.0;
    layer.use_text(format!("Base imponible: {}", eur(base_total)), 10.0, Mm(left + 110.0), Mm(y), &font);
    y -= 5.0;
    layer.use_text(format!("Cuota IVA: {}", eur(cuota_iva_total)), 10.0, Mm(left + 110.0), Mm(y), &font);
    y -= 5.0;
    if retencion_total != 0 {
        layer.use_text(format!("Retención: -{}", eur(retencion_total)), 10.0, Mm(left + 110.0), Mm(y), &font);
        y -= 5.0;
    }
    y -= 2.0;
    layer.use_text(format!("TOTAL: {}", eur(total)), 13.0, Mm(left + 110.0), Mm(y), &font_bold);

    if let Some(iban) = &iban {
        y -= 10.0;
        layer.use_text(format!("Forma de pago — IBAN: {}", iban), 10.0, Mm(left), Mm(y), &font);
    }

    layer.use_text("Generado por GestProp", 8.0, Mm(left), Mm(16.0), &font);
    if let Some(hash) = &hash_registro {
        layer.use_text(format!("Huella SHA-256: {}", hash), 7.0, Mm(left), Mm(9.0), &font);
    }

    let carpeta = carpeta_base.join(sanear(&titular_codigo));
    std::fs::create_dir_all(&carpeta)?;
    let nombre_archivo = format!("{}.pdf", sanear(numero_completo.as_deref().unwrap_or(&codigo)));
    let ruta = carpeta.join(nombre_archivo);
    doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}
