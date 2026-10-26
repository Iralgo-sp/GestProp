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

/// Formato español: punto como separador de miles, coma como decimal
/// (p. ej. 1234567 céntimos → "12.345,67 €").
fn eur(centimos: i64) -> String {
    let negativo = centimos < 0;
    let abs = centimos.unsigned_abs();
    let euros = abs / 100;
    let cents = abs % 100;

    let digitos: Vec<char> = euros.to_string().chars().collect();
    let mut agrupado = String::new();
    for (i, c) in digitos.iter().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            agrupado.push('.');
        }
        agrupado.push(*c);
    }
    let euros_fmt: String = agrupado.chars().rev().collect();

    format!("{}{},{:02} €", if negativo { "-" } else { "" }, euros_fmt, cents)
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

// Anchura de cada carácter ASCII imprimible (32..=126) en Helvetica normal y
// negrita, en milésimas de em — las métricas AFM estándar de estas fuentes
// "Core 14", iguales en cualquier lector de PDF. Un factor medio por carácter
// (lo que había antes) se desvía bastante según la fuente/tamaño — lo
// bastante para que un TOTAL en negrita 13pt o una cabecera larga como
// "Total línea" queden descuadrados o se solapen con la columna vecina.
const ANCHO_HELVETICA: [u32; 95] = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
    278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
    334, 260, 334, 584,
];
const ANCHO_HELVETICA_BOLD: [u32; 95] = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
    333, 333, 584, 584, 584, 611, 975,
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    333, 278, 333, 584, 556, 333,
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
    389, 280, 389, 584,
];

/// Anchura en mm de un texto en Helvetica (normal o negrita) al tamaño dado,
/// usando las tablas AFM anteriores. Los caracteres fuera de ASCII imprimible
/// (acentos, €, —…) no están tabulados — se usa 556/1000 (el ancho de un
/// dígito) como estimación razonable, ya que solo aparecen en texto envuelto
/// donde no hace falta precisión de píxel.
fn ancho_aproximado_mm(texto: &str, tamano_pt: f32, negrita: bool) -> f32 {
    let tabla = if negrita { &ANCHO_HELVETICA_BOLD } else { &ANCHO_HELVETICA };
    let em_total: f32 = texto.chars().map(|c| {
        let i = c as u32;
        if (32..=126).contains(&i) { tabla[(i - 32) as usize] as f32 } else { 556.0 }
    }).sum::<f32>() / 1000.0;
    em_total * tamano_pt * 0.3528
}

fn no_vacio(s: &Option<String>) -> Option<String> {
    s.as_ref().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

/// Reparte un texto en líneas de como máximo `ancho_max_mm`, hasta un
/// máximo de 3 (si no cabe, la última se recorta con "…") — así el concepto
/// de una línea de factura nunca se solapa con las columnas de importes.
fn truncar_texto(texto: &str, ancho_max_mm: f32, tamano_pt: f32) -> String {
    if ancho_aproximado_mm(texto, tamano_pt, false) <= ancho_max_mm {
        return texto.to_string();
    }
    let mut s = texto.to_string();
    while ancho_aproximado_mm(&format!("{s}…"), tamano_pt, false) > ancho_max_mm && !s.is_empty() {
        s.pop();
    }
    format!("{s}…")
}

fn envolver_texto(texto: &str, ancho_max_mm: f32, tamano_pt: f32) -> Vec<String> {
    let mut lineas: Vec<String> = Vec::new();
    let mut actual = String::new();
    for palabra in texto.split_whitespace() {
        let candidata = if actual.is_empty() { palabra.to_string() } else { format!("{actual} {palabra}") };
        if actual.is_empty() || ancho_aproximado_mm(&candidata, tamano_pt, false) <= ancho_max_mm {
            actual = candidata;
        } else {
            lineas.push(actual);
            actual = palabra.to_string();
        }
    }
    if !actual.is_empty() {
        lineas.push(actual);
    }
    if lineas.is_empty() {
        lineas.push(String::new());
    }
    if lineas.len() > 3 {
        lineas.truncate(3);
        if let Some(ultima) = lineas.last_mut() {
            while ancho_aproximado_mm(ultima, tamano_pt, false) > ancho_max_mm && ultima.chars().count() > 1 {
                ultima.pop();
            }
            ultima.push('…');
        }
    }
    lineas
}

/// Quita espacios, puntos y guiones del NIF/CIF y lo pasa a mayúsculas.
fn clean_nif(s: &str) -> String {
    s.chars()
        .filter(|c| !matches!(c, ' ' | '.' | '-'))
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// DNI (8 dígitos + letra) → NN.NNN.NNN-L; el resto, sin cambios salvo limpiar.
fn formatear_nif(s: &str) -> String {
    let c = clean_nif(s);
    if c.len() == 9 {
        let (nums, letra) = c.split_at(8);
        if nums.chars().all(|ch| ch.is_ascii_digit()) && letra.chars().all(|ch| ch.is_ascii_alphabetic()) {
            return format!("{}.{}.{}-{}", &nums[..2], &nums[2..5], &nums[5..8], letra);
        }
    }
    c
}

/// "ES7620770024003102575766" → "ES76 2077 0024 0031 0257 5766" — en grupos
/// de 4 para que se pueda leer y copiar sin errores.
fn formatear_iban(iban: &str) -> String {
    let limpio: String = iban.chars().filter(|c| !c.is_whitespace()).collect();
    limpio
        .chars()
        .collect::<Vec<_>>()
        .chunks(4)
        .map(|grupo| grupo.iter().collect::<String>())
        .collect::<Vec<_>>()
        .join(" ")
}

/// Escribe "etiqueta" a la izquierda y "valor" alineado a la derecha del
/// margen de 195mm — así Base/IVA/Retención/Total quedan en una misma
/// columna aunque las etiquetas tengan longitudes distintas.
fn fila_resumen(layer: &PdfLayerReference, etiqueta: &str, valor: &str, tamano_pt: f32, x_etiqueta: f32, y: f32, font: &IndirectFontRef, negrita: bool) {
    layer.use_text(etiqueta, tamano_pt, Mm(x_etiqueta), Mm(y), font);
    let x_valor = 195.0 - ancho_aproximado_mm(valor, tamano_pt, negrita);
    layer.use_text(valor, tamano_pt, Mm(x_valor), Mm(y), font);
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
        layer.use_text(format!("NIF: {}", formatear_nif(&nif)), 10.0, Mm(left), Mm(y), font);
        y -= 5.0;
    }
    y
}

pub fn generar_pdf_factura(conn: &Connection, factura_id: i64, carpeta_base: &Path) -> Result<PathBuf, AppError> {
    let (codigo, numero_completo, fecha_emision, periodo_desde, periodo_hasta,
         base_total, cuota_iva_total, retencion_total, total, titular_codigo, hash_registro, tipo_documento_fiscal): (
        String, Option<String>, Option<String>, Option<String>, Option<String>,
        i64, i64, i64, i64, String, Option<String>, String,
    ) = conn.query_row(
        "SELECT f.codigo, f.numero_completo, f.fecha_emision, f.periodo_desde, f.periodo_hasta,
                f.base_total, f.cuota_iva_total, f.retencion_total, f.total, t.codigo, f.hash_registro,
                COALESCE((SELECT c.tipo_documento_fiscal FROM contrato c WHERE c.id = f.contrato_id), 'recibo')
         FROM factura f JOIN titular t ON t.id = f.titular_id
         WHERE f.id = ?1",
        params![factura_id],
        |row| Ok((
            row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?,
            row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?, row.get(10)?, row.get(11)?,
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
    // arrendatario. El inmueble arrendado, cuando difiere, ya queda identificado en el
    // concepto de la línea (ver `descripcion_alquiler`), así que no se repite aquí.
    let destinatario: Entidad = {
        let nombre = arrendatario.as_ref().map(|a| a.0.clone()).unwrap_or_else(|| "—".into());
        let nif = arrendatario.as_ref().and_then(|a| a.5.clone());
        let (direccion, cp, municipio, provincia) = if es_vivienda {
            inmueble.as_ref()
                .map(|i| (i.0.clone(), i.1.clone(), i.2.clone(), i.3.clone()))
                .unwrap_or((None, None, None, None))
        } else {
            arrendatario.as_ref()
                .map(|a| (a.1.clone(), a.2.clone(), a.3.clone(), a.4.clone()))
                .unwrap_or((None, None, None, None))
        };
        Entidad { nombre, direccion, cp, municipio, provincia, nif }
    };

    let mut stmt = conn.prepare(
        "SELECT concepto, descripcion, base, tipo_iva, cuota_iva, tipo_retencion
         FROM factura_linea WHERE factura_id = ?1 ORDER BY orden",
    )?;
    let lineas: Vec<(String, Option<String>, i64, i64, i64, i64)> = stmt
        .query_map(params![factura_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    // Porcentaje de retención a mostrar junto a la etiqueta — se asume el
    // mismo para todas las líneas (una factura corresponde a un contrato, y
    // el contrato fija una única retención), así que basta con el de la primera.
    let tipo_retencion_pct = lineas.first().map(|l| l.5 as f64 / 100.0).unwrap_or(0.0);

    let (doc, page1, layer1) = PdfDocument::new("Factura", Mm(210.0), Mm(297.0), "Capa 1");
    let layer = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let mut y: f32 = 275.0;

    let titulo = if tipo_documento_fiscal == "factura" { "FACTURA" } else { "RECIBO" };
    layer.use_text(titulo, 20.0, Mm(left), Mm(y), &font_bold);
    let texto_num = numero_completo.clone().unwrap_or_else(|| codigo.clone());
    let x_num = 195.0 - ancho_aproximado_mm(&texto_num, 14.0, true);
    layer.use_text(texto_num, 14.0, Mm(x_num), Mm(y + 2.0), &font_bold);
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
    y -= 6.0;

    // Borde derecho de cada columna de importes — el de "Total línea" coincide
    // con el margen de 195mm que usa también el resumen, para que el total de
    // cada línea y el TOTAL final queden en la misma columna visual.
    let x_base_right = left + 137.0;
    let x_iva_right = left + 157.0;
    let x_totallinea_right = 195.0;

    layer.use_text("Concepto", 10.0, Mm(left), Mm(y), &font_bold);
    layer.use_text("Base", 10.0, Mm(x_base_right - ancho_aproximado_mm("Base", 10.0, true)), Mm(y), &font_bold);
    layer.use_text("IVA", 10.0, Mm(x_iva_right - ancho_aproximado_mm("IVA", 10.0, true)), Mm(y), &font_bold);
    layer.use_text("Total línea", 10.0, Mm(x_totallinea_right - ancho_aproximado_mm("Total línea", 10.0, true)), Mm(y), &font_bold);
    y -= 2.0;
    layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;

    // Ancho del concepto limitado a lo que cabe antes de la columna "Base"
    // (left+110), dejando un margen de ~3mm para que nunca se solapen.
    let ancho_concepto_mm = 92.0;
    let alto_linea_concepto = 4.6;
    for (concepto, descripcion, base, tipo_iva, cuota_iva, _tipo_retencion) in &lineas {
        let texto = descripcion.clone().unwrap_or_else(|| concepto.clone());
        let lineas_texto = envolver_texto(&texto, ancho_concepto_mm, 10.0);
        for (i, linea_texto) in lineas_texto.iter().enumerate() {
            layer.use_text(linea_texto, 10.0, Mm(left), Mm(y - i as f32 * alto_linea_concepto), &font);
        }
        let texto_base = eur(*base);
        let texto_iva = format!("{:.0}%", *tipo_iva as f64 / 100.0);
        let texto_total_linea = eur(base + cuota_iva);
        layer.use_text(&texto_base, 10.0, Mm(x_base_right - ancho_aproximado_mm(&texto_base, 10.0, false)), Mm(y), &font);
        layer.use_text(&texto_iva, 10.0, Mm(x_iva_right - ancho_aproximado_mm(&texto_iva, 10.0, false)), Mm(y), &font);
        layer.use_text(&texto_total_linea, 10.0, Mm(x_totallinea_right - ancho_aproximado_mm(&texto_total_linea, 10.0, false)), Mm(y), &font);
        y -= lineas_texto.len() as f32 * alto_linea_concepto + 1.4;
    }

    y -= 4.0;
    fila_resumen(&layer, "Base imponible:", &eur(base_total), 10.0, left + 110.0, y, &font, false);
    y -= 5.0;
    fila_resumen(&layer, "Cuota IVA:", &eur(cuota_iva_total), 10.0, left + 110.0, y, &font, false);
    y -= 5.0;
    if retencion_total != 0 {
        let etiqueta_retencion = format!("Retención ({:.0}%):", tipo_retencion_pct);
        fila_resumen(&layer, &etiqueta_retencion, &format!("-{}", eur(retencion_total)), 10.0, left + 110.0, y, &font, false);
        y -= 5.0;
    }
    y -= 2.0;
    fila_resumen(&layer, "TOTAL:", &eur(total), 13.0, left + 110.0, y, &font_bold, true);

    // IBAN y huella, fijos cerca del pie de página (el IBAN justo encima del hash).
    if let Some(iban) = &iban {
        layer.use_text(format!("Forma de pago — IBAN: {}", formatear_iban(iban)), 9.0, Mm(left), Mm(16.0), &font);
    }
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

/// Ayuda para construir PDFs de varias páginas con `printpdf`: si queda menos
/// de `min_y` de espacio antes del pie, añade una página nueva y resetea `y`.
struct PaginadorPdf {
    doc:   PdfDocumentReference,
    layer: PdfLayerReference,
    top:   f32,
}

impl PaginadorPdf {
    fn nueva_pagina(doc: &PdfDocumentReference) -> PdfLayerReference {
        let (page, layer) = doc.add_page(Mm(210.0), Mm(297.0), "Capa 1");
        doc.get_page(page).get_layer(layer)
    }

    fn asegurar_espacio(&mut self, y: &mut f32, min_y: f32) {
        if *y < min_y {
            self.layer = Self::nueva_pagina(&self.doc);
            *y = self.top;
        }
    }
}

/// PDF del informe de facturación: resumen global + desglose por inmueble y
/// por arrendatario. Pensado para listas que no caben en una sola página
/// (a diferencia de `generar_pdf_factura`, que asume una página).
pub fn generar_pdf_informe_facturacion(
    informe: &crate::commands::informes::InformeFacturacion,
    titular_nombre: Option<&str>,
    desde: Option<&str>,
    hasta: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Informe de facturación", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Informe de facturación", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    if let Some(nombre) = titular_nombre {
        pag.layer.use_text(format!("Titular: {}", nombre), 11.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    } else {
        pag.layer.use_text("Todos los titulares", 11.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }
    let periodo = match (desde, hasta) {
        (Some(d), Some(h)) => format!("Período: {} – {}", formatear_fecha(d), formatear_fecha(h)),
        (Some(d), None)    => format!("Período: desde {}", formatear_fecha(d)),
        (None, Some(h))    => format!("Período: hasta {}", formatear_fecha(h)),
        (None, None)       => "Período: todo el histórico".to_string(),
    };
    pag.layer.use_text(periodo, 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    pag.layer.use_text("Resumen", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 7.0;
    pag.layer.use_text(format!("Facturas incluidas: {}", informe.resumen.num_facturas), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total facturado: {}", eur(informe.resumen.total_facturado)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total cobrado: {}", eur(informe.resumen.total_cobrado)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total pendiente: {}", eur(informe.resumen.total_pendiente)), 10.0, Mm(left), Mm(y), &font);
    y -= 12.0;

    pag.layer.use_text("Desglose por inmueble", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Inmueble", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Nº", 9.0, Mm(left + 95.0), Mm(y), &font_bold);
    pag.layer.use_text("Facturado", 9.0, Mm(left + 115.0), Mm(y), &font_bold);
    pag.layer.use_text("Cobrado", 9.0, Mm(left + 145.0), Mm(y), &font_bold);
    pag.layer.use_text("Pendiente", 9.0, Mm(left + 170.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.por_inmueble {
        pag.asegurar_espacio(&mut y, 25.0);
        let etiqueta = fila.direccion.clone().unwrap_or_else(|| fila.codigo.clone());
        let etiqueta = if etiqueta.chars().count() > 42 { format!("{}…", etiqueta.chars().take(41).collect::<String>()) } else { etiqueta };
        pag.layer.use_text(format!("{} ({})", etiqueta, fila.codigo), 9.0, Mm(left), Mm(y), &font);
        pag.layer.use_text(fila.num_facturas.to_string(), 9.0, Mm(left + 95.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.facturado), 9.0, Mm(left + 115.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.cobrado), 9.0, Mm(left + 145.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.pendiente), 9.0, Mm(left + 170.0), Mm(y), &font);
        y -= 5.5;
    }
    y -= 8.0;

    pag.asegurar_espacio(&mut y, 35.0);
    pag.layer.use_text("Desglose por arrendatario", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Arrendatario", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Nº", 9.0, Mm(left + 95.0), Mm(y), &font_bold);
    pag.layer.use_text("Facturado", 9.0, Mm(left + 115.0), Mm(y), &font_bold);
    pag.layer.use_text("Cobrado", 9.0, Mm(left + 145.0), Mm(y), &font_bold);
    pag.layer.use_text("Pendiente", 9.0, Mm(left + 170.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.por_arrendatario {
        pag.asegurar_espacio(&mut y, 25.0);
        let nombre = if fila.nombre.chars().count() > 50 { format!("{}…", fila.nombre.chars().take(49).collect::<String>()) } else { fila.nombre.clone() };
        pag.layer.use_text(nombre, 9.0, Mm(left), Mm(y), &font);
        pag.layer.use_text(fila.num_facturas.to_string(), 9.0, Mm(left + 95.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.facturado), 9.0, Mm(left + 115.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.cobrado), 9.0, Mm(left + 145.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.pendiente), 9.0, Mm(left + 170.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("resumen_facturacion_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del informe de gastos por categoría: resumen global + desglose por
/// categoría (puede tener muchas filas si hay muchas categorías activas).
pub fn generar_pdf_informe_gastos(
    informe: &crate::commands::informes::InformeGastos,
    titular_nombre: Option<&str>,
    desde: Option<&str>,
    hasta: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Gastos por categoría", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Gastos por categoría", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    let periodo = match (desde, hasta) {
        (Some(d), Some(h)) => format!("Período: {} – {}", formatear_fecha(d), formatear_fecha(h)),
        (Some(d), None)    => format!("Período: desde {}", formatear_fecha(d)),
        (None, Some(h))    => format!("Período: hasta {}", formatear_fecha(h)),
        (None, None)       => "Período: todo el histórico".to_string(),
    };
    pag.layer.use_text(periodo, 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    pag.layer.use_text("Resumen", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 7.0;
    pag.layer.use_text(format!("Gastos incluidos: {}", informe.resumen.num_gastos), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total gastado: {}", eur(informe.resumen.total_gastado)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total pagado: {}", eur(informe.resumen.total_pagado)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Total pendiente: {}", eur(informe.resumen.total_pendiente)), 10.0, Mm(left), Mm(y), &font);
    y -= 12.0;

    pag.layer.use_text("Desglose por categoría", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Categoría", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Nº", 9.0, Mm(left + 95.0), Mm(y), &font_bold);
    pag.layer.use_text("Total", 9.0, Mm(left + 115.0), Mm(y), &font_bold);
    pag.layer.use_text("Pagado", 9.0, Mm(left + 145.0), Mm(y), &font_bold);
    pag.layer.use_text("Pendiente", 9.0, Mm(left + 170.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.por_categoria {
        pag.asegurar_espacio(&mut y, 20.0);
        let nombre = if fila.nombre.chars().count() > 42 { format!("{}…", fila.nombre.chars().take(41).collect::<String>()) } else { fila.nombre.clone() };
        pag.layer.use_text(nombre, 9.0, Mm(left), Mm(y), &font);
        pag.layer.use_text(fila.num_gastos.to_string(), 9.0, Mm(left + 95.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.total), 9.0, Mm(left + 115.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.pagado), 9.0, Mm(left + 145.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.pendiente), 9.0, Mm(left + 170.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("gastos_categoria_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del informe de rendimientos (IRPF): ingresos íntegros y gastos
/// deducibles por inmueble, con el aviso de que es solo una base orientativa
/// (no aplica reducciones legales ni amortización) bien visible.
pub fn generar_pdf_informe_irpf(
    informe: &crate::commands::informes::InformeIrpf,
    titular_nombre: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Informe de rendimientos (IRPF)", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;
    let font_oblique = doc.add_builtin_font(BuiltinFont::HelveticaOblique).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Informe de rendimientos (IRPF)", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(format!("Ejercicio {}", informe.anio), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 9.0;

    // Aviso legal — intencionadamente antes que ninguna cifra.
    for linea in [
        "Esta es una BASE ORIENTATIVA, no una declaración lista para presentar.",
        "No incluye reducciones legales (p. ej. vivienda habitual, art. 23 LIRPF),",
        "amortización del inmueble ni el límite de gastos de financiación.",
        "Revísalo con tu asesor fiscal antes de usarlo en la declaración.",
    ] {
        pag.layer.use_text(linea, 9.0, Mm(left), Mm(y), &font_oblique);
        y -= 4.5;
    }
    y -= 8.0;

    pag.layer.use_text("Resumen", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 7.0;
    pag.layer.use_text(format!("Ingresos íntegros: {}", eur(informe.resumen.total_ingresos)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Gastos deducibles (imputados a inmueble): {}", eur(informe.resumen.total_gastos)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Rendimiento neto previo: {}", eur(informe.resumen.total_rendimiento)), 11.0, Mm(left), Mm(y), &font_bold);
    y -= 6.0;
    pag.layer.use_text(format!("Retenciones soportadas (a cuenta del IRPF): {}", eur(informe.resumen.retenciones_soportadas)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    if informe.resumen.gastos_sin_inmueble != 0 {
        pag.layer.use_text(format!("Gastos sin inmueble asignado (no incluidos arriba): {}", eur(informe.resumen.gastos_sin_inmueble)), 10.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }
    y -= 6.0;

    pag.layer.use_text("Desglose por inmueble", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Inmueble", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Ingresos", 9.0, Mm(left + 100.0), Mm(y), &font_bold);
    pag.layer.use_text("Gastos", 9.0, Mm(left + 135.0), Mm(y), &font_bold);
    pag.layer.use_text("Rendim. previo", 9.0, Mm(left + 165.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.por_inmueble {
        pag.asegurar_espacio(&mut y, 25.0);
        let etiqueta = fila.direccion.clone().unwrap_or_else(|| fila.codigo.clone());
        let etiqueta = if etiqueta.chars().count() > 46 { format!("{}…", etiqueta.chars().take(45).collect::<String>()) } else { etiqueta };
        pag.layer.use_text(format!("{} ({})", etiqueta, fila.codigo), 9.0, Mm(left), Mm(y), &font);
        pag.layer.use_text(eur(fila.ingresos_integros), 9.0, Mm(left + 100.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.gastos_deducibles), 9.0, Mm(left + 135.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.rendimiento_neto_previo), 9.0, Mm(left + 165.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("irpf_{}_{}.pdf", informe.anio, sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del informe de ocupación y disponibilidad: tasa de ocupación, días
/// vacíos y rentabilidad neta anualizada sobre el precio de adquisición,
/// por inmueble.
pub fn generar_pdf_informe_ocupacion(
    informe: &crate::commands::informes::InformeOcupacion,
    titular_nombre: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Ocupación y disponibilidad", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Ocupación y disponibilidad", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(
        format!("Período: {} – {}", formatear_fecha(&informe.desde), formatear_fecha(&informe.hasta)),
        11.0, Mm(left), Mm(y), &font,
    );
    y -= 10.0;

    pag.layer.use_text("Resumen", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 7.0;
    pag.layer.use_text(format!("Días del período: {}", informe.resumen.dias_periodo), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Tasa de ocupación media: {:.1}%", informe.resumen.tasa_ocupacion_media), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Ingresos: {}", eur(informe.resumen.total_ingresos)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    pag.layer.use_text(format!("Gastos: {}", eur(informe.resumen.total_gastos)), 10.0, Mm(left), Mm(y), &font);
    y -= 12.0;

    pag.layer.use_text("Desglose por inmueble", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Inmueble", 8.5, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Ocupación", 8.5, Mm(left + 78.0), Mm(y), &font_bold);
    pag.layer.use_text("Días vacíos", 8.5, Mm(left + 102.0), Mm(y), &font_bold);
    pag.layer.use_text("Ingresos", 8.5, Mm(left + 128.0), Mm(y), &font_bold);
    pag.layer.use_text("Gastos", 8.5, Mm(left + 153.0), Mm(y), &font_bold);
    pag.layer.use_text("Rent. neta/año", 8.5, Mm(left + 175.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.por_inmueble {
        pag.asegurar_espacio(&mut y, 20.0);
        let etiqueta = fila.direccion.clone().unwrap_or_else(|| fila.codigo.clone());
        let etiqueta = if etiqueta.chars().count() > 30 { format!("{}…", etiqueta.chars().take(29).collect::<String>()) } else { etiqueta };
        pag.layer.use_text(format!("{} ({})", etiqueta, fila.codigo), 8.5, Mm(left), Mm(y), &font);
        pag.layer.use_text(format!("{:.0}%", fila.tasa_ocupacion), 8.5, Mm(left + 78.0), Mm(y), &font);
        pag.layer.use_text(fila.dias_vacios.to_string(), 8.5, Mm(left + 102.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.ingresos), 8.5, Mm(left + 128.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.gastos), 8.5, Mm(left + 153.0), Mm(y), &font);
        let rent = fila.rentabilidad_neta_anual.map(|r| format!("{:.1}%", r)).unwrap_or_else(|| "—".to_string());
        pag.layer.use_text(rent, 8.5, Mm(left + 175.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("ocupacion_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del historial de revisiones de renta confirmadas, con el importe
/// anterior y la variación en % frente a cada nueva renta.
pub fn generar_pdf_informe_revisiones(
    informe: &crate::commands::informes::InformeRevisiones,
    titular_nombre: Option<&str>,
    desde: Option<&str>,
    hasta: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Revisiones de renta", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Revisiones de renta", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    let periodo = match (desde, hasta) {
        (Some(d), Some(h)) => format!("Período: {} – {}", formatear_fecha(d), formatear_fecha(h)),
        (Some(d), None)    => format!("Período: desde {}", formatear_fecha(d)),
        (None, Some(h))    => format!("Período: hasta {}", formatear_fecha(h)),
        (None, None)       => "Período: todo el histórico".to_string(),
    };
    pag.layer.use_text(periodo, 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    pag.layer.use_text("Resumen", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 7.0;
    pag.layer.use_text(format!("Revisiones confirmadas: {}", informe.resumen.num_revisiones), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    if let Some(pct) = informe.resumen.variacion_media_pct {
        pag.layer.use_text(format!("Variación media: {:.1}%", pct), 10.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }
    y -= 6.0;

    pag.layer.use_text("Historial", 13.0, Mm(left), Mm(y), &font_bold);
    y -= 8.0;
    pag.layer.use_text("Fecha", 8.5, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Contrato / inmueble", 8.5, Mm(left + 22.0), Mm(y), &font_bold);
    pag.layer.use_text("Índice", 8.5, Mm(left + 90.0), Mm(y), &font_bold);
    pag.layer.use_text("Anterior", 8.5, Mm(left + 120.0), Mm(y), &font_bold);
    pag.layer.use_text("Nuevo", 8.5, Mm(left + 148.0), Mm(y), &font_bold);
    pag.layer.use_text("Var.", 8.5, Mm(left + 172.0), Mm(y), &font_bold);
    y -= 5.0;
    for fila in &informe.revisiones {
        pag.asegurar_espacio(&mut y, 20.0);
        pag.layer.use_text(formatear_fecha(&fila.fecha_efecto), 8.5, Mm(left), Mm(y), &font);
        let etiqueta = fila.inmueble_direccion.clone().unwrap_or_else(|| fila.contrato_codigo.clone());
        let etiqueta = if etiqueta.chars().count() > 26 { format!("{}…", etiqueta.chars().take(25).collect::<String>()) } else { etiqueta };
        pag.layer.use_text(format!("{} ({})", etiqueta, fila.contrato_codigo), 8.5, Mm(left + 22.0), Mm(y), &font);
        pag.layer.use_text(fila.indice_referencia.clone().unwrap_or_else(|| "—".to_string()), 8.5, Mm(left + 90.0), Mm(y), &font);
        pag.layer.use_text(fila.importe_anterior.map(eur).unwrap_or_else(|| "—".to_string()), 8.5, Mm(left + 120.0), Mm(y), &font);
        pag.layer.use_text(eur(fila.importe_nuevo), 8.5, Mm(left + 148.0), Mm(y), &font);
        let var = fila.variacion_pct.map(|v| format!("{:+.1}%", v)).unwrap_or_else(|| "—".to_string());
        pag.layer.use_text(var, 8.5, Mm(left + 172.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("revisiones_renta_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

const NOMBRES_MES: [&str; 12] = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/// PDF del informe de flujo de caja mensual: cobros vs. pagos mes a mes con
/// saldo neto acumulado del ejercicio. Cabe siempre en una página (12 filas).
pub fn generar_pdf_flujo_caja(
    informe: &crate::commands::informes::FlujoCajaMensual,
    titular_nombre: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Flujo de caja mensual", Mm(210.0), Mm(297.0), "Capa 1");
    let layer = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let mut y: f32 = 275.0;

    layer.use_text("Flujo de caja mensual", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    layer.use_text(format!("Ejercicio {}", informe.anio), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    layer.use_text("Total cobrado", 10.0, Mm(left), Mm(y), &font_bold);
    layer.use_text(eur(informe.total_cobros), 10.0, Mm(left + 40.0), Mm(y), &font);
    layer.use_text("Total pagado", 10.0, Mm(left + 80.0), Mm(y), &font_bold);
    layer.use_text(eur(informe.total_pagos), 10.0, Mm(left + 115.0), Mm(y), &font);
    layer.use_text("Saldo neto", 10.0, Mm(left + 150.0), Mm(y), &font_bold);
    layer.use_text(eur(informe.total_neto), 10.0, Mm(left + 178.0), Mm(y), &font);
    y -= 12.0;

    layer.use_text("Mes", 9.0, Mm(left), Mm(y), &font_bold);
    layer.use_text("Cobros", 9.0, Mm(left + 50.0), Mm(y), &font_bold);
    layer.use_text("Pagos", 9.0, Mm(left + 85.0), Mm(y), &font_bold);
    layer.use_text("Neto", 9.0, Mm(left + 118.0), Mm(y), &font_bold);
    layer.use_text("Saldo acumulado", 9.0, Mm(left + 150.0), Mm(y), &font_bold);
    y -= 2.0;
    layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 6.0;

    for fila in &informe.meses {
        let nombre_mes = NOMBRES_MES[(fila.mes - 1).clamp(0, 11) as usize];
        layer.use_text(nombre_mes, 9.0, Mm(left), Mm(y), &font);
        layer.use_text(eur(fila.cobros), 9.0, Mm(left + 50.0), Mm(y), &font);
        layer.use_text(eur(fila.pagos), 9.0, Mm(left + 85.0), Mm(y), &font);
        layer.use_text(eur(fila.neto), 9.0, Mm(left + 118.0), Mm(y), &font);
        layer.use_text(eur(fila.saldo_acumulado), 9.0, Mm(left + 150.0), Mm(y), &font);
        y -= 6.5;
    }

    layer.use_text("Generado por GestProp", 8.0, Mm(left), Mm(12.0), &font);

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("flujo_caja_{}_{}.pdf", informe.anio, sello);
    let ruta = carpeta_base.join(nombre_archivo);
    doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del libro mayor de una cuenta: todos sus apuntes con el saldo
/// acumulado (Debe positivo, Haber negativo), paginado porque una cuenta
/// con mucho movimiento no cabe en una sola página.
pub fn generar_pdf_libro_mayor(
    codigo_cuenta: &str,
    nombre_cuenta: &str,
    items: &[crate::commands::contabilidad::ApunteExtractoItem],
    desde: Option<&str>,
    hasta: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Libro mayor", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Libro mayor", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(format!("{} — {}", codigo_cuenta, nombre_cuenta), 12.0, Mm(left), Mm(y), &font_bold);
    y -= 6.0;
    let periodo = match (desde, hasta) {
        (Some(d), Some(h)) => format!("Período: {} – {}", formatear_fecha(d), formatear_fecha(h)),
        (Some(d), None)    => format!("Período: desde {}", formatear_fecha(d)),
        (None, Some(h))    => format!("Período: hasta {}", formatear_fecha(h)),
        (None, None)       => "Período: todo el histórico".to_string(),
    };
    pag.layer.use_text(periodo, 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    // Columnas de importes alineadas a la derecha por su borde.
    // Separación mínima 25 mm entre columnas para que un número grande
    // (hasta "999.999,99 €" ≈ 19 mm, negativo ≈ 20 mm) no se superponga.
    let x_debe_right  = left + 130.0; // 145 mm desde el borde izquierdo
    let x_haber_right = left + 155.0; // 170 mm
    let x_saldo_right = 195.0;        // 195 mm (borde derecho)

    pag.layer.use_text("Fecha", 8.5, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Nº", 8.5, Mm(left + 22.0), Mm(y), &font_bold);
    pag.layer.use_text("Concepto", 8.5, Mm(left + 38.0), Mm(y), &font_bold);
    pag.layer.use_text("Debe", 8.5, Mm(x_debe_right - ancho_aproximado_mm("Debe", 8.5, true)), Mm(y), &font_bold);
    pag.layer.use_text("Haber", 8.5, Mm(x_haber_right - ancho_aproximado_mm("Haber", 8.5, true)), Mm(y), &font_bold);
    pag.layer.use_text("Saldo D/A", 8.5, Mm(x_saldo_right - ancho_aproximado_mm("Saldo D/A", 8.5, true)), Mm(y), &font_bold);
    y -= 5.0;

    let mut saldo = 0i64;
    let mut total_debe = 0i64;
    let mut total_haber = 0i64;
    for fila in items {
        pag.asegurar_espacio(&mut y, 20.0);
        saldo += fila.debe - fila.haber;
        total_debe += fila.debe;
        total_haber += fila.haber;

        pag.layer.use_text(formatear_fecha(&fila.fecha), 8.5, Mm(left), Mm(y), &font);
        let numero = fila.numero.map(|n| n.to_string()).unwrap_or_else(|| "—".to_string());
        pag.layer.use_text(numero, 8.5, Mm(left + 22.0), Mm(y), &font);
        let concepto = if fila.estado == "anulado" { format!("{} (anulado)", fila.concepto) } else { fila.concepto.clone() };
        let concepto = if concepto.chars().count() > 42 { format!("{}…", concepto.chars().take(41).collect::<String>()) } else { concepto };
        pag.layer.use_text(concepto, 8.5, Mm(left + 38.0), Mm(y), &font);
        if fila.debe > 0 {
            let texto = eur(fila.debe);
            pag.layer.use_text(&texto, 8.5, Mm(x_debe_right - ancho_aproximado_mm(&texto, 8.5, false)), Mm(y), &font);
        }
        if fila.haber > 0 {
            let texto = eur(fila.haber);
            pag.layer.use_text(&texto, 8.5, Mm(x_haber_right - ancho_aproximado_mm(&texto, 8.5, false)), Mm(y), &font);
        }
        let doa = if saldo > 0 { " D" } else if saldo < 0 { " A" } else { "" };
        let texto_saldo = format!("{}{}", eur(saldo.unsigned_abs() as i64), doa);
        pag.layer.use_text(&texto_saldo, 8.5, Mm(x_saldo_right - ancho_aproximado_mm(&texto_saldo, 8.5, false)), Mm(y), &font);
        y -= 5.5;
    }

    pag.asegurar_espacio(&mut y, 20.0);
    y -= 2.0;
    pag.layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left + 103.0), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;
    let texto_td = eur(total_debe);
    let texto_th = eur(total_haber);
    let doa_total = if saldo > 0 { " D" } else if saldo < 0 { " A" } else { "" };
    let texto_s  = format!("{}{}", eur(saldo.unsigned_abs() as i64), doa_total);
    pag.layer.use_text("Totales", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text(&texto_td, 9.0, Mm(x_debe_right - ancho_aproximado_mm(&texto_td, 9.0, true)), Mm(y), &font_bold);
    pag.layer.use_text(&texto_th, 9.0, Mm(x_haber_right - ancho_aproximado_mm(&texto_th, 9.0, true)), Mm(y), &font_bold);
    pag.layer.use_text(&texto_s, 9.0, Mm(x_saldo_right - ancho_aproximado_mm(&texto_s, 9.0, true)), Mm(y), &font_bold);

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("libro_mayor_{}_{}.pdf", sanear(codigo_cuenta), sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

fn origen_label(origen: &str) -> &'static str {
    match origen {
        "manual"  => "Manual",
        "factura" => "Factura",
        "gasto"   => "Gasto",
        "cobro"   => "Cobro",
        "pago"    => "Pago",
        "reversa" => "Reversa",
        _         => "—",
    }
}

fn estado_label(estado: &str) -> &'static str {
    match estado {
        "borrador"   => "Borrador",
        "confirmado" => "Confirmado",
        "anulado"    => "Anulado",
        _            => "—",
    }
}

fn rol_fiscal_label(rol: &str) -> &'static str {
    match rol {
        "iva_repercutido"      => "IVA repercutido (303)",
        "iva_soportado"        => "IVA soportado (303)",
        "retencion_practicada" => "Retención practicada (111)",
        "retencion_soportada"  => "Retención soportada (115)",
        _                      => "—",
    }
}

/// PDF del libro diario: un asiento por fila (fecha, nº, concepto, origen,
/// debe, haber, estado), con los mismos filtros aplicados en pantalla.
pub fn generar_pdf_libro_diario(
    items: &[crate::commands::contabilidad::AsientoConLineas],
    titular_nombre: Option<&str>,
    desde: Option<&str>,
    hasta: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Libro diario", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    // Encabezado
    pag.layer.use_text("Libro diario", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    let periodo = match (desde, hasta) {
        (Some(d), Some(h)) => format!("Período: {} – {}", formatear_fecha(d), formatear_fecha(h)),
        (Some(d), None)    => format!("Período: desde {}", formatear_fecha(d)),
        (None, Some(h))    => format!("Período: hasta {}", formatear_fecha(h)),
        (None, None)       => "Período: todo el histórico".to_string(),
    };
    pag.layer.use_text(periodo, 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    // Layout: Fecha | Nº | Cuenta/Concepto | Concepto línea | Debe | Haber
    // Columnas de importe con separación ≥25 mm para evitar solapamiento.
    let x_num          = left + 18.0; //  33 mm
    let x_cuenta       = left + 30.0; //  45 mm — concepto asiento y código de cuenta
    let x_linea        = left + 98.0; // 113 mm — concepto de línea y origen/estado
    let x_debe_right   = 168.0;       // derecho Debe  (55 mm desde x_linea)
    let x_haber_right  = 195.0;       // derecho Haber (27 mm desde Debe)

    // Cabecera de columnas
    pag.layer.use_text("Fecha",   8.5, Mm(left),    Mm(y), &font_bold);
    pag.layer.use_text("Nº",      8.5, Mm(x_num),   Mm(y), &font_bold);
    pag.layer.use_text("Cuenta",  8.5, Mm(x_cuenta),Mm(y), &font_bold);
    pag.layer.use_text("Concepto",8.5, Mm(x_linea), Mm(y), &font_bold);
    pag.layer.use_text("Debe",    8.5, Mm(x_debe_right  - ancho_aproximado_mm("Debe",  8.5, true)), Mm(y), &font_bold);
    pag.layer.use_text("Haber",   8.5, Mm(x_haber_right - ancho_aproximado_mm("Haber", 8.5, true)), Mm(y), &font_bold);
    y -= 1.5;
    pag.layer.add_line(Line {
        points: vec![(Point::new(Mm(left), Mm(y)), false), (Point::new(Mm(195.0), Mm(y)), false)],
        is_closed: false,
    });
    y -= 4.0;

    let mut total_debe = 0i64;
    let mut total_haber = 0i64;

    for a in items {
        // Calcular espacio necesario: cabecera (5mm) + apuntes (5mm cada uno)
        let espacio = (5.0 + a.apuntes.len() as f32 * 5.0).min(50.0);
        pag.asegurar_espacio(&mut y, espacio);

        total_debe  += a.total_debe;
        total_haber += a.total_haber;

        // — Fila cabecera del asiento (negrita) ——————————————————————————
        pag.layer.use_text(formatear_fecha(&a.fecha), 8.5, Mm(left), Mm(y), &font_bold);
        let numero = a.numero.map(|n| n.to_string()).unwrap_or_else(|| "—".to_string());
        pag.layer.use_text(&numero, 8.5, Mm(x_num), Mm(y), &font_bold);

        // Concepto del asiento (hasta la columna x_linea, truncado)
        let max_concepto_mm = x_linea - x_cuenta - 2.0;
        let concepto = truncar_texto(&a.concepto, max_concepto_mm, 8.5);
        pag.layer.use_text(&concepto, 8.5, Mm(x_cuenta), Mm(y), &font_bold);

        // Origen · Estado en la columna de concepto de línea
        let origen_estado = format!("{} · {}", origen_label(&a.origen), estado_label(&a.estado));
        let os = truncar_texto(&origen_estado, x_debe_right - x_linea - 22.0, 8.5);
        pag.layer.use_text(&os, 8.5, Mm(x_linea), Mm(y), &font);
        y -= 5.0;

        // — Filas de apunte ————————————————————————————————————————————
        for ap in &a.apuntes {
            pag.asegurar_espacio(&mut y, 5.0);

            // Código — nombre de cuenta (columna Cuenta)
            let cuenta_txt = format!("{} — {}", ap.cuenta_codigo, ap.cuenta_nombre);
            let cuenta = truncar_texto(&cuenta_txt, x_linea - x_cuenta - 2.0, 8.5);
            pag.layer.use_text(&cuenta, 8.5, Mm(x_cuenta), Mm(y), &font);

            // Concepto de línea
            if let Some(ref cl) = ap.concepto_linea {
                if !cl.is_empty() {
                    let cl_t = truncar_texto(cl, x_debe_right - x_linea - 22.0, 8.5);
                    pag.layer.use_text(&cl_t, 8.5, Mm(x_linea), Mm(y), &font);
                }
            }

            // Debe / Haber
            if ap.debe > 0 {
                let t = eur(ap.debe);
                pag.layer.use_text(&t, 8.5, Mm(x_debe_right - ancho_aproximado_mm(&t, 8.5, false)), Mm(y), &font);
            }
            if ap.haber > 0 {
                let t = eur(ap.haber);
                pag.layer.use_text(&t, 8.5, Mm(x_haber_right - ancho_aproximado_mm(&t, 8.5, false)), Mm(y), &font);
            }
            y -= 5.0;
        }

        // Separador fino entre asientos
        pag.layer.add_line(Line {
            points: vec![(Point::new(Mm(left), Mm(y + 1.5)), false), (Point::new(Mm(195.0), Mm(y + 1.5)), false)],
            is_closed: false,
        });
        y -= 2.0;
    }

    // Totales
    pag.asegurar_espacio(&mut y, 15.0);
    y -= 1.0;
    pag.layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left + 103.0), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;
    let texto_td = eur(total_debe);
    let texto_th = eur(total_haber);
    pag.layer.use_text("Totales", 9.0, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text(&texto_td, 9.0, Mm(x_debe_right  - ancho_aproximado_mm(&texto_td, 9.0, true)), Mm(y), &font_bold);
    pag.layer.use_text(&texto_th, 9.0, Mm(x_haber_right - ancho_aproximado_mm(&texto_th, 9.0, true)), Mm(y), &font_bold);

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("libro_diario_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF del plan de cuentas: cuentas en su orden jerárquico (igual que en
/// pantalla), indentando cada una bajo la cuenta cuyo código es su prefijo
/// más largo — sin depender de qué filas estén expandidas, se listan todas.
pub fn generar_pdf_plan_cuentas(
    items: &[crate::commands::contabilidad::CuentaContableItem],
    titular_nombre: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    struct Nodo<'a> {
        cuenta: &'a crate::commands::contabilidad::CuentaContableItem,
        hijos: Vec<usize>,
    }

    let mut ordenado: Vec<&crate::commands::contabilidad::CuentaContableItem> = items.iter().collect();
    ordenado.sort_by(|a, b| a.codigo.cmp(&b.codigo));

    let mut nodos: Vec<Nodo> = ordenado.iter().map(|c| Nodo { cuenta: c, hijos: Vec::new() }).collect();
    let mut raiz: Vec<usize> = Vec::new();
    for i in 0..nodos.len() {
        let codigo_i = nodos[i].cuenta.codigo.clone();
        let mut padre: Option<usize> = None;
        for j in 0..nodos.len() {
            if i == j { continue; }
            let codigo_j = &nodos[j].cuenta.codigo;
            if codigo_j.len() < codigo_i.len() && codigo_i.starts_with(codigo_j.as_str()) {
                if padre.is_none() || codigo_j.len() > nodos[padre.unwrap()].cuenta.codigo.len() {
                    padre = Some(j);
                }
            }
        }
        match padre {
            Some(p) => nodos[p].hijos.push(i),
            None => raiz.push(i),
        }
    }

    fn aplanar(nodos: &[Nodo], indices: &[usize], depth: i64, salida: &mut Vec<(usize, i64)>) {
        for &i in indices {
            salida.push((i, depth));
            if !nodos[i].hijos.is_empty() {
                let hijos = nodos[i].hijos.clone();
                aplanar(nodos, &hijos, depth + 1, salida);
            }
        }
    }
    let mut filas: Vec<(usize, i64)> = Vec::new();
    aplanar(&nodos, &raiz, 0, &mut filas);

    let (doc, page1, layer1) = PdfDocument::new("Plan de cuentas", Mm(210.0), Mm(297.0), "Capa 1");
    let layer1 = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let top: f32 = 275.0;
    let mut y: f32 = top;
    let mut pag = PaginadorPdf { doc, layer: layer1, top };

    pag.layer.use_text("Plan de cuentas", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    pag.layer.use_text(titular_nombre.unwrap_or("Todos los titulares"), 11.0, Mm(left), Mm(y), &font);
    y -= 10.0;

    pag.layer.use_text("Código", 8.5, Mm(left), Mm(y), &font_bold);
    pag.layer.use_text("Nombre", 8.5, Mm(left + 25.0), Mm(y), &font_bold);
    pag.layer.use_text("Naturaleza", 8.5, Mm(left + 95.0), Mm(y), &font_bold);
    pag.layer.use_text("Rol fiscal", 8.5, Mm(left + 125.0), Mm(y), &font_bold);
    pag.layer.use_text("Estado", 8.5, Mm(left + 170.0), Mm(y), &font_bold);
    y -= 5.0;

    for (i, depth) in &filas {
        pag.asegurar_espacio(&mut y, 20.0);
        let c = nodos[*i].cuenta;
        pag.layer.use_text(&c.codigo, 8.5, Mm(left), Mm(y), &font);
        let sangria = (*depth as f32) * 4.0;
        let nombre = if c.nombre.chars().count() > 28 { format!("{}…", c.nombre.chars().take(27).collect::<String>()) } else { c.nombre.clone() };
        pag.layer.use_text(nombre, 8.5, Mm(left + 25.0 + sangria), Mm(y), &font);
        pag.layer.use_text(if c.naturaleza == "deudora" { "Deudora" } else { "Acreedora" }, 8.5, Mm(left + 95.0), Mm(y), &font);
        pag.layer.use_text(c.rol_fiscal.as_deref().map(rol_fiscal_label).unwrap_or("—"), 8.5, Mm(left + 125.0), Mm(y), &font);
        pag.layer.use_text(if c.activa { "Activa" } else { "Archivada" }, 8.5, Mm(left + 170.0), Mm(y), &font);
        y -= 5.5;
    }

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("plan_cuentas_{}.pdf", sello);
    let ruta = carpeta_base.join(nombre_archivo);
    pag.doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}

/// PDF de un asiento concreto (manual o automático): cabecera + sus apuntes,
/// pensado como justificante de un único movimiento — siempre cabe en una página.
pub fn generar_pdf_asiento(
    detalle: &crate::commands::contabilidad::AsientoDetalle,
    titular_nombre: Option<&str>,
    carpeta_base: &Path,
) -> Result<PathBuf, AppError> {
    let (doc, page1, layer1) = PdfDocument::new("Asiento contable", Mm(210.0), Mm(297.0), "Capa 1");
    let layer = doc.get_page(page1).get_layer(layer1);
    let font = doc.add_builtin_font(BuiltinFont::Helvetica).map_err(mapear_error)?;
    let font_bold = doc.add_builtin_font(BuiltinFont::HelveticaBold).map_err(mapear_error)?;

    let left: f32 = 15.0;
    let mut y: f32 = 275.0;

    layer.use_text("Asiento contable", 18.0, Mm(left), Mm(y), &font_bold);
    y -= 9.0;
    layer.use_text(titular_nombre.unwrap_or("—"), 11.0, Mm(left), Mm(y), &font);
    y -= 7.0;

    let numero = detalle.numero.map(|n| format!("Nº {} / {}", n, detalle.ejercicio)).unwrap_or_else(|| "Sin número (borrador)".to_string());
    layer.use_text(numero, 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    layer.use_text(format!("Fecha: {}", formatear_fecha(&detalle.fecha)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    layer.use_text(format!("Origen: {}   Estado: {}", origen_label(&detalle.origen), estado_label(&detalle.estado)), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    layer.use_text(format!("Concepto: {}", detalle.concepto), 10.0, Mm(left), Mm(y), &font);
    y -= 6.0;
    if let Some(motivo) = &detalle.motivo_anulacion {
        layer.use_text(format!("Motivo de anulación: {}", motivo), 10.0, Mm(left), Mm(y), &font);
        y -= 6.0;
    }
    y -= 4.0;

    let x_debe_right = left + 140.0;
    let x_haber_right = 195.0;

    layer.use_text("Cuenta", 9.0, Mm(left), Mm(y), &font_bold);
    layer.use_text("Nombre", 9.0, Mm(left + 25.0), Mm(y), &font_bold);
    layer.use_text("Debe", 9.0, Mm(x_debe_right - ancho_aproximado_mm("Debe", 9.0, true)), Mm(y), &font_bold);
    layer.use_text("Haber", 9.0, Mm(x_haber_right - ancho_aproximado_mm("Haber", 9.0, true)), Mm(y), &font_bold);
    y -= 2.0;
    layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;

    let mut total_debe = 0i64;
    let mut total_haber = 0i64;
    for ap in &detalle.apuntes {
        total_debe += ap.debe;
        total_haber += ap.haber;
        layer.use_text(&ap.cuenta_codigo, 9.0, Mm(left), Mm(y), &font);
        let nombre = if ap.cuenta_nombre.chars().count() > 38 { format!("{}…", ap.cuenta_nombre.chars().take(37).collect::<String>()) } else { ap.cuenta_nombre.clone() };
        layer.use_text(nombre, 9.0, Mm(left + 25.0), Mm(y), &font);
        if ap.debe > 0 {
            let texto = eur(ap.debe);
            layer.use_text(&texto, 9.0, Mm(x_debe_right - ancho_aproximado_mm(&texto, 9.0, false)), Mm(y), &font);
        }
        if ap.haber > 0 {
            let texto = eur(ap.haber);
            layer.use_text(&texto, 9.0, Mm(x_haber_right - ancho_aproximado_mm(&texto, 9.0, false)), Mm(y), &font);
        }
        y -= 5.5;
        if let Some(c) = &ap.concepto_linea {
            layer.use_text(c, 8.0, Mm(left + 25.0), Mm(y), &font);
            y -= 5.0;
        }
    }

    y -= 1.0;
    layer.add_line(Line {
        points: vec![
            (Point::new(Mm(left + 100.0), Mm(y)), false),
            (Point::new(Mm(195.0), Mm(y)), false),
        ],
        is_closed: false,
    });
    y -= 5.0;
    let texto_td = eur(total_debe);
    let texto_th = eur(total_haber);
    layer.use_text("Totales", 9.0, Mm(left), Mm(y), &font_bold);
    layer.use_text(&texto_td, 9.0, Mm(x_debe_right - ancho_aproximado_mm(&texto_td, 9.0, true)), Mm(y), &font_bold);
    layer.use_text(&texto_th, 9.0, Mm(x_haber_right - ancho_aproximado_mm(&texto_th, 9.0, true)), Mm(y), &font_bold);

    std::fs::create_dir_all(carpeta_base)?;
    let sello = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let nombre_archivo = format!("asiento_{}_{}.pdf", detalle.id, sello);
    let ruta = carpeta_base.join(nombre_archivo);
    doc.save(&mut BufWriter::new(File::create(&ruta)?)).map_err(mapear_error)?;

    Ok(ruta)
}
