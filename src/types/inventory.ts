/**
 * Tipos "crudos" del JSON de inventario. Son deliberadamente tolerantes:
 * el origen puede traer registros incompletos o con valores inconsistentes
 * (stock negativo, texto en lugar de número, costos nulos, etc.).
 */

export type ArticleType = 'insumo' | 'herramienta' | 'contenedor' | 'kit' | 'compuesto';

export type KitType = 'estandar' | 'grande';

export type DependencyRole = 'insumo' | 'estuche' | 'carcasa' | 'subkit';

export type AvailabilityStatus =
  | 'Disponible'
  | 'Disponibilidad en riesgo'
  | 'Sin disponibilidad'
  | 'Fuera de stock'
  | 'Inválido';

export interface RawDependency {
  articuloId: string;
  cantidad?: number | string | null;
  rol?: DependencyRole;
}

export interface RawArticle {
  id: string;
  nombre: string;
  descripcion?: string;
  categoria?: string;
  tipo?: ArticleType;
  tipoKit?: KitType;
  costoUnitario?: number | string | null;
  stockDisponible?: number | string | null;
  stockMinimo?: number | string | null;
  /** Estado informado por el origen; NO es confiable, manda el calculado. */
  estadoDeclarado?: string;
  dependencias?: RawDependency[];
  perteneceAKits?: string[];
  compatibilidades?: string[];
}

export interface RawInventoryResponse {
  apiVersion: string;
  generatedAt: string;
  source: string;
  moneda: string;
  articulos: RawArticle[];
}

/* ------------------------------------------------------------------ */
/* Dominio analizado (resultado de la lógica de negocio, Etapa 3)      */
/* ------------------------------------------------------------------ */

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type AlertCode =
  | 'STOCK_INVALIDO'
  | 'COSTO_INVALIDO'
  | 'CANTIDAD_DEPENDENCIA_INVALIDA'
  | 'STOCK_BAJO_MINIMO'
  | 'SIN_STOCK'
  | 'DEPENDENCIA_INEXISTENTE'
  | 'DEPENDENCIA_CIRCULAR'
  | 'COSTO_INCOMPLETO'
  | 'ESTADO_INCONSISTENTE'
  | 'RELACION_INVERSA_INCONSISTENTE'
  | 'REGISTRO_INCOMPLETO';

export interface InventoryAlert {
  code: AlertCode;
  severity: AlertSeverity;
  message: string;
}

export interface DependencyBreakdown {
  articuloId: string;
  nombre: string | null;
  rol: DependencyRole;
  cantidad: number;
  cantidadValida: boolean;
  existe: boolean;
  enCiclo: boolean;
  estadoDependencia: AvailabilityStatus;
  costoUnitarioAplicado: number | null;
  factorCosto: number;
  subtotal: number | null;
  notaRegla?: string;
}

export interface ImpactEntry {
  articuloId: string;
  nombre: string;
  tipo: ArticleType | null;
  nivel: 'directo' | 'indirecto';
  profundidad: number;
  ruta: string[];
}

export interface CompatibilityEntry {
  id: string;
  nombre: string | null;
  existe: boolean;
}

export interface AnalyzedArticle {
  id: string;
  nombre: string;
  descripcion: string | null;
  tieneDescripcion: boolean;
  categoria: string;
  tipo: ArticleType | null;
  tipoKit: KitType | null;
  esCompuesto: boolean;
  stockRaw: unknown;
  /** Stock normalizado: nunca negativo ni NaN. */
  stockDisponible: number;
  stockValido: boolean;
  stockMinimo: number | null;
  stockBajoMinimo: boolean;
  estadoDeclarado: string | null;
  estadoDisponibilidad: AvailabilityStatus;
  costoIndividual: number | null;
  costoAcumulado: number | null;
  /** Costo a mostrar: acumulado en compuestos, unitario en el resto. */
  costoEfectivo: number | null;
  costoConfiable: boolean;
  reglaCostoAplicada: string;
  dependencias: DependencyBreakdown[];
  dependenciasFaltantes: string[];
  ciclosDetectados: string[][];
  usadoEnKitsReales: string[];
  perteneceAKitsDeclarado: string[];
  compatibilidades: CompatibilityEntry[];
  impactoSiFalta: ImpactEntry[];
  afectaAOtrosActualmente: boolean;
  alertas: InventoryAlert[];
  tieneAlertasCriticas: boolean;
  esRegistroIncompleto: boolean;
}

export interface InventorySummary {
  totalArticulos: number;
  totalKitsYCompuestos: number;
  disponibles: number;
  enRiesgo: number;
  sinDisponibilidad: number;
  fueraDeStock: number;
  invalidos: number;
  bajoMinimo: number;
  conDependenciasFaltantes: number;
  conDependenciasCirculares: number;
  registrosIncompletos: number;
  valorTotalIndividuales: number;
}

export interface InventoryAnalysisResult {
  meta: { apiVersion: string; generatedAt: string; source: string; moneda: string };
  articulos: AnalyzedArticle[];
  porId: Record<string, AnalyzedArticle>;
  summary: InventorySummary;
  categorias: string[];
  estadosDisponibles: AvailabilityStatus[];
}

export type ArticleLookupResult =
  | { found: true; articulo: AnalyzedArticle }
  | { found: false; id: string; estadoDisponibilidad: 'Inválido'; message: string };

export type SortField = 'nombre' | 'costo' | 'stock';
export type SortDirection = 'asc' | 'desc';

export interface InventoryFilterOptions {
  query?: string;
  categoria?: string;
  estado?: AvailabilityStatus | 'todos';
  soloAlertas?: boolean;
  soloBajoMinimo?: boolean;
  sortBy?: SortField;
  sortDir?: SortDirection;
}
