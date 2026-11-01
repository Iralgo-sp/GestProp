use lettre::{
    message::{Attachment, MultiPart, SinglePart},
    transport::smtp::authentication::Credentials,
    Message, SmtpTransport, Transport,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Serialize, Deserialize)]
pub struct ConfigEmail {
    pub smtp_host:        String,
    pub smtp_port:        String,
    pub smtp_usuario:     String,
    pub smtp_password:    String,
    pub smtp_seguridad:   String, // "tls" | "starttls" | "ninguna"
    pub nombre_remitente: String,
    pub email_remitente:  String,
}

fn leer_config(conn: &rusqlite::Connection) -> ConfigEmail {
    let get = |clave: &str| -> String {
        conn.query_row(
            "SELECT valor FROM configuracion WHERE clave = ?1",
            params![clave],
            |r| r.get::<_, String>(0),
        )
        .unwrap_or_default()
    };
    ConfigEmail {
        smtp_host:        get("email.smtp_host"),
        smtp_port:        get("email.smtp_port"),
        smtp_usuario:     get("email.smtp_usuario"),
        smtp_password:    get("email.smtp_password"),
        smtp_seguridad:   get("email.smtp_seguridad"),
        nombre_remitente: get("email.nombre_remitente"),
        email_remitente:  get("email.email_remitente"),
    }
}

fn construir_transport(cfg: &ConfigEmail) -> Result<SmtpTransport, AppError> {
    let port: u16 = cfg.smtp_port.parse().unwrap_or(587);
    let creds = Credentials::new(cfg.smtp_usuario.clone(), cfg.smtp_password.clone());
    let transport = match cfg.smtp_seguridad.as_str() {
        "tls" => SmtpTransport::relay(&cfg.smtp_host)
            .map_err(|e| AppError { codigo: "SMTP_CONN".into(), mensaje: e.to_string() })?
            .credentials(creds)
            .port(port)
            .build(),
        "starttls" => SmtpTransport::starttls_relay(&cfg.smtp_host)
            .map_err(|e| AppError { codigo: "SMTP_CONN".into(), mensaje: e.to_string() })?
            .credentials(creds)
            .port(port)
            .build(),
        _ => SmtpTransport::builder_dangerous(&cfg.smtp_host)
            .credentials(creds)
            .port(port)
            .build(),
    };
    Ok(transport)
}

#[tauri::command]
pub fn obtener_config_email(state: State<DbState>) -> Result<ConfigEmail, AppError> {
    let conn = state.0.lock().unwrap();
    Ok(leer_config(&conn))
}

#[tauri::command]
pub fn guardar_config_email(config: ConfigEmail, state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap();
    let campos = [
        ("email.smtp_host",        config.smtp_host.as_str()),
        ("email.smtp_port",        config.smtp_port.as_str()),
        ("email.smtp_usuario",     config.smtp_usuario.as_str()),
        ("email.smtp_password",    config.smtp_password.as_str()),
        ("email.smtp_seguridad",   config.smtp_seguridad.as_str()),
        ("email.nombre_remitente", config.nombre_remitente.as_str()),
        ("email.email_remitente",  config.email_remitente.as_str()),
    ];
    for (k, v) in campos {
        conn.execute(
            "INSERT INTO configuracion (clave, valor) VALUES (?1, ?2)
             ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
            params![k, v],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn probar_config_email(state: State<DbState>) -> Result<String, AppError> {
    let cfg = {
        let conn = state.0.lock().unwrap();
        leer_config(&conn)
    };
    if cfg.smtp_host.is_empty() {
        return Err(AppError {
            codigo: "CONFIG_EMAIL".into(),
            mensaje: "No hay servidor SMTP configurado. Rellena los datos de conexión.".into(),
        });
    }
    let transport = construir_transport(&cfg)?;
    let ok = transport
        .test_connection()
        .map_err(|e| AppError { codigo: "SMTP_TEST".into(), mensaje: format!("No se pudo conectar: {}", e) })?;
    if ok {
        Ok(format!("Conexión con {} establecida correctamente.", cfg.smtp_host))
    } else {
        Err(AppError { codigo: "SMTP_TEST".into(), mensaje: "La prueba de conexión no tuvo éxito.".into() })
    }
}

#[tauri::command]
pub fn enviar_factura_email(factura_id: i64, state: State<DbState>) -> Result<String, AppError> {
    // Fase 1: recopilar datos — se libera el lock antes del envío SMTP
    let (cfg, numero_completo, pdf_path, email_destino) = {
        let conn = state.0.lock().unwrap();
        let cfg = leer_config(&conn);

        let (numero_completo, pdf_ruta): (Option<String>, Option<String>) = conn
            .query_row(
                "SELECT numero_completo, pdf_ruta FROM factura WHERE id = ?1",
                params![factura_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| AppError { codigo: "NOT_FOUND".into(), mensaje: "Factura no encontrada.".into() })?;

        let email_destino: Option<String> = conn
            .query_row(
                "SELECT COALESCE(NULLIF(a.email_facturacion, ''), NULLIF(a.email, ''))
                 FROM factura_destinatario fd
                 JOIN arrendatario a ON a.id = fd.arrendatario_id
                 WHERE fd.factura_id = ?1",
                params![factura_id],
                |r| r.get(0),
            )
            .ok()
            .flatten();

        let pdf_path = pdf_ruta.ok_or_else(|| AppError {
            codigo: "SIN_PDF".into(),
            mensaje: "La factura no tiene PDF. Emítela antes de enviarla por email.".into(),
        })?;
        let email_destino = email_destino
            .filter(|e| !e.is_empty())
            .ok_or_else(|| AppError {
                codigo: "SIN_EMAIL".into(),
                mensaje: "El arrendatario no tiene email registrado. Añádelo en su ficha.".into(),
            })?;

        (cfg, numero_completo, pdf_path, email_destino)
    };

    // Validar config de email
    if cfg.smtp_host.is_empty() || cfg.email_remitente.is_empty() {
        return Err(AppError {
            codigo: "CONFIG_EMAIL".into(),
            mensaje: "Configura el servidor de email en Configuración → Correo.".into(),
        });
    }

    // Fase 2: envío SMTP (sin el lock de BD)
    let pdf_bytes = std::fs::read(&pdf_path).map_err(|e| AppError {
        codigo: "IO_ERROR".into(),
        mensaje: format!("No se pudo leer el PDF: {}", e),
    })?;

    let from_str = if cfg.nombre_remitente.is_empty() {
        cfg.email_remitente.clone()
    } else {
        format!("{} <{}>", cfg.nombre_remitente, cfg.email_remitente)
    };
    let from_addr: lettre::message::Mailbox = from_str
        .parse()
        .map_err(|e: lettre::address::AddressError| AppError { codigo: "EMAIL_FROM".into(), mensaje: format!("Dirección de remitente inválida: {}", e) })?;
    let to_addr: lettre::message::Mailbox = email_destino
        .parse()
        .map_err(|e: lettre::address::AddressError| AppError { codigo: "EMAIL_TO".into(), mensaje: format!("Dirección de destinatario inválida: {}", e) })?;

    let numero = numero_completo.as_deref().unwrap_or("la factura");
    let filename = format!("{}.pdf", numero.replace('/', "-").replace(' ', "_"));

    let email_msg = Message::builder()
        .from(from_addr)
        .to(to_addr)
        .subject(format!("Factura {}", numero))
        .multipart(
            MultiPart::mixed()
                .singlepart(SinglePart::plain(format!(
                    "Estimado/a cliente,\n\nAdjuntamos la factura {} en formato PDF.\n\nUn saludo.",
                    numero
                )))
                .singlepart(
                    Attachment::new(filename)
                        .body(pdf_bytes, "application/pdf".parse::<lettre::message::header::ContentType>().unwrap()),
                ),
        )
        .map_err(|e| AppError { codigo: "EMAIL_BUILD".into(), mensaje: format!("Error al preparar el email: {}", e) })?;

    let transport = construir_transport(&cfg)?;
    transport
        .send(&email_msg)
        .map_err(|e| AppError { codigo: "SMTP_SEND".into(), mensaje: format!("Error al enviar: {}", e) })?;

    // Fase 3: registrar fecha de envío
    {
        let conn = state.0.lock().unwrap();
        let hoy = chrono::Local::now().format("%Y-%m-%d").to_string();
        conn.execute(
            "UPDATE factura SET fecha_envio_email = ?1 WHERE id = ?2",
            params![hoy, factura_id],
        )?;
    }

    Ok(email_destino)
}
