mod commands;
mod db;
mod error;

use db::DbState;
use std::sync::Mutex;
use tauri::Manager;

#[tauri::command]
fn sair_app(app_handle: tauri::AppHandle) {
    app_handle.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()
                .expect("no se pudo obtener el directorio de datos");
            std::fs::create_dir_all(&data_dir)?;

            let db_path = data_dir.join("gestprop.db");
            let conn = db::abrir(&db_path)
                .expect("no se pudo abrir la base de datos");

            app.manage(DbState(Mutex::new(conn)));

            // Mostrar ventana una vez cargado
            let window = app.get_webview_window("main").unwrap();
            window.show().unwrap();

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Titulares
            commands::titulares::listar_titulares,
            commands::titulares::obtener_titular,
            commands::titulares::crear_titular,
            commands::titulares::actualizar_titular,
            commands::titulares::archivar_titular,
            commands::titulares::desarchivar_titular,
            // Inmuebles
            commands::inmuebles::listar_inmuebles,
            commands::inmuebles::obtener_inmueble,
            commands::inmuebles::crear_inmueble,
            commands::inmuebles::actualizar_inmueble,
            commands::inmuebles::archivar_inmueble,
            commands::inmuebles::desarchivar_inmueble,
            commands::inmuebles::listar_titularidades,
            commands::inmuebles::asignar_titular_inmueble,
            // Arrendatarios
            commands::arrendatarios::listar_arrendatarios,
            commands::arrendatarios::obtener_arrendatario,
            commands::arrendatarios::crear_arrendatario,
            commands::arrendatarios::actualizar_arrendatario,
            commands::arrendatarios::archivar_arrendatario,
            // Proveedores
            commands::proveedores::listar_proveedores,
            commands::proveedores::obtener_proveedor,
            commands::proveedores::crear_proveedor,
            commands::proveedores::actualizar_proveedor,
            commands::proveedores::archivar_proveedor,
            // Contratos
            commands::contratos::listar_contratos,
            commands::contratos::obtener_contrato,
            commands::contratos::crear_contrato_basico,
            commands::contratos::finalizar_contrato,
            commands::contratos::activar_contrato,
            // Config
            commands::config::listar_configuracion,
            commands::config::obtener_config,
            commands::config::guardar_config,
            commands::config::listar_categorias,
            // Económico
            commands::economico::listar_facturas,
            commands::economico::listar_cobros,
            commands::economico::registrar_cobro,
            commands::economico::listar_gastos,
            commands::economico::registrar_gasto,
            // Dashboard
            commands::dashboard::resumen_dashboard,
            // Utilidades
            sair_app,
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar la aplicación");
}
