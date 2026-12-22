export type Filtros = {
  desde: string;
  hasta: string;
  mes?: string;
  programa?: string;
  familia?: string;
  gestion?: string;
};

export type FiltrosEcho = {
  desde: string;
  hasta: string;
  mes: string | null;
  programa: string | null;
  familia: string | null;
  gestion: string | null;
};

export type ApiMeta = {
  generado_en: string;
  moneda: string;
  filtros: FiltrosEcho | null;
};

export type Envelope<T> = {
  data: T;
  meta: ApiMeta & Record<string, unknown>;
};

export type MetaData = {
  rango: { min: string | null; max: string | null; dias: number };
  semanas?: string[];
  meses: string[];
  programas: string[];
  familias: string[];
  gestiones: string[];
  vistas: { id: string; nombre: string; desde: string; hasta: string }[];
  totales: { registros: number; materiales: number; motivos: number };
  ultima_carga: {
    id: number;
    archivo: string;
    creada_en: string;
  } | null;
};

export type Kpis = {
  merma_total: string;
  eventos: number;
  ticket_promedio: string;
  merma_controlable: string;
  controlable_pct: number;
  pallets_equiv: string;
  skus_con_merma: number;
  skus_total: number;
  semana_pico: { semana_iso: number; costo: string } | null;
  variacion_ultima_semana: number | null;
};

export type SerieMensual = {
  mes: string;
  eventos: number;
  costo: string;
  participacion: string;
};

export type SerieSemanal = {
  semana_iso: number;
  inicio: string;
  eventos: number;
  costo: string;
  wow_costo?: string | null;
  wow_pct?: number | null;
  es_atipica: boolean;
  es_parcial: boolean;
  dias_en_rango: number;
};

export type FilaResumenSemanal = {
  codigo: number;
  descripcion: string;
  um: string;
  eventos: number;
  cantidad: string;
};

export type ResumenSemanal = {
  semanas: number;
  promedio: string;
  promedio_ajustado: string;
  umbral: string;
};

export type FilaCorte = {
  clave: string;
  etiqueta: string;
  gestion: string | null;
  eventos: number;
  costo: string;
  participacion: string;
  orden: number;
  pallets_equiv?: string;
};

export type FilaPareto = {
  rank: number;
  codigo: number;
  descripcion: string;
  familia: string;
  programa: string;
  eventos: number;
  cantidad: string;
  costo: string;
  participacion: string;
  acumulado: string;
  clase_abc: string;
  prioridad: string;
};

export type ResumenPareto = {
  skus: number;
  clase_a: number;
  clase_b: number;
  clase_c: number;
  costo_top: string;
  participacion_top: string;
  costo_clase_a: string;
  participacion_clase_a: string;
};

export type Proyeccion = {
  parametros: {
    acumulado: string;
    semanas_observadas: number;
    promedio_global: string;
    promedio_ajustado: string;
    semanas_excluidas: number[];
    semanas_parciales: number[];
    semanas_restantes: number;
    meta_reduccion: number;
    proporcion_controlable: string;
  };
  escenarios: {
    id: string;
    nombre: string;
    tasa: string;
    proyeccion_6s: string;
    cierre: string;
    ahorro: string;
  }[];
};

export type Alerta = {
  id: string;
  severidad: "alta" | "media" | "baja";
  icono: string;
  titulo: string;
  detalle: string;
  valor: string;
  formato: "moneda" | "porcentaje";
  eventos: number;
  accion?: { texto: string; filtro: string };
};

export type Registro = {
  id: number;
  fecha: string;
  semana_iso: number;
  mes: string;
  codigo_material: number;
  descripcion: string;
  familia: string;
  programa: string;
  cantidad: string;
  um: string;
  motivo: string;
  gestion: string;
  area_responsable: string;
  valor_unitario: string;
  unidades_por_pallet: number;
  pallets_equiv: string;
  costo_total: string;
  es_duplicado: boolean;
  origen_fila: number | null;
};

export type Pagina = {
  page: number;
  per_page: number;
  total: number;
  pages: number;
};

export type Salud = {
  estado: string;
  db: string;
  version: string;
  carga_requiere_token: boolean;
  ultima_carga: string | null;
};

export type ReporteCarga = {
  archivo: string;
  hash: string;
  modo: "append" | "replace";
  hojas?: string[];
  leidas: number;
  insertadas: number;
  omitidas_por_existir: number;
  duplicadas: number;
  errores: number;
  observaciones: number;
  filas_observadas: number;
  desde: string | null;
  hasta: string | null;
  costo_total: string;
  por_estado: { ok: number; observada: number; error: number };
  motivos_alias: { motivo: string; filas: number[]; costo: string }[];
  motivos_no_catalogados: { motivo: string; filas: number[]; costo: string }[];
  posibles_duplicados: {
    fecha: string;
    codigo: number;
    cantidad: string;
    filas: number[];
    costo_extra: string;
  }[];
  detalle_errores: { fila: number; codigo: string; mensaje: string }[];
  detalle_observaciones: { fila: number; codigo: string; mensaje: string }[];
  duracion_ms: number;
  ya_cargado?: boolean;
};

export type CatalogoMaterial = {
  codigo: number;
  descripcion: string;
  um: string;
  familia: string;
  programa: string;
  valor_unitario: string;
};

export type CatalogoMotivo = {
  codigo: string;
  categoria: string;
  area_responsable: string;
  gestionabilidad: string;
  accion_correctiva: string | null;
};

export type Catalogos = {
  materiales: CatalogoMaterial[];
  motivos: CatalogoMotivo[];
};

export type RegistroManualVista = {
  fecha: string;
  semana_iso: number;
  codigo_material: number;
  cantidad: string;
  motivo: string;
  motivo_original: string;
  valor_unitario: string;
  costo_total: string;
  pallets_equiv: string;
  observaciones: ObservacionRegistro[];
  duplicado: boolean;
};

export type RegistroManualEntrada = {
  fecha: string;
  codigo_material: number;
  cantidad: string;
  motivo: string;
};

export type ObservacionRegistro = {
  codigo: string;
  mensaje: string;
};

export type RegistroManualCreado = {
  carga_id: number;
  registro: Registro;
  observaciones: ObservacionRegistro[];
};

export type CargaHistorial = {
  id: number;
  archivo: string;
  filas_leidas: number;
  filas_insertadas: number;
  filas_duplicadas: number;
  filas_observadas: number;
  desde: string | null;
  hasta: string | null;
  estado: string;
  costo_total: string | null;
  modo: string | null;
  creada_en: string;
};

export type SnapshotRegistro = {
  fecha: string;
  semana_iso: number;
  mes: string;
  codigo_material: number;
  descripcion: string;
  cantidad: string;
  um: string;
  motivo: string;
  motivo_original: string | null;
  valor_unitario: string;
  costo_total: string;
  origen_fila: number | null;
  carga_id?: number;
};

export type AccionHistorial = "crear" | "editar" | "eliminar";

export type CambioHistorial = {
  id: number;
  fact_id: number;
  codigo_material: number;
  descripcion: string;
  accion: AccionHistorial;
  datos_anteriores: SnapshotRegistro | null;
  datos_nuevos: SnapshotRegistro | null;
  cambiado_en: string;
};

export type EdicionRegistroEntrada = {
  fecha?: string;
  codigo_material?: number;
  cantidad?: string;
  motivo?: string;
};

export type RegistroEditado = {
  registro: Registro;
  observaciones: ObservacionRegistro[];
};

export type HistorialProductoRespuesta = {
  data: CambioHistorial[];
  meta: ApiMeta & { material: CatalogoMaterial };
  page: Pagina;
};

export const PRIORIDADES_ACCION = ["Alta", "Media", "Baja"] as const;
export const ESTADOS_ACCION = [
  "Pendiente",
  "En proceso",
  "En revisión",
  "Completada",
  "Cancelada",
] as const;

export type PrioridadAccion = (typeof PRIORIDADES_ACCION)[number];

export type EstadoAccion = (typeof ESTADOS_ACCION)[number];

export type AccionCorrectiva = {
  id: number;
  titulo: string;
  motivo_codigo: string | null;
  codigo_material: number | null;
  familia: string | null;
  area_responsable: string;
  responsable: string | null;
  prioridad: PrioridadAccion;
  estado: EstadoAccion;
  descripcion: string | null;
  fecha_creacion: string;
  fecha_objetivo: string | null;
  resultado: string | null;
  ahorro_estimado: string | null;
  ahorro_comprobado: string | null;
  actualizado_en: string;
};

export type EntradaAccion = {
  titulo: string;
  motivo_codigo: string | null;
  codigo_material: number | null;
  familia: string | null;
  area_responsable: string;
  responsable: string | null;
  prioridad: PrioridadAccion;
  estado: EstadoAccion;
  descripcion: string | null;
  fecha_objetivo: string | null;
  resultado: string | null;
  ahorro_estimado: number | null;
  ahorro_comprobado: number | null;
};

export type AccionesRespuesta = {
  data: AccionCorrectiva[];
  meta: ApiMeta & { total: number; page: number; per_page: number };
};

export type MotivoAdmin = {
  codigo: string;
  categoria: string;
  area_responsable: string;
  gestionabilidad: (typeof GESTIONABILIDADES)[number];
  accion_correctiva: string | null;
  activo: boolean;
};

export type MaterialAdmin = {
  codigo: number;
  descripcion: string;
  um: string;
  cod_subgrupo: string | null;
  grupo_material: string;
  programa: string;
  unidades_por_pallet: number;
  activo: boolean;
  valor_unitario: string;
};

export type EntradaMotivo = {
  categoria: string;
  area_responsable: string;
  gestionabilidad: (typeof GESTIONABILIDADES)[number];
  accion_correctiva: string | null;
};

export type EntradaMaterial = {
  descripcion: string;
  um: string;
  valor_unitario: number;
  cod_subgrupo: string | null;
  grupo_material: string;
  programa: string;
  unidades_por_pallet: number;
};

export const GESTIONABILIDADES = [
  "Controlable",
  "Estándar Técnico",
  "Por Auditar",
  "Recuperable Proveedor",
] as const;
