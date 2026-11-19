// ── Tipos base ───────────────────────────────────────────────

export type EstadoArchivo = 'activo' | 'archivado';
export type TipoPersona   = 'fisica' | 'juridica';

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
  estado:            EstadoArchivo;
  notas:             string | null;
  creado_en:         string;
  modificado_en:     string;
  archivado_en:      string | null;
  smtp_host:         string | null;
  smtp_port:         string | null;
  smtp_usuario:      string | null;
  smtp_password:     string | null;
  smtp_seguridad:    string | null;
  nombre_remitente:  string | null;
  email_remitente:   string | null;
  cuerpo_email:      string | null;
}

export type TitularInput = Omit<Titular, 'id' | 'codigo' | 'creado_en' | 'modificado_en'>;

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
  titulares_activos?: Array<Pick<Titular, 'id' | 'codigo' | 'nombre'> & { porcentaje: number | null }>;
  /** @deprecated usar titulares_activos */
  titular_id?:        number | null;
  /** @deprecated usar titulares_activos */
  titular_nombre?:    string | null;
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
  porcentaje:           number | null; // 0-100 %, null = no especificado
  notario:              string | null;
  promotora:            string | null;
  notas:                string | null;
  // joins
  titular?:             Pick<Titular, 'id' | 'codigo' | 'nombre'>;
  titular_nombre?:      string;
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
  recibe_factura:     boolean;
  estado:             EstadoArchivo;
  notas:              string | null;
  creado_en:          string;
  modificado_en:      string;
  archivado_en:       string | null;
}

export type ArrendatarioInput = Omit<Arrendatario, 'id' | 'codigo' | 'creado_en' | 'modificado_en'>;

// ── Contrato ─────────────────────────────────────────────────

export type TipoContrato   = 'vivienda_habitual' | 'temporada' | 'local_comercial' | 'garaje' | 'otro';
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

