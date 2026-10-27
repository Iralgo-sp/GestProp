import { invoke } from '@tauri-apps/api/core';
import type {
  Titular, TitularInput,
  Inmueble, InmuebleInput, Titularidad,
  Arrendatario, ArrendatarioInput,
  Contrato,
  Proveedor, ProveedorInput,
  Categoria, Configuracion,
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
  actualizarAdquisicion: (titularidadId: number, data: {
    fechaAdquisicion: string | null; precioAdquisicion: number | null; gastosAdquisicion: number | null;
    notario: string | null; promotora: string | null;
  }) =>
    invoke<Titularidad>('actualizar_datos_adquisicion', {
      titularidadId,
      fechaAdquisicion: data.fechaAdquisicion,
      precioAdquisicion: data.precioAdquisicion,
      gastosAdquisicion: data.gastosAdquisicion,
      notario: data.notario,
      promotora: data.promotora,
    }),
};

// ── Arrendatarios ─────────────────────────────────────────────

export const arrendatarios = {
  listar:   ()                               => invoke<Arrendatario[]>('listar_arrendatarios'),
  obtener:  (id: number)                     => invoke<Arrendatario>('obtener_arrendatario', { id }),
  crear:    (data: ArrendatarioInput)        => invoke<Arrendatario>('crear_arrendatario', { data }),
  actualizar:(id: number, data: Partial<ArrendatarioInput>) => invoke<Arrendatario>('actualizar_arrendatario', { id, data }),
  archivar: (id: number)                     => invoke<void>('archivar_arrendatario', { id }),
  eliminar: (id: number)                     => invoke<void>('eliminar_arrendatario', { id }),
};

// ── Contratos ─────────────────────────────────────────────────

/** Importe de renta de un inmueble del contrato — None/ausente = sin repartir. */
export interface RepartoInmueble {
  inmueble_id: number;
  importe:     number | null; // céntimos
}

export interface ContratoBasicoInput {
  tipo:               string;
  fecha_inicio:       string;
  fecha_fin_prevista: string | null;
  inmueble_id:        number;
  /** ids de inmuebles accesorios vinculados al mismo contrato (garaje, trastero…) */
  inmuebles_adicionales?: number[];
  /** Reparto explícito de `renta_importe` entre todos los inmuebles del
   * contrato (principal incluido) — vacío si se reparte a partes iguales. */
  reparto_inmuebles?: RepartoInmueble[];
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
  inmuebles_adicionales: number[];
  reparto_inmuebles:  RepartoInmueble[];
  arrendatario_id:    number;
  renta_importe:      number; // céntimos
  dia_vencimiento:    number;
  plazo_pago_dias:    number;
  forma_pago:         string;
  tipo_documento_fiscal: string; // 'recibo' | 'factura'
  iva_defecto:        number; // centésimas
  retencion_defecto:  number; // centésimas
  cuenta_bancaria_id:  number | null;
  cuenta_ingresos_id:  number | null;
  notas:               string | null;
}

export const contratos = {
  listar:       (titularId?: number | null) => invoke<Contrato[]>('listar_contratos', { titularId: titularId ?? null }),
  obtener:      (id: number)                                          => invoke<Contrato>('obtener_contrato', { id }),
  crear_basico: (data: ContratoBasicoInput)                           => invoke<Contrato>('crear_contrato_basico', { data }),
  actualizar_basico: (id: number, data: ContratoBasicoUpdate)         => invoke<void>('actualizar_contrato_basico', { id, data }),
  finalizar:    (id: number, motivo?: string)                         => invoke<Contrato>('finalizar_contrato', { id, motivo: motivo ?? null }),
  activar:      (id: number)                                          => invoke<Contrato>('activar_contrato', { id }),
  eliminar:     (id: number)                                          => invoke<void>('eliminar_contrato', { id }),
  corregir_renta: (id: number, importe: number)                       => invoke<void>('corregir_renta_contrato', { id, importe }),
};

// ── Revisiones de renta ──────────────────────────────────────────

export interface RevisionRentaItem {
  id:                 number;
  contrato_id:        number;
  fecha_prevista:     string;
  fecha_efecto:       string | null;
  indice_referencia:  string | null;
  importe_propuesto:  number | null;  // céntimos
  importe_confirmado: number | null;  // céntimos
  estado:             'pendiente' | 'confirmada' | 'descartada';
  motivo:             string | null;
  importe_anterior:   number | null;  // céntimos
}

export interface RevisionRentaInput {
  contrato_id:        number;
  fecha_prevista:     string;
  indice_referencia:  string | null;
  importe_propuesto:  number | null;  // céntimos
  motivo:             string | null;
}

/** Último dato publicado de una serie del INE (IPC general o IRAV). */
export interface IndiceIneValor {
  valor:   number; // variación interanual, en %
  periodo: string; // "YYYY-MM" del dato
}

export const revisiones = {
  listar:    (contratoId: number) => invoke<RevisionRentaItem[]>('listar_revisiones_contrato', { contratoId }),
  crear:     (data: RevisionRentaInput) => invoke<void>('crear_revision', { data }),
  confirmar: (id: number, importeConfirmado: number, fechaEfecto: string) =>
    invoke<void>('confirmar_revision', { data: { id, importeConfirmado, fechaEfecto } }),
  descartar: (id: number, motivo?: string | null) => invoke<void>('descartar_revision', { id, motivo: motivo ?? null }),
  obtener_ipc:  () => invoke<IndiceIneValor>('obtener_ipc_ine'),
  obtener_irav: () => invoke<IndiceIneValor>('obtener_irav_ine'),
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

export interface FacturaLineaUpdate {
  descripcion?:     string | null;
  precio_unitario:  number; // céntimos
}

export const facturas = {
  listar:  (titularId?: number | null) => invoke<FacturaListItem[]>('listar_facturas', { titularId: titularId ?? null }),
  obtener: (id: number)                    => invoke<FacturaDetalle>('obtener_factura', { id }),
  lineas:  (id: number)                    => invoke<FacturaLineaItem[]>('listar_lineas_factura', { facturaId: id }),
  crear_borrador: (contratoId: number, periodoDesde: string, periodoHasta: string) =>
    invoke<FacturaBorrador>('crear_borrador_factura', { contratoId, periodoDesde, periodoHasta }),
  agregar_linea:    (data: FacturaLineaInput)              => invoke<void>('agregar_linea_factura', { data }),
  actualizar_linea: (id: number, data: FacturaLineaUpdate) => invoke<void>('actualizar_linea_factura', { id, data }),
  eliminar_linea:   (id: number)                           => invoke<void>('eliminar_linea_factura', { id }),
  actualizar_cabecera: (id: number, data: FacturaCabeceraUpdate) => invoke<void>('actualizar_cabecera_factura', { id, data }),
  descartar_borrador:  (id: number)                        => invoke<void>('descartar_factura_borrador', { id }),
  eliminar:            (id: number)                        => invoke<void>('eliminar_factura', { id }),
  emitir:  (id: number, fechaEmision?: string, cuentaRetencionId?: number) =>
    invoke<void>('emitir_factura', { id, fechaEmision: fechaEmision ?? null, cuentaRetencionId: cuentaRetencionId ?? null }),
  rectificar: (id: number, motivo: string) => invoke<FacturaBorrador>('crear_rectificativa', { id, data: { motivo } }),
  abrir_pdf:  (id: number)                 => invoke<void>('abrir_pdf_factura', { id }),
};

// ── Cobros ────────────────────────────────────────────────────

export interface CobroRegistrarInput {
  fecha:               string;
  importe:             number; // céntimos
  medio:               string;
  titular_id:          number;
  referencia?:         string | null;
  arrendatario_id?:    number | null;
  notas?:              string | null;
  cuenta_bancaria_id?: number | null;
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

export interface CobroDirectoInput {
  fecha:               string;
  importe:             number; // céntimos
  medio:               string;
  titular_id:          number;
  arrendatario_id?:    number | null;
  referencia?:         string | null;
  notas?:              string | null;
  factura_id:          number;
  cuenta_bancaria_id?: number | null;
}

export const cobros = {
  listar:    (titularId?: number | null) => invoke<CobroListItem[]>('listar_cobros', { titularId: titularId ?? null }),
  registrar: (data: CobroRegistrarInput) => invoke<CobroListItem>('registrar_cobro', { data }),
  obtener:   (id: number)                     => invoke<CobroListItem>('obtener_cobro', { id }),
  anular:    (id: number, motivo?: string)    => invoke<void>('anular_cobro', { id, motivo: motivo ?? null }),
  eliminar:  (id: number)                     => invoke<void>('eliminar_cobro', { id }),
  asignaciones: (cobroId: number)             => invoke<CobroAsignacionItem[]>('listar_asignaciones_cobro', { cobroId }),
  asignar:   (data: AsignarCobroInput)        => invoke<void>('asignar_cobro', { data }),
  anular_asignacion: (id: number, motivo?: string) => invoke<void>('anular_asignacion_cobro', { id, motivo: motivo ?? null }),
  cobrarDirecto: (data: CobroDirectoInput)    => invoke<CobroListItem>('cobrar_factura_directo', { data }),
};

// ── Proveedores ───────────────────────────────────────────────

export type RolCuentaProveedor = 'gasto' | 'acreedor';

export interface CuentaProveedorItem {
  cuenta_contable_id: number;
  codigo:             string;
  nombre:             string;
}

export interface CuentaBancariaRef {
  cuenta_bancaria_id: number;
  alias:              string;
  iban:               string;
}

export const proveedores = {
  listar:   ()                               => invoke<Proveedor[]>('listar_proveedores'),
  obtener:  (id: number)                     => invoke<Proveedor>('obtener_proveedor', { id }),
  crear:    (data: ProveedorInput)           => invoke<Proveedor>('crear_proveedor', { data }),
  actualizar:(id: number, data: Partial<ProveedorInput>) => invoke<Proveedor>('actualizar_proveedor', { id, data }),
  archivar: (id: number)                     => invoke<void>('archivar_proveedor', { id }),
  eliminar: (id: number)                     => invoke<void>('eliminar_proveedor', { id }),
  obtenerCuenta: (proveedorId: number, titularId: number, rol: RolCuentaProveedor) =>
    invoke<CuentaProveedorItem | null>('obtener_cuenta_proveedor', { proveedorId, titularId, rol }),
  guardarCuenta: (proveedorId: number, titularId: number, rol: RolCuentaProveedor, cuentaContableId: number | null) =>
    invoke<void>('guardar_cuenta_proveedor', { proveedorId, titularId, rol, cuentaContableId }),
  obtenerCuentaBancaria: (proveedorId: number, titularId: number) =>
    invoke<CuentaBancariaRef | null>('obtener_cuenta_bancaria_proveedor', { proveedorId, titularId }),
  guardarCuentaBancaria: (proveedorId: number, titularId: number, cuentaBancariaId: number | null) =>
    invoke<void>('guardar_cuenta_bancaria_proveedor', { proveedorId, titularId, cuentaBancariaId }),
};

export interface CuentaClienteArrendatario {
  cuenta_contable_id: number;
  codigo:             string;
  nombre:             string;
}

export const arrendatariosContabilidad = {
  obtenerCuenta: (arrendatarioId: number, titularId: number) =>
    invoke<CuentaClienteArrendatario | null>('obtener_cuenta_cliente_arrendatario', { arrendatarioId, titularId }),
  guardarCuenta: (arrendatarioId: number, titularId: number, cuentaContableId: number | null) =>
    invoke<void>('guardar_cuenta_cliente_arrendatario', { arrendatarioId, titularId, cuentaContableId }),
  obtenerCuentaBancaria: (arrendatarioId: number, titularId: number) =>
    invoke<CuentaBancariaRef | null>('obtener_cuenta_bancaria_arrendatario', { arrendatarioId, titularId }),
  guardarCuentaBancaria: (arrendatarioId: number, titularId: number, cuentaBancariaId: number | null) =>
    invoke<void>('guardar_cuenta_bancaria_arrendatario', { arrendatarioId, titularId, cuentaBancariaId }),
};

// ── Gastos ────────────────────────────────────────────────────

export interface GastoLineaInput {
  concepto?: string | null;
  base:      number;  // céntimos
  tipo_iva:  number;  // centésimas (2100 = 21 %)
}

export interface GastoRegistrarInput {
  tipo_documento:    string;
  proveedor_id?:     number | null;
  numero_documento?: string | null;
  fecha_documento?:  string | null;
  fecha_vencimiento?: string | null;
  descripcion?:      string | null;
  titular_id:        number | null; // null → se deduce del inmueble_id (ver registrar_gasto)
  lineas:            GastoLineaInput[];
  retencion?:        number;  // céntimos
  cuenta_contable_id?: number | null;
  cuenta_retencion_id?: number | null;
  notas?:            string | null;
  categoria_id?:     number | null;
  inmueble_id?:      number | null;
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
  proveedor_id:       number | null;
  contabilizado:      boolean;
  categoria_id:       number | null;
  categoria_nombre:   string | null;
}

export interface GastoLineaItem {
  id:        number;
  concepto:  string | null;
  base:      number; // céntimos
  tipo_iva:  number; // centésimas
  cuota_iva: number; // céntimos
  posicion:  number;
}

export interface GastoDetalle {
  id:                number;
  tipo_documento:    string;
  proveedor_id:      number | null;
  numero_documento:  string | null;
  fecha_documento:   string | null;
  fecha_vencimiento: string | null;
  descripcion:       string | null;
  retencion:         number; // céntimos
  notas:             string | null;
  lineas:            GastoLineaItem[];
  categoria_id:      number | null;
  inmueble_id:       number | null;
}

export const gastos = {
  listar:    (titularId?: number | null) => invoke<GastoListItem[]>('listar_gastos', { titularId: titularId ?? null }),
  registrar: (data: GastoRegistrarInput)  => invoke<GastoListItem>('registrar_gasto', { data }),
  obtener:   (id: number)                 => invoke<GastoDetalle>('obtener_gasto', { id }),
  actualizar:(id: number, data: GastoRegistrarInput) => invoke<GastoListItem>('actualizar_gasto', { id, data }),
  contabilizar: (id: number, cuentaContableId?: number | null, cuentaRetencionId?: number | null) =>
    invoke<void>('contabilizar_gasto', { id, cuentaContableId: cuentaContableId ?? null, cuentaRetencionId: cuentaRetencionId ?? null }),
};

// ── Pagos ─────────────────────────────────────────────────────

export interface PagoRegistrarInput {
  fecha:               string;
  importe:             number; // céntimos
  medio:               string;
  titular_id:          number;
  referencia?:         string | null;
  proveedor_id?:       number | null;
  notas?:              string | null;
  cuenta_bancaria_id?: number | null;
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

export interface PagoDirectoInput {
  fecha:               string;
  importe:             number; // céntimos
  medio:               string;
  titular_id:          number;
  referencia?:         string | null;
  notas?:              string | null;
  gasto_id:            number;
  cuenta_bancaria_id?: number | null;
}

export const pagos = {
  listar:    (titularId?: number | null) => invoke<PagoListItem[]>('listar_pagos', { titularId: titularId ?? null }),
  registrar: (data: PagoRegistrarInput)  => invoke<PagoListItem>('registrar_pago', { data }),
  obtener:   (id: number)                     => invoke<PagoListItem>('obtener_pago', { id }),
  anular:    (id: number, motivo?: string)    => invoke<void>('anular_pago', { id, motivo: motivo ?? null }),
  asignaciones: (pagoId: number)              => invoke<PagoAsignacionItem[]>('listar_asignaciones_pago', { pagoId }),
  asignar:   (data: AsignarPagoInput)         => invoke<void>('asignar_pago', { data }),
  anular_asignacion: (id: number, motivo?: string) => invoke<void>('anular_asignacion_pago', { id, motivo: motivo ?? null }),
  pagarDirecto: (data: PagoDirectoInput)      => invoke<PagoListItem>('pagar_gasto_directo', { data }),
};

// ── Previsiones ───────────────────────────────────────────────

/** Forma real devuelta por listar_previsiones. */
export interface PrevisionListItem {
  id:                 number;
  codigo:             string;
  descripcion:        string;
  importe_estimado:   number; // céntimos
  periodicidad:       string;
  fijo_o_variable:    string;
  fecha_inicio:       string;
  fecha_fin:          string | null;
  estado:             string;
  proveedor_id:       number | null;
  proveedor_nombre:   string | null;
  inmueble_id:        number | null;
  inmueble_codigo:    string | null;
  categoria_id:       number | null;
  categoria_nombre:   string | null;
  proxima_ocurrencia: string | null;
  notas:              string | null;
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

export interface PrevisionEdicion {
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
  listar:    ()                              => invoke<PrevisionListItem[]>('listar_previsiones'),
  crear:     (data: PrevisionInput)          => invoke<void>('crear_prevision', { data }),
  editar:    (id: number, data: PrevisionEdicion) => invoke<void>('editar_prevision', { id, data }),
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

export interface FianzaUpdate {
  tipo:            string;
  importe_pactado: number; // céntimos
  mensualidades?:  number | null;
  notas?:          string | null;
}

export interface MovimientoFianzaInput {
  fianza_id: number;
  tipo:      string;
  fecha:     string;
  importe:   number; // céntimos
  motivo?:   string | null;
}

export interface MovimientoFianzaUpdate {
  tipo:      string;
  fecha:     string;
  importe:   number; // céntimos
  motivo?:   string | null;
}

export const fianzas = {
  listar_contrato: (contratoId: number) => invoke<FianzaListItem[]>('listar_fianzas_contrato', { contratoId }),
  crear:           (data: FianzaInput)  => invoke<void>('crear_fianza', { data }),
  actualizar:      (id: number, data: FianzaUpdate) => invoke<void>('actualizar_fianza', { id, data }),
  movimientos:     (fianzaId: number)   => invoke<FianzaMovimientoItem[]>('listar_movimientos_fianza', { fianzaId }),
  registrar_movimiento: (data: MovimientoFianzaInput) => invoke<void>('registrar_movimiento_fianza', { data }),
  actualizar_movimiento: (id: number, data: MovimientoFianzaUpdate) => invoke<void>('actualizar_movimiento_fianza', { id, data }),
  eliminar_movimiento:  (id: number) => invoke<void>('eliminar_movimiento_fianza', { id }),
  eliminar:             (id: number) => invoke<void>('eliminar_fianza', { id }),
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
  archivos_count:      number;
}

export interface ExportResult {
  titulares_exportados: number;
  archivos_exportados:  number;
}

export interface ImportResult {
  titulares_importados: number;
  advertencias:         string[];
}

export const backup = {
  listar_titulares: () =>
    invoke<TitularBackupInfo[]>('listar_titulares_backup'),
  exportar: (titularIds: number[], rutaDestino: string) =>
    invoke<ExportResult>('exportar_backup', { titularIds, rutaDestino }),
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
  cuenta_contable_id: number | null;
}

export interface CuentaBancariaInput {
  titular_id:         number;
  alias:              string;
  iban:                string;
  es_predeterminada:  boolean;
  notas:              string | null;
  cuenta_contable_id: number | null;
}

export const cuentas = {
  listar:     (titularId: number)                      => invoke<CuentaBancaria[]>('listar_cuentas_bancarias', { titularId }),
  crear:      (data: CuentaBancariaInput)               => invoke<CuentaBancaria>('crear_cuenta_bancaria', { data }),
  actualizar: (id: number, data: CuentaBancariaInput)   => invoke<void>('actualizar_cuenta_bancaria', { id, data }),
  eliminar:   (id: number)                              => invoke<void>('eliminar_cuenta_bancaria', { id }),
};

export interface ResumenPeriodo {
  ingresos_mes:    number;
  ingresos_anno:   number;
  num_cobros_mes:  number;
  num_cobros_anno: number;
  gastos_mes:      number;
  gastos_anno:     number;
  num_pagos_mes:   number;
  num_pagos_anno:  number;
  anno_mes:        string;
  anno:            string;
}

export const dashboard = {
  resumen:  (titularId?: number | null) => invoke<ResumenDashboard>('resumen_dashboard', { titularId: titularId ?? null }),
  periodo:  (titularId?: number | null) => invoke<ResumenPeriodo>('resumen_periodo_dashboard', { titularId: titularId ?? null }),
};

// ── Informes ──────────────────────────────────────────────────

export interface InformeFacturacionResumen {
  num_facturas:    number;
  total_facturado: number; // céntimos
  total_cobrado:   number; // céntimos
  total_pendiente: number; // céntimos
}

export interface InformeFacturacionInmueble {
  inmueble_id:  number;
  codigo:       string;
  direccion:    string | null;
  num_facturas: number;
  facturado:    number; // céntimos
  cobrado:      number; // céntimos
  pendiente:    number; // céntimos
}

export interface InformeFacturacionArrendatario {
  arrendatario_id: number;
  nombre:          string;
  num_facturas:    number;
  facturado:       number; // céntimos
  cobrado:         number; // céntimos
  pendiente:       number; // céntimos
}

export interface InformeFacturacion {
  resumen:          InformeFacturacionResumen;
  por_inmueble:     InformeFacturacionInmueble[];
  por_arrendatario: InformeFacturacionArrendatario[];
}

export interface InformeFiltro {
  titularId?: number | null;
  desde?:     string | null;
  hasta?:     string | null;
}

export interface FlujoCajaMes {
  mes:             number; // 1-12
  cobros:          number; // céntimos
  pagos:           number; // céntimos
  neto:            number; // céntimos
  saldo_acumulado: number; // céntimos
}

export interface FlujoCajaMensual {
  anio:         number;
  total_cobros: number; // céntimos
  total_pagos:  number; // céntimos
  total_neto:   number; // céntimos
  meses:        FlujoCajaMes[];
}

export interface InformeGastosResumen {
  num_gastos:      number;
  total_gastado:   number; // céntimos
  total_pagado:    number; // céntimos
  total_pendiente: number; // céntimos
}

export interface InformeGastosCategoria {
  categoria_id: number | null;
  nombre:       string;
  num_gastos:   number;
  total:        number; // céntimos
  pagado:       number; // céntimos
  pendiente:    number; // céntimos
}

export interface InformeGastos {
  resumen:       InformeGastosResumen;
  por_categoria: InformeGastosCategoria[];
}

export interface InformeIrpfInmueble {
  inmueble_id:             number | null; // null → fila "Gastos sin inmueble"
  codigo:                  string;
  direccion:               string | null;
  ingresos_integros:       number; // céntimos
  gastos_deducibles:       number; // céntimos
  rendimiento_neto_previo: number; // céntimos
}

export interface InformeIrpfResumen {
  total_ingresos:         number; // céntimos
  total_gastos:           number; // céntimos
  total_rendimiento:      number; // céntimos
  retenciones_soportadas: number; // céntimos
  gastos_sin_inmueble:    number; // céntimos
}

export interface InformeIrpf {
  anio:         number;
  resumen:      InformeIrpfResumen;
  por_inmueble: InformeIrpfInmueble[];
}

export interface InformeOcupacionInmueble {
  inmueble_id:             number;
  codigo:                  string;
  direccion:               string | null;
  dias_ocupados:           number;
  dias_vacios:             number;
  tasa_ocupacion:          number; // 0-100
  ingresos:                number; // céntimos
  gastos:                  number; // céntimos
  precio_adquisicion:      number | null; // céntimos
  rentabilidad_neta_anual: number | null; // %
  historico_ingresos:      number | null; // céntimos, de antes de usar la app
  historico_gastos:        number | null; // céntimos, de antes de usar la app
  rentabilidad_acumulada_total: number | null; // %, histórico + período (sin anualizar)
}

export interface InformeOcupacionResumen {
  dias_periodo:         number;
  tasa_ocupacion_media: number; // 0-100
  total_ingresos:       number; // céntimos
  total_gastos:         number; // céntimos
}

export interface InformeOcupacion {
  desde:        string;
  hasta:        string;
  resumen:      InformeOcupacionResumen;
  por_inmueble: InformeOcupacionInmueble[];
}

export interface InformeRevisionItem {
  revision_id:         number;
  contrato_id:         number;
  contrato_codigo:     string;
  inmueble_codigo:     string | null;
  inmueble_direccion:  string | null;
  arrendatario_nombre: string | null;
  fecha_efecto:        string;
  indice_referencia:   string | null;
  importe_anterior:    number | null; // céntimos
  importe_nuevo:       number;        // céntimos
  variacion_pct:       number | null;
}

export interface InformeRevisionesResumen {
  num_revisiones:      number;
  variacion_media_pct: number | null;
}

export interface InformeRevisiones {
  resumen:     InformeRevisionesResumen;
  revisiones:  InformeRevisionItem[];
}

export interface Modelo303Tipo {
  tipo_iva: number; // centésimas de % (2100 = 21 %)
  base:     number; // céntimos
  cuota:    number; // céntimos
}

export interface Modelo303 {
  anio:      number;
  trimestre: number;
  desde:     string;
  hasta:     string;

  devengado_por_tipo: Modelo303Tipo[];
  deducible_por_tipo: Modelo303Tipo[];

  base_exenta_no_sujeta:  number; // céntimos
  cuota_iva_no_deducible: number; // céntimos

  total_base_devengada:  number;
  total_cuota_devengada: number;
  total_base_deducible:  number;
  total_cuota_deducible: number;

  resultado_periodo:                number;
  compensacion_periodos_anteriores: number;
  resultado_liquidacion:            number;
  credito_pendiente_siguiente:      number;
}

export const informes = {
  facturacion: (f: InformeFiltro) =>
    invoke<InformeFacturacion>('informe_facturacion', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  facturacionPdf: (f: InformeFiltro) =>
    invoke<void>('exportar_informe_facturacion_pdf', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  flujoCaja: (titularId: number | null | undefined, anio: number) =>
    invoke<FlujoCajaMensual>('informe_flujo_caja', { titularId: titularId ?? null, anio }),
  flujoCajaPdf: (titularId: number | null | undefined, anio: number) =>
    invoke<void>('exportar_informe_flujo_caja_pdf', { titularId: titularId ?? null, anio }),
  gastos: (f: InformeFiltro) =>
    invoke<InformeGastos>('informe_gastos', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  gastosPdf: (f: InformeFiltro) =>
    invoke<void>('exportar_informe_gastos_pdf', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  irpf: (titularId: number | null | undefined, anio: number) =>
    invoke<InformeIrpf>('informe_irpf', { titularId: titularId ?? null, anio }),
  irpfPdf: (titularId: number | null | undefined, anio: number) =>
    invoke<void>('exportar_informe_irpf_pdf', { titularId: titularId ?? null, anio }),
  ocupacion: (f: InformeFiltro) =>
    invoke<InformeOcupacion>('informe_ocupacion', {
      titularId: f.titularId ?? null, desde: f.desde, hasta: f.hasta,
    }),
  ocupacionPdf: (f: InformeFiltro) =>
    invoke<void>('exportar_informe_ocupacion_pdf', {
      titularId: f.titularId ?? null, desde: f.desde, hasta: f.hasta,
    }),
  revisiones: (f: InformeFiltro) =>
    invoke<InformeRevisiones>('informe_revisiones', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  revisionesPdf: (f: InformeFiltro) =>
    invoke<void>('exportar_informe_revisiones_pdf', {
      titularId: f.titularId ?? null, desde: f.desde ?? null, hasta: f.hasta ?? null,
    }),
  modelo303: (titularId: number, anio: number, trimestre: number) =>
    invoke<Modelo303>('informe_modelo_303', { titularId, anio, trimestre }),
};

// ── Archivos recientes ────────────────────────────────────────

export interface ArchivoReciente {
  ruta:            string;
  nombre:          string;
  ultima_apertura: string;
  existe:          boolean;
}

export const archivos = {
  listar:  ()                  => invoke<ArchivoReciente[]>('listar_archivos_recientes'),
  abrir:   (ruta: string)      => invoke<ArchivoReciente>('abrir_archivo', { ruta }),
  quitar:  (ruta: string)      => invoke<void>('quitar_archivo_reciente', { ruta }),
};

// ── Contabilidad ──────────────────────────────────────────────

export type RolFiscal = 'iva_repercutido' | 'iva_soportado' | 'retencion_practicada' | 'retencion_soportada';

export interface CuentaContableItem {
  id:         number;
  titular_id: number;
  codigo:     string;
  nombre:     string;
  naturaleza: 'deudora' | 'acreedora';
  grupo:      number;
  activa:     boolean;
  rol_fiscal: RolFiscal | null;
}

export interface CuentaContableInput {
  codigo:     string;
  nombre:     string;
  naturaleza: 'deudora' | 'acreedora';
  grupo:      number;
  rol_fiscal?: RolFiscal | null;
}

export interface ApunteExtractoItem {
  asiento_id: number;
  fecha:      string;
  numero:     number | null;
  concepto:   string;
  estado:     string;
  debe:       number; // céntimos
  haber:      number; // céntimos
}

export interface ApunteLinea {
  id:             number;
  cuenta_codigo:  string;
  cuenta_nombre:  string;
  concepto_linea: string | null;
  debe:           number;
  haber:          number;
}

export interface AsientoConLineas {
  id:          number;
  titular_id:  number;
  ejercicio:   number;
  numero:      number | null;
  fecha:       string;
  concepto:    string;
  origen:      'manual' | 'factura' | 'gasto' | 'cobro' | 'pago' | 'reversa';
  estado:      'borrador' | 'confirmado' | 'anulado';
  total_debe:  number;
  total_haber: number;
  apuntes:     ApunteLinea[];
}

export interface VecinosAsiento { anterior: number | null; siguiente: number | null; }

export interface AsientoListItem {
  id:          number;
  titular_id:  number;
  ejercicio:   number;
  numero:      number | null;
  fecha:       string;
  concepto:    string;
  origen:      'manual' | 'factura' | 'gasto' | 'cobro' | 'pago' | 'reversa';
  estado:      'borrador' | 'confirmado' | 'anulado';
  total_debe:  number; // céntimos
  total_haber: number; // céntimos
}

export interface ApunteItem {
  id:             number;
  cuenta_id:      number;
  cuenta_codigo:  string;
  cuenta_nombre:  string;
  debe:           number; // céntimos
  haber:          number; // céntimos
  concepto_linea: string | null;
  orden:          number;
}

export interface AsientoDetalle {
  id:               number;
  titular_id:       number;
  ejercicio:        number;
  numero:           number | null;
  fecha:            string;
  concepto:         string;
  origen:           string;
  estado:           string;
  motivo_anulacion: string | null;
  apuntes:          ApunteItem[];
}

export interface NuevoAsientoManualInput {
  titular_id: number;
  fecha:      string;
  concepto:   string;
}

export interface ApunteInput {
  cuenta_id:      number;
  debe:           number; // céntimos
  haber:          number; // céntimos
  concepto_linea?: string | null;
}

export interface ListarAsientosFiltro {
  titularId: number;
  desde?:    string | null;
  hasta?:    string | null;
  origen?:   string | null;
  cuentaId?: number | null;
  estado?:   string | null;
}

export const contabilidad = {
  listarPlanCuentas: (titularId: number, incluirInactivas?: boolean) =>
    invoke<CuentaContableItem[]>('listar_plan_cuentas', { titularId, incluirInactivas: incluirInactivas ?? null }),
  crearCuenta: (titularId: number, data: CuentaContableInput) =>
    invoke<CuentaContableItem>('crear_cuenta_contable', { titularId, data }),
  actualizarCuenta: (id: number, data: CuentaContableInput) =>
    invoke<void>('actualizar_cuenta_contable', { id, data }),
  archivarCuenta: (id: number) => invoke<void>('archivar_cuenta_contable', { id }),
  restaurarCuenta: (id: number) => invoke<void>('restaurar_cuenta_contable', { id }),
  eliminarCuenta: (id: number) => invoke<void>('eliminar_cuenta_contable', { id }),
  extractoCuenta: (cuentaId: number, desde?: string, hasta?: string) =>
    invoke<ApunteExtractoItem[]>('listar_apuntes_cuenta', { cuentaId, desde: desde ?? null, hasta: hasta ?? null }),
  exportarLibroMayorPdf: (cuentaId: number, desde?: string, hasta?: string) =>
    invoke<void>('exportar_libro_mayor_pdf', { cuentaId, desde: desde ?? null, hasta: hasta ?? null }),

  activar:    (titularId: number) => invoke<void>('activar_contabilidad', { titularId }),
  desactivar: (titularId: number) => invoke<void>('desactivar_contabilidad', { titularId }),

  crearAsiento: (data: NuevoAsientoManualInput) => invoke<AsientoDetalle>('crear_asiento_manual', { data }),
  obtenerAsiento: (id: number) => invoke<AsientoDetalle>('obtener_asiento', { id }),
  buscarAsientoPorNumero: (titularId: number, numero: number) =>
    invoke<AsientoDetalle | null>('buscar_asiento_por_numero', { titularId, numero }),
  vecinosAsiento: (titularId: number, numero: number) =>
    invoke<VecinosAsiento>('vecinos_asiento', { titularId, numero }),
  listarAsientos: (f: ListarAsientosFiltro) =>
    invoke<AsientoListItem[]>('listar_asientos', {
      titularId: f.titularId, desde: f.desde ?? null, hasta: f.hasta ?? null,
      origen: f.origen ?? null, cuentaId: f.cuentaId ?? null, estado: f.estado ?? null,
    }),
  listarAsientosConLineas: (f: Omit<ListarAsientosFiltro, 'cuentaId'>) =>
    invoke<AsientoConLineas[]>('listar_asientos_con_lineas', {
      titularId: f.titularId, desde: f.desde ?? null, hasta: f.hasta ?? null,
      origen: f.origen ?? null, estado: f.estado ?? null,
    }),
  actualizarCabecera: (id: number, fecha: string, concepto: string) =>
    invoke<void>('actualizar_cabecera_asiento', { id, fecha, concepto }),
  actualizarConcepto: (id: number, concepto: string) =>
    invoke<void>('actualizar_concepto_asiento', { id, concepto }),
  actualizarConceptoApunte: (id: number, conceptoLinea: string | null) =>
    invoke<void>('actualizar_concepto_apunte', { id, conceptoLinea }),
  agregarApunte: (asientoId: number, data: ApunteInput) =>
    invoke<ApunteItem>('agregar_apunte', { asientoId, data }),
  actualizarApunte: (id: number, data: ApunteInput) => invoke<void>('actualizar_apunte', { id, data }),
  eliminarApunte: (id: number) => invoke<void>('eliminar_apunte', { id }),
  eliminarManual: (id: number) => invoke<void>('eliminar_asiento_manual', { id }),
  confirmar: (id: number) => invoke<void>('confirmar_asiento', { id }),
  anular: (id: number, motivo?: string) => invoke<number>('anular_asiento', { id, motivo: motivo ?? null }),

  exportarLibroDiario: (titularId: number, ruta: string, desde?: string, hasta?: string) =>
    invoke<number>('exportar_libro_diario', {
      data: { titular_id: titularId, ruta, desde: desde ?? null, hasta: hasta ?? null },
    }),
  exportarLibroDiarioPdf: (titularId: number, items: AsientoConLineas[], desde?: string, hasta?: string) =>
    invoke<void>('exportar_libro_diario_pdf', {
      titularId, items, desde: desde ?? null, hasta: hasta ?? null,
    }),
  exportarPlanCuentasPdf: (titularId: number, incluirInactivas?: boolean) =>
    invoke<void>('exportar_plan_cuentas_pdf', { titularId, incluirInactivas: incluirInactivas ?? null }),
  exportarAsientoPdf: (id: number) => invoke<void>('exportar_asiento_pdf', { id }),
};

