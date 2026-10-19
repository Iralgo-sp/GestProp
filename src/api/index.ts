import { invoke } from '@tauri-apps/api/core';
import type {
  Titular, TitularInput, ProrrataTitular, SerieFatura,
  Inmueble, InmuebleInput, Titularidad,
  Arrendatario, ArrendatarioInput, Contacto,
  Contrato, ContratoInput, ContratoInmueble, ContratoCondicion,
  ContratoParticipante, RevisionRenta,
  Factura, FacturaLinea,
  Cobro, CobroAsignacion,
  Proveedor, ProveedorInput,
  Gasto, GastoImputacion, GastoRepercusion,
  Pago, PagoAsignacion,
  PrevisionGasto, PrevisionOcurrencia,
  Fianza, FianzaMovimiento,
  Documento, DocumentoVinculo, Incidencia,
  Categoria, Configuracion,
  Pagina,
} from '../types';

// ── Titulares ────────────────────────────────────────────────

export const titulares = {
  listar:   ()                             => invoke<Titular[]>('listar_titulares'),
  obtener:  (id: number)                   => invoke<Titular>('obtener_titular', { id }),
  crear:    (data: TitularInput)           => invoke<Titular>('crear_titular', { data }),
  actualizar:(id: number, data: Partial<TitularInput>) => invoke<Titular>('actualizar_titular', { id, data }),
  archivar:    (id: number)                 => invoke<void>('archivar_titular', { id }),
  desarchivar: (id: number)                 => invoke<void>('desarchivar_titular', { id }),
  series:   (id: number)                   => invoke<SerieFatura[]>('listar_series_titular', { titularId: id }),
  prorrata: (id: number, ejercicio: number) => invoke<ProrrataTitular | null>('obtener_prorrata_titular', { titularId: id, ejercicio }),
  guardar_prorrata: (data: Omit<ProrrataTitular,'id'>) => invoke<ProrrataTitular>('guardar_prorrata_titular', { data }),
};

// ── Inmuebles ─────────────────────────────────────────────────

export const inmuebles = {
  listar:   (titularId?: number | null, soloArchivados?: boolean) =>
    invoke<Inmueble[]>('listar_inmuebles', { titularId: titularId ?? null, soloArchivados: soloArchivados ?? false }),
  obtener:  (id: number)                => invoke<Inmueble>('obtener_inmueble', { id }),
  crear:    (data: InmuebleInput)                                 => invoke<Inmueble>('crear_inmueble', { data }),
  actualizar:(id: number, data: Partial<InmuebleInput>)           => invoke<Inmueble>('actualizar_inmueble', { id, data }),
  archivar: (id: number)                                          => invoke<void>('archivar_inmueble', { id }),
  desarchivar:(id: number)                                        => invoke<void>('desarchivar_inmueble', { id }),
  titularidades: (id: number)                                     => invoke<Titularidad[]>('listar_titularidades', { inmuebleId: id }),
  asignar_titular: (data: Omit<Titularidad,'id'|'titular'>)       => invoke<Titularidad>('asignar_titular_inmueble', { data }),
};

// ── Arrendatarios ─────────────────────────────────────────────

export const arrendatarios = {
  listar:   ()                               => invoke<Arrendatario[]>('listar_arrendatarios'),
  obtener:  (id: number)                     => invoke<Arrendatario>('obtener_arrendatario', { id }),
  crear:    (data: ArrendatarioInput)        => invoke<Arrendatario>('crear_arrendatario', { data }),
  actualizar:(id: number, data: Partial<ArrendatarioInput>) => invoke<Arrendatario>('actualizar_arrendatario', { id, data }),
  archivar: (id: number)                     => invoke<void>('archivar_arrendatario', { id }),
  contactos:(id: number)                     => invoke<Contacto[]>('listar_contactos', { entidadTipo: 'arrendatario', entidadId: id }),
};

// ── Contratos ─────────────────────────────────────────────────

export interface ContratoBasicoInput {
  tipo:               string;
  fecha_inicio:       string;
  fecha_fin_prevista: string | null;
  inmueble_id:        number;
  arrendatario_id:    number;
  renta_importe:      number; // céntimos
  dia_vencimiento?:   number;
  plazo_pago_dias?:   number;
  forma_pago?:        string;
  iva_defecto?:       number; // centésimas
  notas?:             string | null;
}

export const contratos = {
  listar:       (titularId?: number | null) => invoke<Contrato[]>('listar_contratos', { titularId: titularId ?? null }),
  obtener:      (id: number)                                          => invoke<Contrato>('obtener_contrato', { id }),
  crear_basico: (data: ContratoBasicoInput)                           => invoke<Contrato>('crear_contrato_basico', { data }),
  finalizar:    (id: number, motivo?: string)                         => invoke<Contrato>('finalizar_contrato', { id, motivo: motivo ?? null }),
  activar:      (id: number)                                          => invoke<Contrato>('activar_contrato', { id }),
  // legacy / future
  actualizar:   (id: number, data: Partial<ContratoInput>)            => invoke<Contrato>('actualizar_contrato', { id, data }),
  inmuebles:    (id: number)    => invoke<ContratoInmueble[]>('listar_contrato_inmuebles', { contratoId: id }),
  participantes:(id: number)    => invoke<ContratoParticipante[]>('listar_participantes', { contratoId: id }),
  condiciones:  (id: number)    => invoke<ContratoCondicion[]>('listar_condiciones', { contratoId: id }),
  revisiones:   (id: number)    => invoke<RevisionRenta[]>('listar_revisiones_renta', { contratoId: id }),
  confirmar_revision: (id: number, importeConfirmado: number) =>
    invoke<RevisionRenta>('confirmar_revision_renta', { id, importeConfirmado }),
};

// ── Facturación ───────────────────────────────────────────────

export const facturas = {
  listar:  (titularId?: number | null) => invoke<Factura[]>('listar_facturas', { titularId: titularId ?? null }),
  obtener: (id: number)                    => invoke<Factura>('obtener_factura', { id }),
  lineas:  (id: number)                    => invoke<FacturaLinea[]>('listar_lineas_factura', { facturaId: id }),
  crear_borrador: (contratoId: number, periodo_desde: string, periodo_hasta: string) =>
    invoke<Factura>('crear_borrador_factura', { contratoId, periodoDeside: periodo_desde, periodoHasta: periodo_hasta }),
  emitir:  (id: number)                    => invoke<Factura>('emitir_factura', { id }),
  rectificar: (id: number, motivo: string) => invoke<Factura>('rectificar_factura', { id, motivo }),
  generar_pdf:(id: number)                 => invoke<string>('generar_pdf_factura', { id }),
};

// ── Cobros ────────────────────────────────────────────────────

export interface CobroRegistrarInput {
  fecha:            string;
  importe:          number; // céntimos
  medio:            string;
  titular_id:       number;
  referencia?:      string | null;
  arrendatario_id?: number | null;
  notas?:           string | null;
}

export const cobros = {
  listar:    (titularId?: number | null) => invoke<Cobro[]>('listar_cobros', { titularId: titularId ?? null }),
  registrar: (data: CobroRegistrarInput) => invoke<Cobro>('registrar_cobro', { data }),
  // future
  obtener:   (id: number)                 => invoke<Cobro>('obtener_cobro', { id }),
  anular:    (id: number, motivo: string) => invoke<void>('anular_cobro', { id, motivo }),
  asignaciones: (id: number)              => invoke<CobroAsignacion[]>('listar_asignaciones_cobro', { cobroId: id }),
  asignar:   (data: Omit<CobroAsignacion,'id'|'creado_en'>) => invoke<CobroAsignacion>('asignar_cobro', { data }),
};

// ── Proveedores ───────────────────────────────────────────────

export const proveedores = {
  listar:   ()                               => invoke<Proveedor[]>('listar_proveedores'),
  obtener:  (id: number)                     => invoke<Proveedor>('obtener_proveedor', { id }),
  crear:    (data: ProveedorInput)           => invoke<Proveedor>('crear_proveedor', { data }),
  actualizar:(id: number, data: Partial<ProveedorInput>) => invoke<Proveedor>('actualizar_proveedor', { id, data }),
  archivar: (id: number)                     => invoke<void>('archivar_proveedor', { id }),
};

// ── Gastos ────────────────────────────────────────────────────

export interface GastoRegistrarInput {
  tipo_documento:   string;
  proveedor_id?:    number | null;
  numero_documento?: string | null;
  fecha_documento?: string | null;
  fecha_vencimiento?: string | null;
  descripcion?:     string | null;
  titular_id:       number;
  base:             number; // céntimos
  cuota_iva:        number; // céntimos
  retencion:        number; // céntimos
  notas?:           string | null;
}

export const gastos = {
  listar:    (titularId?: number | null) => invoke<Gasto[]>('listar_gastos', { titularId: titularId ?? null }),
  registrar: (data: GastoRegistrarInput) => invoke<Gasto>('registrar_gasto', { data }),
  // future
  obtener:   (id: number)  => invoke<Gasto>('obtener_gasto', { id }),
  anular:    (id: number)  => invoke<void>('anular_gasto', { id }),
  imputaciones: (id: number) => invoke<GastoImputacion[]>('listar_imputaciones_gasto', { gastoId: id }),
  repercusiones:(id: number) => invoke<GastoRepercusion[]>('listar_repercusiones_gasto', { gastoId: id }),
};

// ── Pagos ─────────────────────────────────────────────────────

export const pagos = {
  listar:   (params?: { titular_id?: number; estado?: string; desde?: string; hasta?: string }) =>
    invoke<Pago[]>('listar_pagos', { params }),
  obtener:  (id: number)          => invoke<Pago>('obtener_pago', { id }),
  crear:    (data: Omit<Pago,'id'|'creado_en'|'modificado_en'|'asignado_total'|'pendiente'>) =>
    invoke<Pago>('crear_pago', { data }),
  anular:   (id: number, motivo: string) => invoke<void>('anular_pago', { id, motivo }),
  asignaciones: (id: number)      => invoke<PagoAsignacion[]>('listar_asignaciones_pago', { pagoId: id }),
  asignar:  (data: Omit<PagoAsignacion,'id'|'creado_en'>) => invoke<PagoAsignacion>('asignar_pago', { data }),
};

// ── Previsiones ───────────────────────────────────────────────

export const previsiones = {
  listar:   (params?: { estado?: string; desde?: string; hasta?: string }) =>
    invoke<PrevisionGasto[]>('listar_previsiones', { params }),
  obtener:  (id: number)          => invoke<PrevisionGasto>('obtener_prevision', { id }),
  crear:    (data: Omit<PrevisionGasto,'id'|'creado_en'|'modificado_en'>) => invoke<PrevisionGasto>('crear_prevision', { data }),
  actualizar:(id: number, data: Partial<PrevisionGasto>) => invoke<PrevisionGasto>('actualizar_prevision', { id, data }),
  ocurrencias_pendientes: () => invoke<(PrevisionOcurrencia & { prevision: PrevisionGasto })[]>('listar_ocurrencias_pendientes'),
  confirmar_ocurrencia: (id: number) => invoke<PrevisionOcurrencia>('confirmar_ocurrencia', { id }),
  posponer_ocurrencia:  (id: number, fecha_nueva: string, motivo?: string) =>
    invoke<PrevisionOcurrencia>('posponer_ocurrencia', { id, fechaNueva: fecha_nueva, motivo }),
  descartar_ocurrencia: (id: number, motivo?: string) =>
    invoke<PrevisionOcurrencia>('descartar_ocurrencia', { id, motivo }),
};

// ── Fianzas ───────────────────────────────────────────────────

export const fianzas = {
  listar_contrato: (contratoId: number) => invoke<Fianza[]>('listar_fianzas_contrato', { contratoId }),
  obtener:    (id: number)              => invoke<Fianza>('obtener_fianza', { id }),
  crear:      (data: Omit<Fianza,'id'|'creado_en'|'modificado_en'|'saldo_inquilino'|'saldo_organismo'>) =>
    invoke<Fianza>('crear_fianza', { data }),
  movimientos:(id: number)              => invoke<FianzaMovimiento[]>('listar_movimientos_fianza', { fianzaId: id }),
  registrar_movimiento: (data: Omit<FianzaMovimiento,'id'|'creado_en'>) =>
    invoke<FianzaMovimiento>('registrar_movimiento_fianza', { data }),
};

// ── Documentos ────────────────────────────────────────────────

export const documentos = {
  listar_entidad: (entidad_tipo: string, entidad_id: number) =>
    invoke<Documento[]>('listar_documentos_entidad', { entidadTipo: entidad_tipo, entidadId: entidad_id }),
  obtener:  (id: number)              => invoke<Documento>('obtener_documento', { id }),
  registrar:(data: Omit<Documento,'id'|'creado_en'>) => invoke<Documento>('registrar_documento', { data }),
  vincular: (data: Omit<DocumentoVinculo,'id'>) => invoke<DocumentoVinculo>('vincular_documento', { data }),
  abrir:    (id: number)              => invoke<void>('abrir_documento', { id }),
};

// ── Incidencias ───────────────────────────────────────────────

export const incidencias = {
  listar:   (params?: { inmueble_id?: number; estado?: string }) =>
    invoke<Incidencia[]>('listar_incidencias', { params }),
  obtener:  (id: number)    => invoke<Incidencia>('obtener_incidencia', { id }),
  crear:    (data: Omit<Incidencia,'id'|'creado_en'|'modificado_en'>) => invoke<Incidencia>('crear_incidencia', { data }),
  actualizar:(id: number, data: Partial<Incidencia>) => invoke<Incidencia>('actualizar_incidencia', { id, data }),
};

// ── Configuración ─────────────────────────────────────────────

export const config = {
  listar:    ()                              => invoke<Configuracion[]>('listar_configuracion'),
  obtener:   (clave: string)                 => invoke<string | null>('obtener_config', { clave }),
  guardar:   (clave: string, valor: string)  => invoke<void>('guardar_config', { clave, valor }),
  categorias:()                              => invoke<Categoria[]>('listar_categorias'),
};

// ── Dashboard ─────────────────────────────────────────────────

export interface ResumenDashboard {
  inmuebles_ocupados:         number;
  inmuebles_disponibles:      number;
  inmuebles_no_disponibles:   number;
  facturas_vencidas:          number;
  facturas_vencidas_importe:  number; // céntimos
  facturas_pendientes:        number;
  facturas_pendientes_importe: number; // céntimos
  gastos_vencidos:            number;
  gastos_vencidos_importe:    number; // céntimos
  gastos_pendientes:          number;
  gastos_pendientes_importe:  number; // céntimos
  revisiones_proximas:        number;
  contratos_por_vencer:       number;
  previsiones_pendientes:     number;
}

export const dashboard = {
  resumen: () => invoke<ResumenDashboard>('resumen_dashboard'),
};
