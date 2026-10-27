mod commands;
mod db;
mod error;
mod pdf;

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
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()
                .expect("no se pudo obtener el directorio de datos");
            std::fs::create_dir_all(&data_dir)?;

            // Abrir el último archivo usado; si no hay ninguno, usar el predeterminado
            let db_path = commands::archivos::leer_recientes_desde(&data_dir)
                .into_iter()
                .find(|r| std::path::Path::new(&r.ruta).exists())
                .map(|r| std::path::PathBuf::from(r.ruta))
                .unwrap_or_else(|| data_dir.join("gestprop.db"));

            let conn = db::abrir(&db_path)
                .expect("no se pudo abrir la base de datos");
            commands::archivos::registrar_apertura_en(&data_dir, &db_path.to_string_lossy());

            app.manage(DbState(Mutex::new(conn)));

            let window = app.get_webview_window("main").unwrap();
            window.show().unwrap();

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Archivos recientes
            commands::archivos::listar_archivos_recientes,
            commands::archivos::abrir_archivo,
            commands::archivos::quitar_archivo_reciente,
            // Titulares
            commands::titulares::listar_titulares,
            commands::titulares::obtener_titular,
            commands::titulares::crear_titular,
            commands::titulares::actualizar_titular,
            commands::titulares::archivar_titular,
            commands::titulares::desarchivar_titular,
            commands::titulares::eliminar_titular,
            // Inmuebles
            commands::inmuebles::listar_inmuebles,
            commands::inmuebles::obtener_inmueble,
            commands::inmuebles::crear_inmueble,
            commands::inmuebles::actualizar_inmueble,
            commands::inmuebles::archivar_inmueble,
            commands::inmuebles::desarchivar_inmueble,
            commands::inmuebles::eliminar_inmueble,
            commands::inmuebles::listar_titularidades,
            commands::inmuebles::asignar_titular_inmueble,
            commands::inmuebles::actualizar_datos_adquisicion,
            // Arrendatarios
            commands::arrendatarios::listar_arrendatarios,
            commands::arrendatarios::obtener_arrendatario,
            commands::arrendatarios::crear_arrendatario,
            commands::arrendatarios::actualizar_arrendatario,
            commands::arrendatarios::archivar_arrendatario,
            commands::arrendatarios::eliminar_arrendatario,
            commands::arrendatarios::obtener_cuenta_cliente_arrendatario,
            commands::arrendatarios::guardar_cuenta_cliente_arrendatario,
            commands::arrendatarios::obtener_cuenta_bancaria_arrendatario,
            commands::arrendatarios::guardar_cuenta_bancaria_arrendatario,
            // Proveedores
            commands::proveedores::listar_proveedores,
            commands::proveedores::obtener_proveedor,
            commands::proveedores::crear_proveedor,
            commands::proveedores::actualizar_proveedor,
            commands::proveedores::archivar_proveedor,
            commands::proveedores::eliminar_proveedor,
            commands::proveedores::obtener_cuenta_proveedor,
            commands::proveedores::guardar_cuenta_proveedor,
            commands::proveedores::obtener_cuenta_bancaria_proveedor,
            commands::proveedores::guardar_cuenta_bancaria_proveedor,
            // Contratos
            commands::contratos::listar_contratos,
            commands::contratos::obtener_contrato,
            commands::contratos::crear_contrato_basico,
            commands::contratos::actualizar_contrato_basico,
            commands::contratos::finalizar_contrato,
            commands::contratos::activar_contrato,
            commands::contratos::eliminar_contrato,
            commands::contratos::corregir_renta_contrato,
            // Config
            commands::config::listar_configuracion,
            commands::config::obtener_config,
            commands::config::guardar_config,
            commands::config::listar_categorias,
            // Económico
            commands::economico::listar_facturas,
            commands::economico::crear_borrador_factura,
            commands::economico::obtener_factura,
            commands::economico::listar_lineas_factura,
            commands::economico::agregar_linea_factura,
            commands::economico::actualizar_linea_factura,
            commands::economico::eliminar_linea_factura,
            commands::economico::actualizar_cabecera_factura,
            commands::economico::descartar_factura_borrador,
            commands::economico::eliminar_factura,
            commands::economico::emitir_factura,
            commands::economico::crear_rectificativa,
            commands::economico::abrir_pdf_factura,
            commands::economico::listar_cobros,
            commands::economico::registrar_cobro,
            commands::economico::obtener_cobro,
            commands::economico::anular_cobro,
            commands::economico::eliminar_cobro,
            commands::economico::listar_asignaciones_cobro,
            commands::economico::asignar_cobro,
            commands::economico::cobrar_factura_directo,
            commands::economico::anular_asignacion_cobro,
            commands::economico::listar_gastos,
            commands::economico::registrar_gasto,
            commands::economico::obtener_gasto,
            commands::economico::actualizar_gasto,
            commands::economico::contabilizar_gasto,
            commands::economico::listar_pagos,
            commands::economico::registrar_pago,
            commands::economico::obtener_pago,
            commands::economico::anular_pago,
            commands::economico::listar_asignaciones_pago,
            commands::economico::asignar_pago,
            commands::economico::pagar_gasto_directo,
            commands::economico::anular_asignacion_pago,
            // Dashboard
            commands::dashboard::resumen_dashboard,
            commands::dashboard::resumen_periodo_dashboard,
            // Informes
            commands::informes::informe_facturacion,
            commands::informes::exportar_informe_facturacion_pdf,
            commands::informes::informe_flujo_caja,
            commands::informes::exportar_informe_flujo_caja_pdf,
            commands::informes::informe_gastos,
            commands::informes::exportar_informe_gastos_pdf,
            commands::informes::informe_irpf,
            commands::informes::exportar_informe_irpf_pdf,
            commands::informes::informe_ocupacion,
            commands::informes::exportar_informe_ocupacion_pdf,
            commands::informes::informe_revisiones,
            commands::informes::exportar_informe_revisiones_pdf,
            commands::informes::informe_modelo_303,
            // Previsiones
            commands::previsiones::listar_previsiones,
            commands::previsiones::crear_prevision,
            commands::previsiones::editar_prevision,
            commands::previsiones::actualizar_prevision,
            commands::previsiones::listar_ocurrencias_pendientes,
            commands::previsiones::confirmar_ocurrencia,
            commands::previsiones::posponer_ocurrencia,
            commands::previsiones::descartar_ocurrencia,
            // Fianzas
            commands::fianzas::listar_fianzas_contrato,
            commands::fianzas::crear_fianza,
            commands::fianzas::actualizar_fianza,
            commands::fianzas::listar_movimientos_fianza,
            commands::fianzas::registrar_movimiento_fianza,
            commands::fianzas::actualizar_movimiento_fianza,
            commands::fianzas::eliminar_movimiento_fianza,
            commands::fianzas::eliminar_fianza,
            // Revisiones de renta
            commands::revisiones::listar_revisiones_contrato,
            commands::revisiones::crear_revision,
            commands::revisiones::confirmar_revision,
            commands::revisiones::descartar_revision,
            commands::revisiones::obtener_ipc_ine,
            commands::revisiones::obtener_irav_ine,
            // Incidencias
            commands::incidencias::listar_incidencias,
            commands::incidencias::crear_incidencia,
            commands::incidencias::actualizar_incidencia,
            // Series de facturación
            commands::series::listar_series_config,
            commands::series::guardar_serie_config,
            // Cuentas bancarias
            commands::cuentas::listar_cuentas_bancarias,
            commands::cuentas::crear_cuenta_bancaria,
            commands::cuentas::actualizar_cuenta_bancaria,
            commands::cuentas::eliminar_cuenta_bancaria,
            // Contabilidad
            commands::contabilidad::listar_plan_cuentas,
            commands::contabilidad::crear_cuenta_contable,
            commands::contabilidad::actualizar_cuenta_contable,
            commands::contabilidad::archivar_cuenta_contable,
            commands::contabilidad::restaurar_cuenta_contable,
            commands::contabilidad::eliminar_cuenta_contable,
            commands::contabilidad::listar_apuntes_cuenta,
            commands::contabilidad::exportar_libro_mayor_pdf,
            commands::contabilidad::exportar_libro_diario_pdf,
            commands::contabilidad::exportar_plan_cuentas_pdf,
            commands::contabilidad::exportar_asiento_pdf,
            commands::contabilidad::activar_contabilidad,
            commands::contabilidad::desactivar_contabilidad,
            commands::contabilidad::crear_asiento_manual,
            commands::contabilidad::obtener_asiento,
            commands::contabilidad::buscar_asiento_por_numero,
            commands::contabilidad::vecinos_asiento,
            commands::contabilidad::listar_asientos,
            commands::contabilidad::listar_asientos_con_lineas,
            commands::contabilidad::actualizar_cabecera_asiento,
            commands::contabilidad::actualizar_concepto_asiento,
            commands::contabilidad::actualizar_concepto_apunte,
            commands::contabilidad::agregar_apunte,
            commands::contabilidad::actualizar_apunte,
            commands::contabilidad::eliminar_apunte,
            commands::contabilidad::eliminar_asiento_manual,
            commands::contabilidad::confirmar_asiento,
            commands::contabilidad::anular_asiento,
            commands::contabilidad::exportar_libro_diario,
            // Documentos adjuntos
            commands::documentos::listar_docs_entidad,
            commands::documentos::adjuntar_doc,
            commands::documentos::eliminar_doc,
            commands::documentos::abrir_doc,
            // Backup / Restore
            commands::backup::listar_titulares_backup,
            commands::backup::exportar_backup,
            commands::backup::leer_manifest_backup,
            commands::backup::importar_backup,
            // Utilidades
            sair_app,
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar la aplicación");
}
