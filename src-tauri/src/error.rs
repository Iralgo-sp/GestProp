use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct AppError {
    pub codigo:  String,
    pub mensaje: String,
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        AppError {
            codigo:  "DB_ERROR".into(),
            mensaje: e.to_string(),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError {
            codigo:  "IO_ERROR".into(),
            mensaje: e.to_string(),
        }
    }
}

impl From<String> for AppError {
    fn from(s: String) -> Self {
        AppError { codigo: "APP_ERROR".into(), mensaje: s }
    }
}

impl From<&str> for AppError {
    fn from(s: &str) -> Self {
        AppError { codigo: "APP_ERROR".into(), mensaje: s.to_owned() }
    }
}
