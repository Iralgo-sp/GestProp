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
  Incidencia,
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
  eliminar:    (id: number)                 => invoke<void>('eliminar_titular', { id }),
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
  eliminar: (id: number)                                          => invoke<void>('eliminar_inmueble', { id }),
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
  eliminar: (id: number)                     => invoke<void>('eliminar_arrendatario', { id }),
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
  tipo_documento_fiscal: string; // 'recibo' | 'factura'
  iva_defecto?:       number; // centésimas
  retencion_defecto?: number; // centésimas
  notas?:             string | null;
}

export interface ContratoBasicoUpdate {
  tipo:               string;
  fecha_inicio:       string;
  fecha_fin_prevista: string | null;
  inmueble_id:        number;
  arrendatario_id:    number;
  renta_importe:      number; // céntimos
  dia_vencimiento:    number;
  plazo_pago_dias:    number;
  forma_pago:         string;
  tipo_documento_fiscal: string; // 'recibo' | 'factura'
  iva_defecto:        number; // centésimas
  retencion_defecto:  number; // centésimas
  cuenta_bancaria_id: number | null;
  notas:              string | null;
}

export const contratos = {
  listar:       (titularId?: number | null) => invoke<Contrato[]>('listar_contratos', { titularId: titularId ?? null }),
  obtener:      (id: number)                                          => invoke<Contrato>('obtener_contrato', { id }),
  crear_basico: (data: ContratoBasicoInput)                           => invoke<Contrato>('crear_contrato_basico', { data }),
  actualizar_basico: (id: number, data: ContratoBasicoUpdate)         => invoke<void>('actualizar_contrato_basico', { id, data }),
  finalizar:    (id: number, motivo?: string)                         => invoke<Contrato>('finalizar_contrato', { id, motivo: motivo ?? null }),
  activar:      (id: number)                                          => invoke<Contrato>('activar_contrato', { id }),
  eliminar:     (id: number)                                          => invoke<void>('eliminar_contrato', { id }),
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

export interface FacturaBorrador {
  id:             number;
  codigo:         string;
  estado:         string;
  periodo_desde:  string | null;
  periodo_hasta:  string | null;
  total:          number; // céntimos
}

/** Forma real devuelta por listar_facturas (listado, no la ficha completa). */
export interface FacturaListItem {
  id:                  number;
  codigo:              string;
  numero_completo:     string | null;
  estado:              string;
  fecha_emision:       string | null;
  fecha_vencimiento:   string | null;
  total:               number; // céntimos
  pendiente:           number; // céntimos
  arrendatario_id:     number | null;
  arrendatario_nombre: string | null;
  inmueble_direccion:  string | null;
}

/** Forma real devuelta por obtener_factura. */
export interface FacturaDetalle {
  id:                          number;
  codigo:                      string;
  numero_completo:             string | null;
  estado:                      string;
  contrato_id:                 number | null;
  fecha_emision:               string | null;
  periodo_desde:               string | null;
  periodo_hasta:               string | null;
  fecha_vencimiento:           string | null;
  base_total:                  number; // céntimos
  cuota_iva_total:             number; // céntimos
  retencion_total:             number; // céntimos
  total:                       number; // céntimos
  pendiente:                   number; // céntimos
  notas:                       string | null;
  arrendatario_nombre:         string | null;
  inmueble_direccion:          string | null;
  es_rectificativa:            boolean;
  factura_rectificada_id:      number | null;
  factura_rectificada_codigo:  string | null;
  motivo_rectificacion:        string | null;
  factura_rectificativa_id:    number | null;
  pdf_ruta:                    string | null;
  pdf_hash:                    string | null;
  hash_registro:               string | null;
}

/** Forma real devuelta por listar_lineas_factura. */
export interface FacturaLineaItem {
  id:               number;
  orden:            number;
  concepto:         string;
  descripcion:      string | null;
  cantidad:         number; // centésimas (100 = 1 unidad)
  precio_unitario:  number; // céntimos
  base:             number; // céntimos
  tipo_iva:         number; // centésimas de %
  cuota_iva:        number; // céntimos
  calificacion_iva: string;
  tipo_retencion:   number; // centésimas de %
  cuota_retencion:  number; // céntimos
}

export interface FacturaLineaInput {
  factura_id:       number;
  concepto:         string;
  descripcion?:     string | null;
  cantidad:         number; // centésimas (100 = 1 unidad)
  precio_unitario:  number; // céntimos
  tipo_iva:         number; // centésimas de %
  calificacion_iva: string;
  tipo_retencion:   number; // centésimas de %
}

export interface FacturaCabeceraUpdate {
  fecha_vencimiento?: string | null;
  notas?:             string | null;
}

export const facturas = {
  listar:  (titularId?: number | null) => invoke<FacturaListItem[]>('listar_facturas', { titularId: titularId ?? null }),
  obtener: (id: number)                    => invoke<FacturaDetalle>('obtener_factura', { id }),
  lineas:  (id: number)                    => invoke<FacturaLineaItem[]>('listar_lineas_factura', { facturaId: id }),
  crear_borrador: (contratoId: number, periodoDesde: string, periodoHasta: string) =>
    invoke<FacturaBorrador>('crear_borrador_factura', { contratoId, periodoDesde, periodoHasta }),
  agregar_linea:    (data: FacturaLineaInput)              => invoke<void>('agregar_linea_factura', { data }),
  eliminar_linea:   (id: number)                           => invoke<void>('eliminar_linea_factura', { id }),
  actualizar_cabecera: (id: number, data: FacturaCabeceraUpdate) => invoke<void>('actualizar_cabecera_factura', { id, data }),
  descartar_borrador:  (id: number)                        => invoke<void>('descartar_factura_borrador', { id }),
  eliminar:            (id: number)                        => invoke<void>('eliminar_factura', { id }),
  emitir:  (id: number, fechaEmision?: string) => invoke<void>('emitir_factura', { id, fechaEmision: fechaEmision ?? null }),
  rectificar: (id: number, motivo: string) => invoke<FacturaBorrador>('crear_rectificativa', { id, data: { motivo } }),
  abrir_pdf:  (id: number)                 => invoke<void>('abrir_pdf_factura', { id }),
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

/** Forma real devuelta por listar_cobros/obtener_cobro/registrar_cobro. */
export interface CobroListItem {
  id:                  number;
  codigo:              string;
  fecha:               string;
  importe:             number; // céntimos
  medio:               string;
  referencia:          string | null;
  estado:              string;
  asignado:            number; // céntimos
  pendiente:           number; // céntimos
  arrendatario_nombre: string | null;
  factura_numero:      string | null;
  num_facturas:        number;
}

export interface CobroAsignacionItem {
  id:             number;
  factura_id:     number;
  importe:        number; // céntimos
  fecha:          string;
  anulada:        boolean;
  motivo:         string | null;
  factura_numero: string | null;
}

export interface AsignarCobroInput {
  cobro_id:   number;
  factura_id: number;
  importe:    number; // céntimos
  fecha:      string;
}

export const cobros = {
  listar:    (titularId?: number | null) => invoke<CobroListItem[]>('listar_cobros', { titularId: titularId ?? null }),
  registrar: (data: CobroRegistrarInput) => invoke<CobroListItem>('registrar_cobro', { data }),
  obtener:   (id: number)                     => invoke<CobroListItem>('obtener_cobro', { id }),
  anular:    (id: number, motivo?: string)    => invoke<void>('anular_cobro', { id, motivo: motivo ?? null }),
  asignaciones: (cobroId: number)             => invoke<CobroAsignacionItem[]>('listar_asignaciones_cobro', { cobroId }),
  asignar:   (data: AsignarCobroInput)        => invoke<void>('asignar_cobro', { data }),
  anular_asignacion: (id: number, motivo?: string) => invoke<void>('anular_asignacion_cobro', { id, motivo: motivo ?? null }),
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

/** Forma real devuelta por listar_gastos/registrar_gasto. */
export interface GastoListItem {
  id:                 number;
  codigo:             string;
  tipo_documento:     string;
  numero_documento:   string | null;
  fecha_documento:    string | null;
  fecha_vencimiento:  string | null;
  descripcion:        string | null;
  base:               number; // céntimos
  cuota_iva:          number; // céntimos
  total:              number; // céntimos
  estado:             string;
  pagado:             number; // céntimos
  pendiente:          number; // céntimos
  proveedor_nombre:   string | null;
}

export const gastos = {
  listar:    (titularId?: number | null) => invoke<GastoListItem[]>('listar_gastos', { titularId: titularId ?? null }),
  registrar: (data: GastoRegistrarInput) => invoke<GastoListItem>('registrar_gasto', { data }),
  // pendientes de implementar en backend (imputación/repercusión/anulación de gasto)
  imputaciones: (id: number) => invoke<GastoImputacion[]>('listar_imputaciones_gasto', { gastoId: id }),
  repercusiones:(id: number) => invoke<GastoRepercusion[]>('listar_repercusiones_gasto', { gastoId: id }),
};

// ── Pagos ─────────────────────────────────────────────────────

export interface PagoRegistrarInput {
  fecha:          string;
  importe:        number; // céntimos
  medio:          string;
  titular_id:     number;
  referencia?:    string | null;
  proveedor_id?:  number | null;
  notas?:         string | null;
}

/** Forma real devuelta por listar_pagos/obtener_pago/registrar_pago. */
export interface PagoListItem {
  id:               number;
  codigo:           string;
  fecha:            string;
  importe:          number; // céntimos
  medio:            string;
  referencia:       string | null;
  estado:           string;
  asignado:         number; // céntimos
  pendiente:        number; // céntimos
  proveedor_nombre: string | null;
}

export interface PagoAsignacionItem {
  id:                number;
  gasto_id:          number;
  importe:           number; // céntimos
  fecha:             string;
  anulada:           boolean;
  motivo:            string | null;
  gasto_descripcion: string | null;
}

export interface AsignarPagoInput {
  pago_id:  number;
  gasto_id: number;
  importe:  number; // céntimos
  fecha:    string;
}

export const pagos = {
  listar:    (titularId?: number | null) => invoke<PagoListItem[]>('listar_pagos', { titularId: titularId ?? null }),
  registrar: (data: PagoRegistrarInput)  => invoke<PagoListItem>('registrar_pago', { data }),
  obtener:   (id: number)                     => invoke<PagoListItem>('obtener_pago', { id }),
  anular:    (id: number, motivo?: string)    => invoke<void>('anular_pago', { id, motivo: motivo ?? null }),
  asignaciones: (pagoId: number)              => invoke<PagoAsignacionItem[]>('listar_asignaciones_pago', { pagoId }),
  asignar:   (data: AsignarPagoInput)         => invoke<void>('asignar_pago', { data }),
  anular_asignacion: (id: number, motivo?: string) => invoke<void>('anular_asignacion_pago', { id, motivo: motivo ?? null }),
};

// ── Previsiones ───────────────────────────────────────────────

/** Forma real devuelta por listar_previsiones. */
export interface PrevisionListItem {
  id:                 number;
  codigo:             string;
  descripcion:        string;
  importe_estimado:   number; // céntimos
  periodicidad:       string;
  estado:             string;
  proveedor_nombre:   string | null;
  inmueble_codigo:    string | null;
  proxima_ocurrencia: string | null;
}

export interface PrevisionInput {
  descripcion:      string;
  proveedor_id?:    number | null;
  inmueble_id?:     number | null;
  categoria_id?:    number | null;
  importe_estimado: number; // céntimos
  fijo_o_variable:  string;
  periodicidad:     string;
  fecha_inicio:     string;
  fecha_fin?:       string | null;
  notas?:           string | null;
}

export interface PrevisionUpdate {
  descripcion?:      string | null;
  importe_estimado?: number | null;
  periodicidad?:     string | null;
  fecha_fin?:        string | null;
  estado?:           string | null;
  notas?:            string | null;
}

/** Forma real devuelta por listar_ocurrencias_pendientes. */
export interface OcurrenciaPendiente {
  id:               number;
  prevision_id:     number;
  fecha_prevista:   string;
  descripcion:      string;
  importe_estimado: number; // céntimos
  proveedor_nombre: string | null;
  inmueble_id:      number | null;
  inmueble_codigo:  string | null;
}

export const previsiones = {
  listar:    ()                          => invoke<PrevisionListItem[]>('listar_previsiones'),
  crear:     (data: PrevisionInput)      => invoke<void>('crear_prevision', { data }),
  actualizar:(id: number, data: PrevisionUpdate) => invoke<void>('actualizar_prevision', { id, data }),
  ocurrencias_pendientes: ()             => invoke<OcurrenciaPendiente[]>('listar_ocurrencias_pendientes'),
  confirmar_ocurrencia: (id: number, titularId: number) => invoke<void>('confirmar_ocurrencia', { id, titularId }),
  posponer_ocurrencia:  (id: number, fechaNueva: string, motivo?: string) =>
    invoke<void>('posponer_ocurrencia', { id, fechaNueva, motivo: motivo ?? null }),
  descartar_ocurrencia: (id: number, motivo?: string) =>
    invoke<void>('descartar_ocurrencia', { id, motivo: motivo ?? null }),
};

// ── Fianzas ───────────────────────────────────────────────────

/** Forma real devuelta por listar_fianzas_contrato. */
export interface FianzaListItem {
  id:               number;
  contrato_id:      number;
  tipo:             string;
  importe_pactado:  number; // céntimos
  mensualidades:    number | null;
  organismo_nombre: string | null;
  estado:           string;
  saldo_inquilino:  number; // céntimos
  saldo_organismo:  number; // céntimos
  notas:            string | null;
}

export interface FianzaInput {
  contrato_id:     number;
  tipo:            string;
  importe_pactado: number; // céntimos
  mensualidades?:  number | null;
  notas?:          string | null;
}

export interface FianzaMovimientoItem {
  id:      number;
  tipo:    string;
  fecha:   string;
  importe: number; // céntimos
  motivo:  string | null;
}

export interface MovimientoFianzaInput {
  fianza_id: number;
  tipo:      string;
  fecha:     string;
  importe:   number; // céntimos
  motivo?:   string | null;
}

export const fianzas = {
  listar_contrato: (contratoId: number) => invoke<FianzaListItem[]>('listar_fianzas_contrato', { contratoId }),
  crear:           (data: FianzaInput)  => invoke<void>('crear_fianza', { data }),
  movimientos:     (fianzaId: number)   => invoke<FianzaMovimientoItem[]>('listar_movimientos_fianza', { fianzaId }),
  registrar_movimiento: (data: MovimientoFianzaInput) => invoke<void>('registrar_movimiento_fianza', { data }),
};

// ── Documentos adjuntos ───────────────────────────────────────

export interface DocItem {
  documento_id:        number;
  vinculo_id:          number;
  codigo:              string;
  tipo:                string;
  nombre:              string;
  fecha_documento:     string | null;
  ruta:                string | null;
  notas:               string | null;
  fecha_incorporacion: string;
}

export const documentos = {
  listar_entidad: (entidadTipo: string, entidadId: number) =>
    invoke<DocItem[]>('listar_docs_entidad', { entidadTipo, entidadId }),
  adjuntar: (
    entidadTipo: string,
    entidadId: number,
    rutaOrigen: string,
    tipo: string,
    nombre: string,
    fechaDocumento: string | null,
    notas: string | null,
  ) => invoke<DocItem>('adjuntar_doc', { entidadTipo, entidadId, rutaOrigen, tipo, nombre, fechaDocumento, notas }),
  eliminar: (documentoId: number) => invoke<void>('eliminar_doc', { documentoId }),
  abrir:    (documentoId: number) => invoke<void>('abrir_doc',    { documentoId }),
};

// ── Backup / Restore ──────────────────────────────────────────

export interface TitularBackupInfo {
  id:     number;
  codigo: string;
  nombre: string;
}

export interface BackupManifest {
  version:             number;
  app:                 string;
  fecha_exportacion:   string;
  titulares_incluidos: TitularBackupInfo[];
}

export interface ImportResult {
  titulares_importados: number;
  advertencias:         string[];
}

export const backup = {
  listar_titulares: () =>
    invoke<TitularBackupInfo[]>('listar_titulares_backup'),
  exportar: (titularIds: number[], rutaDestino: string) =>
    invoke<void>('exportar_backup', { titularIds, rutaDestino }),
  leer_manifest: (rutaZip: string) =>
    invoke<BackupManifest>('leer_manifest_backup', { rutaZip }),
  importar: (rutaZip: string, titularIdsBackup: number[]) =>
    invoke<ImportResult>('importar_backup', { rutaZip, titularIdsBackup }),
};

// ── Incidencias ───────────────────────────────────────────────

/** Forma real devuelta por listar_incidencias. */
export interface IncidenciaItem {
  id:               number;
  codigo:           string;
  inmueble_id:      number;
  fecha_apertura:   string;
  descripcion:      string;
  prioridad:        string;
  estado:           string;
  proveedor_nombre: string | null;
  fecha_resolucion: string | null;
  resolucion:       string | null;
  notas:            string | null;
}

export interface IncidenciaInput {
  inmueble_id:    number;
  fecha_apertura: string;
  descripcion:    string;
  prioridad:      string;
  proveedor_id?:  number | null;
  notas?:         string | null;
}

export interface IncidenciaUpdate {
  descripcion?:      string | null;
  prioridad?:        string | null;
  estado?:           string | null;
  proveedor_id?:     number | null;
  fecha_resolucion?: string | null;
  resolucion?:       string | null;
  notas?:            string | null;
}

export const incidencias = {
  listar:    (inmuebleId?: number | null) => invoke<IncidenciaItem[]>('listar_incidencias', { inmuebleId: inmuebleId ?? null }),
  crear:     (data: IncidenciaInput)      => invoke<void>('crear_incidencia', { data }),
  actualizar:(id: number, data: IncidenciaUpdate) => invoke<void>('actualizar_incidencia', { id, data }),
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

// ── Series de facturación ──────────────────────────────────────

export interface SerieConfigItem {
  documento:      string; // 'factura' | 'recibo'
  tipo:           string; // 'ordinaria' | 'rectificativa'
  prefijo:        string;
  numero_inicial: number;
}

export interface SerieConfigInput {
  titular_id:     number;
  documento:      string;
  tipo:           string;
  prefijo:        string;
  numero_inicial: number;
}

export const series = {
  listar:  (titularId: number)        => invoke<SerieConfigItem[]>('listar_series_config', { titularId }),
  guardar: (data: SerieConfigInput)   => invoke<void>('guardar_serie_config', { data }),
};

// ── Cuentas bancarias ───────────────────────────────────────────

export interface CuentaBancaria {
  id:                number;
  titular_id:         number;
  alias:              string;
  iban:                string;
  es_predeterminada:  boolean;
  notas:              string | null;
}

export interface CuentaBancariaInput {
  titular_id:         number;
  alias:              string;
  iban:                string;
  es_predeterminada:  boolean;
  notas:              string | null;
}

export const cuentas = {
  listar:     (titularId: number)                      => invoke<CuentaBancaria[]>('listar_cuentas_bancarias', { titularId }),
  crear:      (data: CuentaBancariaInput)               => invoke<CuentaBancaria>('crear_cuenta_bancaria', { data }),
  actualizar: (id: number, data: CuentaBancariaInput)   => invoke<void>('actualizar_cuenta_bancaria', { id, data }),
  eliminar:   (id: number)                              => invoke<void>('eliminar_cuenta_bancaria', { id }),
};

export const dashboard = {
  resumen: (titularId?: number | null) => invoke<ResumenDashboard>('resumen_dashboard', { titularId: titularId ?? null }),
};
