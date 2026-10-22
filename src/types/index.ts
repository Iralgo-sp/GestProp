// ── Tipos base ───────────────────────────────────────────────

export type EstadoArchivo = 'activo' | 'archivado';
export type TipoPersona   = 'fisica' | 'juridica';
export type Medio         = 'transferencia' | 'recibo' | 'efectivo' | 'bizum' | 'cheque' | 'otro';
export type Periodicidad  = 'mensual' | 'trimestral' | 'semestral' | 'anual' | 'puntual';

// ── Titular ──────────────────────────────────────────────────

export type RegimenIva       = 'general' | 'simplificado' | 'recargo_equivalencia' | 'exento' | 'otro';
export type DeducibilidadIva = 'total' | 'no_deducible' | 'prorrata' | 'pendiente';

export interface Titular {
  id:                number;
  codigo:            string;
  tipo_persona:      TipoPersona;
  nombre:            string;
  nif:               string | null;
  nombre_comercial:  string | null;
  telefono:          string | null;
  email:             string | null;
  direccion:         string | null;
  cp:                string | null;
  municipio:         string | null;
  provincia:         string | null;
  domicilio_fiscal:  string | null;
  pais_residencia:   string;
  regimen_iva:       RegimenIva;
  deducibilidad_iva: DeducibilidadIva;
  email_facturacion: string | null;
  logotipo_ruta:     string | null;
  idioma:            string;
  plazo_pago_dias:   number;
  carpeta_documentos: string | null;
  contabilidad_activa: boolean;
  estado:            EstadoArchivo;
  notas:             string | null;
  creado_en:         string;
  modificado_en:     string;
  archivado_en:      string | null;
}

export type TitularInput = Omit<Titular, 'id' | 'codigo' | 'creado_en' | 'modificado_en' | 'contabilidad_activa'>;

export interface ProrrataTitular {
  id:                       number;
  titular_id:               number;
  ejercicio:                number;
  porcentaje_provisional:   number; // centésimas
  porcentaje_definitivo:    number | null;
  notas:                    string | null;
}

// ── Serie de factura ─────────────────────────────────────────

export type TipoSerie = 'ordinaria' | 'rectificativa';

export interface SerieFatura {
  id:             number;
  titular_id:     number;
  codigo:         string;
  prefijo:        string;
  tipo:           TipoSerie;
  ejercicio:      number;
  ultimo_numero:  number;
  activa:         boolean;
}

// ── Inmueble ─────────────────────────────────────────────────

export type TipoInmueble = 'vivienda' | 'local' | 'oficina' | 'garaje' | 'trastero' | 'almacen' | 'terreno' | 'otro';
export type UsoFiscal    = 'vivienda' | 'no_vivienda';
export type EstadoManualInmueble = 'reservado' | 'no_disponible' | 'archivado';
export type EstadoOcupacion = 'alquilado' | 'disponible' | 'reservado' | 'no_disponible' | 'archivado';

export interface Inmueble {
  id:                 number;
  codigo:             string;
  nombre:             string | null;
  tipo:               TipoInmueble;
  direccion:          string;
  cp:                 string | null;
  municipio:          string | null;
  provincia:          string | null;
  comunidad_autonoma: string | null;
  ref_catastral:      string | null;
  ref_registral:      string | null;
  superficie_m2:      number | null;
  superficie_util_m2: number | null;
  descripcion:        string | null;
  uso_fiscal:         UsoFiscal;
  estado_manual:      EstadoManualInmueble | null;
  motivo_estado:      string | null;
  fecha_estado:       string | null;
  notas:              string | null;
  creado_en:          string;
  modificado_en:      string;
  archivado_en:       string | null;
  /** Ingresos/gastos acumulados antes de dar de alta el inmueble en la app
   * (p. ej. llevaba años alquilado) — base para la rentabilidad histórica. */
  historico_ingresos: number | null; // céntimos
  historico_gastos:   number | null; // céntimos
  // calculado
  estado_ocupacion?:  EstadoOcupacion;
  titular_actual?:    Pick<Titular, 'id' | 'codigo' | 'nombre'> | null;
}

export type InmuebleInput = Omit<Inmueble, 'id' | 'codigo' | 'creado_en' | 'modificado_en' | 'estado_ocupacion' | 'titular_actual'>;

export interface Titularidad {
  id:                   number;
  inmueble_id:          number;
  titular_id:           number;
  fecha_inicio:         string;
  fecha_fin:            string | null;
  fecha_adquisicion:    string | null;
  precio_adquisicion:   number | null; // céntimos
  gastos_adquisicion:   number | null; // céntimos
  notario:              string | null;
  promotora:            string | null;
  notas:                string | null;
  // joins
  titular?:             Pick<Titular, 'id' | 'codigo' | 'nombre'>;
}

// ── Arrendatario ─────────────────────────────────────────────

export interface Arrendatario {
  id:                 number;
  codigo:             string;
  tipo_persona:       TipoPersona;
  nombre:             string;
  nif:                string | null;
  nombre_comercial:   string | null;
  es_empresario:      boolean;
  telefono:           string | null;
  email:              string | null;
  direccion:          string | null;
  cp:                 string | null;
  municipio:          string | null;
  provincia:          string | null;
  domicilio_fiscal:   string | null;
  pais_residencia:    string;
  idioma:             string;
  email_facturacion:  string | null;
  forma_pago:         string;
  iban:               string | null;
  iva_defecto:        number | null; // centésimas
  retencion_defecto:  number | null; // centésimas
  estado:             EstadoArchivo;
  notas:              string | null;
  creado_en:          string;
  modificado_en:      string;
  archivado_en:       string | null;
}

export type ArrendatarioInput = Omit<Arrendatario, 'id' | 'codigo' | 'creado_en' | 'modificado_en'>;

export interface Contacto {
  id:           number;
  entidad_tipo: 'arrendatario' | 'proveedor';
  entidad_id:   number;
  nombre:       string;
  funcion:      string | null;
  telefono:     string | null;
  email:        string | null;
  notas:        string | null;
}

// ── Contrato ─────────────────────────────────────────────────

export type TipoContrato   = 'vivienda_habitual' | 'temporada' | 'uso_distinto' | 'garaje' | 'otro';
export type EstadoContrato = 'borrador' | 'pendiente_inicio' | 'activo' | 'finalizado' | 'resuelto' | 'cancelado';
export type ModalidadFactura = 'conjunta' | 'individual';

export interface Contrato {
  id:                         number;
  codigo:                     string;
  ref_externa:                string | null;
  tipo:                       TipoContrato;
  fecha_firma:                string | null;
  fecha_inicio:               string;
  fecha_fin_prevista:         string | null;
  fecha_posesion:             string | null;
  fecha_fin_real:             string | null;
  motivo_fin:                 string | null;
  estado:                     EstadoContrato;
  modalidad_factura:          ModalidadFactura;
  serie_factura_id:           number | null;
  dia_vencimiento:            number;
  plazo_pago_dias:            number;
  forma_pago:                 string;
  primer_periodo_facturable:  string | null;
  prorratear_primer_mes:      boolean;
  iva_defecto:                number; // centésimas
  retencion_defecto:          number; // centésimas
  notas:                      string | null;
  creado_en:                  string;
  modificado_en:              string;
  // joins
  inmueble_principal?:        Pick<Inmueble, 'id' | 'codigo' | 'nombre' | 'tipo' | 'direccion'>;
  arrendatarios?:             Pick<Arrendatario, 'id' | 'codigo' | 'nombre'>[];
}

export type ContratoInput = Omit<Contrato, 'id' | 'creado_en' | 'modificado_en' | 'inmueble_principal' | 'arrendatarios'>;

export interface ContratoInmueble {
  id:           number;
  contrato_id:  number;
  inmueble_id:  number;
  es_principal: boolean;
  fecha_inicio: string;
  fecha_fin:    string | null;
  notas:        string | null;
}

export type ConceptoCondicion = 'renta' | 'comunidad' | 'ibi' | 'suministros' | 'otro';
export type CriterioReparto   = 'participacion' | 'especifico';

export interface ContratoCondicion {
  id:               number;
  contrato_id:      number;
  concepto:         ConceptoCondicion;
  descripcion:      string | null;
  importe:          number; // céntimos
  periodicidad:     Periodicidad;
  fecha_efecto:     string;
  fecha_acuerdo:    string | null;
  criterio_reparto: CriterioReparto;
  motivo:           string | null;
  documento_id:     number | null;
}

export interface ContratoParticipante {
  id:               number;
  contrato_id:      number;
  arrendatario_id:  number;
  fecha_desde:      string;
  fecha_hasta:      string | null;
  porcentaje:       number; // centésimas
  recibe_factura:   boolean;
  obligado_pago:    boolean;
  // join
  arrendatario?:    Pick<Arrendatario, 'id' | 'codigo' | 'nombre'>;
}

export interface RevisionRenta {
  id:                 number;
  contrato_id:        number;
  fecha_prevista:     string;
  indice_referencia:  string | null;
  importe_propuesto:  number | null; // céntimos
  importe_confirmado: number | null; // céntimos
  estado:             'pendiente' | 'confirmada' | 'descartada';
  motivo:             string | null;
  condicion_id:       number | null;
  creado_en:          string;
}

// ── Factura ───────────────────────────────────────────────────

export type EstadoFactura     = 'borrador' | 'emitida' | 'cobro_parcial' | 'cobrada' | 'rectificada' | 'anulada';
export type ConceptoLinea     = 'renta' | 'gasto_repercutido' | 'ajuste' | 'descuento' | 'otro';
export type CalificacionIva   = 'gravada' | 'exenta' | 'no_sujeta' | 'otro';

export interface Factura {
  id:                     number;
  codigo:                 string;
  serie_id:               number | null;
  numero:                 number | null;
  numero_completo:        string | null;
  titular_id:             number;
  contrato_id:            number | null;
  inmueble_id:            number | null;
  fecha_emision:          string | null;
  fecha_operacion:        string | null;
  periodo_desde:          string | null;
  periodo_hasta:          string | null;
  fecha_vencimiento:      string | null;
  estado:                 EstadoFactura;
  es_rectificativa:       boolean;
  factura_rectificada_id: number | null;
  motivo_rectificacion:   string | null;
  snapshot_emisor:        string | null; // JSON
  snapshot_destinatario:  string | null; // JSON
  base_total:             number; // céntimos
  cuota_iva_total:        number; // céntimos
  retencion_total:        number; // céntimos
  total:                  number; // céntimos
  pdf_ruta:               string | null;
  pdf_hash:               string | null;
  notas:                  string | null;
  creado_en:              string;
  modificado_en:          string;
  // calculado
  cobrado_total?:         number; // céntimos
  pendiente?:             number; // céntimos
}

export interface FacturaLinea {
  id:                   number;
  factura_id:           number;
  orden:                number;
  concepto:             ConceptoLinea;
  descripcion:          string | null;
  periodo_desde:        string | null;
  periodo_hasta:        string | null;
  cantidad:             number; // centésimas
  precio_unitario:      number; // céntimos
  base:                 number; // céntimos
  tipo_iva:             number; // centésimas
  cuota_iva:            number; // céntimos
  calificacion_iva:     CalificacionIva;
  tipo_retencion:       number; // centésimas
  cuota_retencion:      number; // céntimos
  condicion_id:         number | null;
  gasto_repercusion_id: number | null;
}

// ── Cobro ─────────────────────────────────────────────────────

export type EstadoCobro = 'sin_asignar' | 'parcial' | 'asignado' | 'anulado';

export interface Cobro {
  id:               number;
  codigo:           string;
  fecha:            string;
  importe:          number; // céntimos
  medio:            Medio;
  referencia:       string | null;
  arrendatario_id:  number | null;
  titular_id:       number;
  estado:           EstadoCobro;
  motivo_anulacion: string | null;
  documento_id:     number | null;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
  // calculado
  asignado_total?:  number; // céntimos
  pendiente?:       number; // céntimos
}

export interface CobroAsignacion {
  id:         number;
  cobro_id:   number;
  factura_id: number;
  importe:    number; // céntimos
  fecha:      string;
  anulada:    boolean;
  motivo:     string | null;
  creado_en:  string;
}

// ── Proveedor ─────────────────────────────────────────────────

export type TipoProveedor = 'empresa' | 'profesional' | 'particular' | 'otro';

export interface Proveedor {
  id:               number;
  codigo:           string;
  tipo:             TipoProveedor;
  nombre:           string;
  nif:              string | null;
  nombre_comercial: string | null;
  telefono:         string | null;
  email:            string | null;
  direccion:        string | null;
  cp:               string | null;
  municipio:        string | null;
  provincia:        string | null;
  domicilio_fiscal: string | null;
  pais_residencia:  string;
  categorias:       number[] | null; // IDs de categoría
  plazo_pago_dias:  number;
  forma_pago:       string;
  iban:             string | null;
  iva_defecto:      number | null; // centésimas
  estado:           EstadoArchivo;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
  archivado_en:     string | null;
}

export type ProveedorInput = Omit<Proveedor, 'id' | 'codigo' | 'creado_en' | 'modificado_en'>;

// ── Gasto ─────────────────────────────────────────────────────

export type TipoDocGasto  = 'factura' | 'factura_simplificada' | 'recibo' | 'tributo' | 'otro';
export type EstadoGasto   = 'borrador' | 'registrado' | 'anulado';
export type RevisionFiscal = 'pendiente' | 'revisado' | 'consultar_asesor';
export type Repercutible  = 'no' | 'si' | 'revisar';

export interface Gasto {
  id:                     number;
  codigo:                 string;
  tipo_documento:         TipoDocGasto;
  proveedor_id:           number | null;
  snapshot_proveedor:     string | null; // JSON
  numero_documento:       string | null;
  fecha_documento:        string | null;
  fecha_recepcion:        string | null;
  fecha_vencimiento:      string | null;
  periodo_desde:          string | null;
  periodo_hasta:          string | null;
  categoria_id:           number | null;
  descripcion:            string | null;
  titular_id:             number;
  base:                   number; // céntimos
  cuota_iva:              number; // céntimos
  otros_impuestos:        number; // céntimos
  retencion:              number; // céntimos
  total:                  number; // céntimos
  iva_deducible:          number; // céntimos
  iva_no_deducible:       number; // céntimos
  revision_fiscal:        RevisionFiscal;
  repercutible:           Repercutible;
  estado:                 EstadoGasto;
  prevision_ocurrencia_id: number | null;
  notas:                  string | null;
  creado_en:              string;
  modificado_en:          string;
  // calculado
  pagado_total?:          number; // céntimos
  pendiente?:             number; // céntimos
}

export interface GastoImputacion {
  id:           number;
  gasto_id:     number;
  inmueble_id:  number;
  importe:      number; // céntimos
  criterio:     'fijo' | 'porcentaje' | 'igualitario' | 'superficie';
}

export interface GastoRepercusion {
  id:                   number;
  gasto_id:             number;
  contrato_id:          number;
  concepto:             string;
  importe_repercutido:  number; // céntimos
  importe_titular:      number; // céntimos
  fecha_prevista:       string | null;
  factura_linea_id:     number | null;
  estado:               'pendiente' | 'facturado' | 'descartado';
}

// ── Pago ──────────────────────────────────────────────────────

export type EstadoPago = 'sin_asignar' | 'parcial' | 'asignado' | 'anulado';

export interface Pago {
  id:               number;
  codigo:           string;
  fecha:            string;
  importe:          number; // céntimos
  medio:            Medio;
  referencia:       string | null;
  proveedor_id:     number | null;
  titular_id:       number;
  estado:           EstadoPago;
  motivo_anulacion: string | null;
  documento_id:     number | null;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
  // calculado
  asignado_total?:  number; // céntimos
  pendiente?:       number; // céntimos
}

export interface PagoAsignacion {
  id:       number;
  pago_id:  number;
  gasto_id: number;
  importe:  number; // céntimos
  fecha:    string;
  anulada:  boolean;
  motivo:   string | null;
  creado_en: string;
}

// ── Previsión ─────────────────────────────────────────────────

export type EstadoPrevision  = 'activa' | 'pausada' | 'finalizada';
export type EstadoOcurrencia = 'pendiente' | 'pospuesta' | 'confirmada' | 'descartada';

export interface PrevisionGasto {
  id:               number;
  codigo:           string;
  descripcion:      string;
  proveedor_id:     number | null;
  inmueble_id:      number | null;
  categoria_id:     number | null;
  importe_estimado: number; // céntimos
  fijo_o_variable:  'fijo' | 'variable';
  periodicidad:     Periodicidad;
  proxima_fecha:    string | null;
  fecha_inicio:     string | null;
  fecha_fin:        string | null;
  estado:           EstadoPrevision;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
}

export interface PrevisionOcurrencia {
  id:             number;
  prevision_id:   number;
  fecha_prevista: string;
  estado:         EstadoOcurrencia;
  fecha_nueva:    string | null;
  motivo:         string | null;
  gasto_id:       number | null;
  creado_en:      string;
}

// ── Fianza ────────────────────────────────────────────────────

export type TipoFianza    = 'fianza_legal' | 'garantia_adicional' | 'aval_bancario' | 'seguro_impago' | 'otro';
export type EstadoFianza  = 'pendiente' | 'recibida' | 'depositada' | 'devuelta' | 'cerrada';
export type TipoMovFianza = 'recibida_inquilino' | 'depositada_organismo' | 'recuperada_organismo' | 'devuelta_inquilino' | 'retenida';

export interface Fianza {
  id:               number;
  contrato_id:      number;
  tipo:             TipoFianza;
  importe_pactado:  number; // céntimos
  mensualidades:    number | null;
  organismo_id:     number | null;
  estado:           EstadoFianza;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
  // calculado
  saldo_inquilino?:  number; // céntimos
  saldo_organismo?:  number; // céntimos
}

export interface FianzaMovimiento {
  id:           number;
  fianza_id:    number;
  tipo:         TipoMovFianza;
  fecha:        string;
  importe:      number; // céntimos
  motivo:       string | null;
  documento_id: number | null;
  creado_en:    string;
}

// ── Documento e incidencia ────────────────────────────────────

export interface Documento {
  id:                 number;
  codigo:             string;
  tipo:               string;
  categoria_id:       number | null;
  nombre:             string;
  fecha_documento:    string | null;
  fecha_caducidad:    string | null;
  fecha_incorporacion: string;
  ruta:               string | null;
  hash_archivo:       string | null;
  sustituido_por_id:  number | null;
  notas:              string | null;
  creado_en:          string;
}

export type EntidadVinculo = 'inmueble' | 'contrato' | 'factura' | 'cobro' | 'gasto' | 'pago' | 'fianza' | 'titular' | 'arrendatario' | 'proveedor' | 'incidencia';

export interface DocumentoVinculo {
  id:           number;
  documento_id: number;
  entidad_tipo: EntidadVinculo;
  entidad_id:   number;
}

export type PrioridadIncidencia = 'baja' | 'normal' | 'alta' | 'urgente';
export type EstadoIncidencia    = 'abierta' | 'en_curso' | 'pendiente_tercero' | 'resuelta' | 'cerrada';

export interface Incidencia {
  id:               number;
  codigo:           string;
  inmueble_id:      number;
  fecha_apertura:   string;
  descripcion:      string;
  prioridad:        PrioridadIncidencia;
  estado:           EstadoIncidencia;
  proveedor_id:     number | null;
  fecha_resolucion: string | null;
  resolucion:       string | null;
  notas:            string | null;
  creado_en:        string;
  modificado_en:    string;
}

// ── Configuración ─────────────────────────────────────────────

export interface Configuracion {
  clave: string;
  valor: string;
  notas: string | null;
}

export interface Categoria {
  id:     number;
  tipo:   'ingreso' | 'gasto' | 'documento' | 'incidencia' | 'servicio';
  codigo: string;
  nombre: string;
  activa: boolean;
  orden:  number;
}

// ── Respuestas paginadas ──────────────────────────────────────

export interface Pagina<T> {
  items:   T[];
  total:   number;
  pagina:  number;
  por_pagina: number;
}

export interface FiltroFecha {
  desde?: string;
  hasta?: string;
}

// ── Utilidades de formato ─────────────────────────────────────

/** Convierte céntimos a euros con 2 decimales */
export function centimosAEuros(centimos: number): number {
  return centimos / 100;
}

/** Convierte centésimas a porcentaje (10000 → 100) */
export function centesimasAPorcentaje(centesimas: number): number {
  return centesimas / 100;
}

/** Sin `Intl`/`toLocaleString`: no es fiable agrupando miles en todos los
 * entornos donde puede correr la app — ver `eur()` en `@/lib/utils`. */
export function formatEur(centimos: number): string {
  const negativo = centimos < 0;
  const abs = Math.round(Math.abs(centimos));
  const euros = Math.floor(abs / 100);
  const decimales = String(abs % 100).padStart(2, '0');
  const conMiles = String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${conMiles},${decimales} €`;
}

export function formatPct(centesimas: number): string {
  return `${(centesimas / 100).toFixed(2).replace('.00', '')} %`;
}
