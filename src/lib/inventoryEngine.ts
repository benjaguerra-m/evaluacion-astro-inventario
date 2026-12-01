import type {
  AlertCode,
  AlertSeverity,
  AnalyzedArticle,
  ArticleLookupResult,
  ArticleType,
  AvailabilityStatus,
  CompatibilityEntry,
  DependencyBreakdown,
  DependencyRole,
  ImpactEntry,
  InventoryAlert,
  InventoryAnalysisResult,
  InventorySummary,
  KitType,
  RawArticle,
  RawDependency,
  RawInventoryResponse,
} from '../types/inventory';

/** Umbral de la Regla 1: desde esta cantidad el artículo es "Disponible". */
export const UMBRAL_DISPONIBLE = 5;
/** Regla 3: porcentaje del total de insumos que se suma por la carcasa en kits grandes. */
export const PORCENTAJE_CARCASA_KIT_GRANDE = 0.1;

export const ESTADOS: AvailabilityStatus[] = [
  'Disponible',
  'Disponibilidad en riesgo',
  'Sin disponibilidad',
  'Fuera de stock',
  'Inválido',
];

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const isValidNonNegativeNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

const isValidQuantity = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

const norm = (s: string) => s.trim().toLowerCase();

interface Base {
  raw: RawArticle;
  id: string;
  esCompuesto: boolean;
  tipo: ArticleType | null;
  tipoKit: KitType | null;
  stock: number;
  stockValido: boolean;
  stockMinimo: number | null;
  stockMinimoInvalido: boolean;
  costoIndividual: number | null;
}

type CostLine = Omit<DependencyBreakdown, 'estadoDependencia'>;

interface CostResult {
  cost: number | null;
  reliable: boolean;
  lines: CostLine[];
}

export function analyzeInventory(data: RawInventoryResponse): InventoryAnalysisResult {
  const rawList: RawArticle[] = Array.isArray(data?.articulos) ? data.articulos : [];

  /* ---------- 1. Normalización y validación (Regla 2) ---------- */
  const bases = new Map<string, Base>();
  for (const raw of rawList) {
    if (!raw || typeof raw.id !== 'string' || bases.has(raw.id)) continue;
    const esCompuesto =
      raw.tipo === 'kit' || raw.tipo === 'compuesto' || (raw.dependencias?.length ?? 0) > 0;
    const stockValido = isValidNonNegativeNumber(raw.stockDisponible);
    const minRaw = raw.stockMinimo;
    const minPresente = minRaw !== undefined && minRaw !== null;
    const minValido = isValidNonNegativeNumber(minRaw);
    bases.set(raw.id, {
      raw,
      id: raw.id,
      esCompuesto,
      tipo: raw.tipo ?? null,
      tipoKit: raw.tipoKit ?? null,
      stock: stockValido ? (raw.stockDisponible as number) : 0,
      stockValido,
      stockMinimo: minValido ? (minRaw as number) : null,
      stockMinimoInvalido: minPresente && !minValido,
      costoIndividual: isValidNonNegativeNumber(raw.costoUnitario) ? raw.costoUnitario : null,
    });
  }

  const depsOf = (id: string): RawDependency[] => bases.get(id)?.raw.dependencias ?? [];
  const nombreDe = (raw: RawArticle): string =>
    typeof raw.nombre === 'string' && raw.nombre.trim() ? raw.nombre.trim() : 'Artículo sin nombre';

  /* ---------- 2. Relaciones inversas reales ---------- */
  const parentsOf = new Map<string, Set<string>>();
  for (const [id] of bases) {
    for (const dep of depsOf(id)) {
      if (!bases.has(dep.articuloId)) continue;
      if (!parentsOf.has(dep.articuloId)) parentsOf.set(dep.articuloId, new Set());
      parentsOf.get(dep.articuloId)!.add(id);
    }
  }

  /* ---------- 3. Detección de ciclos (Regla 4) ---------- */
  function cyclesFrom(start: string): string[][] {
    const found = new Map<string, string[]>();
    const stack: string[] = [];
    const onStack = new Set<string>();
    const done = new Set<string>();
    const dfs = (id: string) => {
      stack.push(id);
      onStack.add(id);
      for (const dep of depsOf(id)) {
        const d = dep.articuloId;
        if (!bases.has(d)) continue;
        if (onStack.has(d)) {
          const cycle = [...stack.slice(stack.indexOf(d)), d];
          const members = cycle.slice(0, -1);
          const min = members.reduce((a, b) => (a < b ? a : b));
          const k = members.indexOf(min);
          const key = [...members.slice(k), ...members.slice(0, k)].join('>');
          if (!found.has(key)) found.set(key, cycle);
        } else if (!done.has(d)) {
          dfs(d);
        }
      }
      stack.pop();
      onStack.delete(id);
      done.add(id);
    };
    dfs(start);
    return [...found.values()];
  }

  /* ---------- 4. Costo acumulado recursivo (Regla 3) ---------- */
  const esCarcasaDeKitGrande = (base: Base, rol: DependencyRole): boolean =>
    base.tipo === 'kit' && base.tipoKit === 'grande' && rol === 'carcasa';

  function factorFor(base: Base, rol: DependencyRole): { factor: number; nota?: string } {
    if (base.tipo === 'kit' && base.tipoKit !== 'grande' && rol === 'estuche') {
      return { factor: 0, nota: 'Estuche excluido en kit estándar (0%)' };
    }
    return { factor: 1 };
  }

  function computeCost(id: string, visiting: Set<string>): CostResult {
    const base = bases.get(id)!;
    if (!base.esCompuesto) {
      return { cost: base.costoIndividual, reliable: base.costoIndividual !== null, lines: [] };
    }
    const path = new Set(visiting).add(id);
    let sum = 0;
    let reliable = true;
    const deps = base.raw.dependencias ?? [];
    const lines: (CostLine | undefined)[] = new Array(deps.length).fill(undefined);

    const buildLine = (dep: RawDependency, isCarcasa: boolean, totalInsumos: number): CostLine => {
      const rol: DependencyRole = dep.rol ?? 'insumo';
      const cantidadValida = isValidQuantity(dep.cantidad);
      const cantidad = cantidadValida ? (dep.cantidad as number) : 0;
      const child = bases.get(dep.articuloId);
      const existe = !!child;
      const enCiclo = existe && path.has(dep.articuloId);
      let unit: number | null = null;
      let subtotal: number | null = null;
      let factor = 1;
      let nota: string | undefined;

      if (!cantidadValida) reliable = false;
      if (!existe || enCiclo) {
        reliable = false;
        if (isCarcasa) factor = PORCENTAJE_CARCASA_KIT_GRANDE;
        else ({ factor, nota } = factorFor(base, rol));
      } else if (isCarcasa) {
        // Regla 3 (kit grande): la carcasa suma 10% del total de los insumos.
        factor = PORCENTAJE_CARCASA_KIT_GRANDE;
        nota = 'Carcasa en kit grande (+10% del total de insumos)';
        unit = round2(totalInsumos);
        if (cantidadValida) subtotal = round2(totalInsumos * factor * cantidad);
      } else {
        ({ factor, nota } = factorFor(base, rol));
        const res = computeCost(dep.articuloId, path);
        unit = res.cost;
        if (!res.reliable) reliable = false;
        if (unit !== null && cantidadValida) subtotal = round2(unit * cantidad * factor);
      }
      if (subtotal !== null) sum += subtotal;
      return {
        articuloId: dep.articuloId,
        nombre: child ? nombreDe(child.raw) : null,
        rol,
        cantidad,
        cantidadValida,
        existe,
        enCiclo,
        costoUnitarioAplicado: unit,
        factorCosto: factor,
        subtotal,
        notaRegla: nota,
      };
    };

    // Pasada 1: todo lo que no es carcasa de kit grande (insumos, subkits, etc.)
    deps.forEach((dep, i) => {
      if (!esCarcasaDeKitGrande(base, dep.rol ?? 'insumo')) lines[i] = buildLine(dep, false, 0);
    });
    const totalInsumos = round2(sum);
    // Pasada 2: carcasas, calculadas sobre el total de insumos de la pasada 1
    deps.forEach((dep, i) => {
      if (esCarcasaDeKitGrande(base, dep.rol ?? 'insumo')) {
        lines[i] = buildLine(dep, true, totalInsumos);
      }
    });

    return { cost: round2(sum), reliable, lines: lines as CostLine[] };
  }

  function costRuleText(base: Base): string {
    if (!base.esCompuesto) return 'Artículo individual: costo unitario propio';
    if (base.tipo === 'kit' && base.tipoKit === 'grande') {
      return 'Kit grande: suma de insumos + 10% del total de insumos por carcasa';
    }
    if (base.tipo === 'kit') return 'Kit estándar: suma de insumos excluyendo estuche (0%)';
    return 'Producto compuesto: suma recursiva de insumos';
  }

  /* ---------- 5. Disponibilidad recursiva (Reglas 1 y 4) ---------- */
  function ownStatus(base: Base): AvailabilityStatus {
    if (!base.stockValido || (!base.esCompuesto && base.costoIndividual === null)) return 'Inválido';
    if (base.stock === 0) return 'Sin disponibilidad';
    if (base.stock < UMBRAL_DISPONIBLE) return 'Disponibilidad en riesgo';
    return 'Disponible';
  }

  function computeStatus(id: string, visiting: Set<string>): AvailabilityStatus {
    const base = bases.get(id)!;
    const own = ownStatus(base);
    if (!base.esCompuesto) return own;

    const path = new Set(visiting).add(id);
    let hasCycle = false;
    let hasInvalidDep = false;
    let hasMissing = false;
    let hasUnavailable = false;
    let hasAtRisk = false;

    for (const dep of base.raw.dependencias ?? []) {
      const d = dep.articuloId;
      if (path.has(d)) {
        hasCycle = true;
        continue;
      }
      const child = bases.get(d);
      if (!child) {
        hasMissing = true;
        continue;
      }
      const st = computeStatus(d, path);
      const qty = isValidQuantity(dep.cantidad) ? dep.cantidad : 1;
      if (st === 'Inválido') hasInvalidDep = true;
      else if (st === 'Fuera de stock') hasMissing = true;
      else if (st === 'Sin disponibilidad' || child.stock < qty) hasUnavailable = true;
      else if (st === 'Disponibilidad en riesgo') hasAtRisk = true;
    }

    if (own === 'Inválido' || hasCycle || hasInvalidDep) return 'Inválido';
    if (hasMissing) return 'Fuera de stock';
    if (own === 'Sin disponibilidad' || hasUnavailable) return 'Sin disponibilidad';
    if (own === 'Disponibilidad en riesgo' || hasAtRisk) return 'Disponibilidad en riesgo';
    return 'Disponible';
  }

  /* ---------- 6. Impacto en cascada (BFS sobre relaciones inversas) ---------- */
  function impactOf(id: string): ImpactEntry[] {
    const result: ImpactEntry[] = [];
    const visited = new Set<string>([id]);
    let frontier: { id: string; ruta: string[] }[] = [{ id, ruta: [id] }];
    let depth = 0;
    while (frontier.length > 0) {
      depth += 1;
      const next: { id: string; ruta: string[] }[] = [];
      for (const node of frontier) {
        for (const parent of [...(parentsOf.get(node.id) ?? [])].sort()) {
          if (visited.has(parent)) continue;
          visited.add(parent);
          const ruta = [...node.ruta, parent];
          const pb = bases.get(parent)!;
          result.push({
            articuloId: parent,
            nombre: nombreDe(pb.raw),
            tipo: pb.tipo,
            nivel: depth === 1 ? 'directo' : 'indirecto',
            profundidad: depth,
            ruta,
          });
          next.push({ id: parent, ruta });
        }
      }
      frontier = next;
    }
    return result;
  }

  /* ---------- 7. Armado de cada artículo analizado ---------- */
  const analyzed: AnalyzedArticle[] = [];

  for (const [id, base] of bases) {
    const raw = base.raw;
    const alertas: InventoryAlert[] = [];
    const alert = (code: AlertCode, severity: AlertSeverity, message: string) =>
      alertas.push({ code, severity, message });

    if (!base.stockValido) {
      alert(
        'STOCK_INVALIDO',
        'critical',
        `Stock inválido (${JSON.stringify(raw.stockDisponible) ?? 'faltante'}): se normaliza a 0.`,
      );
    }
    if (!base.esCompuesto && base.costoIndividual === null) {
      alert('COSTO_INVALIDO', 'critical', 'Costo unitario faltante, nulo o inválido.');
    }

    const stockBajoMinimo = base.stockMinimo !== null && base.stock < base.stockMinimo;
    if (stockBajoMinimo) {
      alert(
        'STOCK_BAJO_MINIMO',
        'warning',
        `Stock (${base.stock}) por debajo del mínimo (${base.stockMinimo}).`,
      );
    }
    if (base.stockValido && base.stock === 0) {
      alert('SIN_STOCK', 'warning', 'Sin unidades disponibles.');
    }

    const faltantesCampos: string[] = [];
    const tieneNombre = typeof raw.nombre === 'string' && raw.nombre.trim().length > 0;
    if (!tieneNombre) faltantesCampos.push('nombre');
    if (!raw.descripcion?.trim()) faltantesCampos.push('descripcion');
    if (!raw.categoria?.trim()) faltantesCampos.push('categoria');
    if (!raw.tipo) faltantesCampos.push('tipo');
    if (base.stockMinimo === null) faltantesCampos.push('stockMinimo');
    const esRegistroIncompleto = faltantesCampos.length > 0;
    if (esRegistroIncompleto) {
      alert(
        'REGISTRO_INCOMPLETO',
        base.stockMinimoInvalido ? 'warning' : 'info',
        `Campos faltantes o inválidos: ${faltantesCampos.join(', ')}.`,
      );
    }

    // Costo
    const cost = computeCost(id, new Set());
    const costoAcumulado = base.esCompuesto ? cost.cost : null;
    const costoEfectivo = base.esCompuesto ? cost.cost : base.costoIndividual;
    for (const l of cost.lines) {
      if (!l.cantidadValida) {
        alert(
          'CANTIDAD_DEPENDENCIA_INVALIDA',
          'warning',
          `Cantidad inválida para la dependencia ${l.articuloId}.`,
        );
      }
    }
    if (base.esCompuesto && !cost.reliable) {
      alert(
        'COSTO_INCOMPLETO',
        'warning',
        'Costo incompleto / no confiable: se calculó solo con los elementos válidos.',
      );
    }

    // Dependencias y ciclos
    const dependenciasFaltantes = cost.lines.filter((l) => !l.existe).map((l) => l.articuloId);
    for (const m of dependenciasFaltantes) {
      alert('DEPENDENCIA_INEXISTENTE', 'critical', `La dependencia ${m} no existe en el catálogo.`);
    }
    const ciclosDetectados = base.esCompuesto ? cyclesFrom(id) : [];
    for (const c of ciclosDetectados) {
      alert('DEPENDENCIA_CIRCULAR', 'critical', `Dependencia circular: ${c.join(' → ')}.`);
    }

    // Estado calculado (manda sobre el declarado)
    const estado = computeStatus(id, new Set());
    if (raw.estadoDeclarado !== undefined && raw.estadoDeclarado !== null) {
      if (norm(String(raw.estadoDeclarado)) !== norm(estado)) {
        alert(
          'ESTADO_INCONSISTENTE',
          'warning',
          `El origen declara "${raw.estadoDeclarado}" pero el estado calculado es "${estado}".`,
        );
      }
    }

    // Relaciones inversas
    const declarados = Array.isArray(raw.perteneceAKits) ? raw.perteneceAKits : [];
    for (const k of declarados) {
      const kb = bases.get(k);
      const referencia = kb?.raw.dependencias?.some((d) => d.articuloId === id) ?? false;
      if (!kb || !referencia) {
        alert(
          'RELACION_INVERSA_INCONSISTENTE',
          'warning',
          kb
            ? `Declara pertenecer a ${k}, pero ese artículo no lo referencia.`
            : `Declara pertenecer a ${k}, que no existe.`,
        );
      }
    }

    // Dependencias con detalle de estado
    const dependencias: DependencyBreakdown[] = cost.lines.map((l) => {
      let estadoDependencia: AvailabilityStatus;
      if (!l.existe || l.enCiclo) estadoDependencia = 'Inválido';
      else estadoDependencia = computeStatus(l.articuloId, new Set([id]));
      return { ...l, estadoDependencia };
    });

    const compatibilidades: CompatibilityEntry[] = (
      Array.isArray(raw.compatibilidades) ? raw.compatibilidades : []
    ).map((c) => {
      const cb = bases.get(c);
      return { id: c, nombre: cb ? nombreDe(cb.raw) : null, existe: !!cb };
    });

    const impactoSiFalta = impactOf(id);
    const fallando = estado !== 'Disponible' && estado !== 'Disponibilidad en riesgo';

    analyzed.push({
      id,
      nombre: nombreDe(raw),
      descripcion: raw.descripcion?.trim() ? raw.descripcion : null,
      tieneDescripcion: !!raw.descripcion?.trim(),
      categoria: raw.categoria?.trim() ? raw.categoria : 'Sin categoría',
      tipo: base.tipo,
      tipoKit: base.tipoKit,
      esCompuesto: base.esCompuesto,
      stockRaw: raw.stockDisponible,
      stockDisponible: base.stock,
      stockValido: base.stockValido,
      stockMinimo: base.stockMinimo,
      stockBajoMinimo,
      estadoDeclarado: raw.estadoDeclarado ?? null,
      estadoDisponibilidad: estado,
      costoIndividual: base.costoIndividual,
      costoAcumulado,
      costoEfectivo,
      costoConfiable: base.esCompuesto ? cost.reliable : base.costoIndividual !== null,
      reglaCostoAplicada: costRuleText(base),
      dependencias,
      dependenciasFaltantes,
      ciclosDetectados,
      usadoEnKitsReales: [...(parentsOf.get(id) ?? [])].sort(),
      perteneceAKitsDeclarado: declarados,
      compatibilidades,
      impactoSiFalta,
      afectaAOtrosActualmente: fallando && impactoSiFalta.length > 0,
      alertas,
      tieneAlertasCriticas: alertas.some((a) => a.severity === 'critical'),
      esRegistroIncompleto,
    });
  }

  /* ---------- 8. Resumen (KPIs) ---------- */
  const count = (s: AvailabilityStatus) => analyzed.filter((a) => a.estadoDisponibilidad === s).length;
  const summary: InventorySummary = {
    totalArticulos: analyzed.length,
    totalKitsYCompuestos: analyzed.filter((a) => a.esCompuesto).length,
    disponibles: count('Disponible'),
    enRiesgo: count('Disponibilidad en riesgo'),
    sinDisponibilidad: count('Sin disponibilidad'),
    fueraDeStock: count('Fuera de stock'),
    invalidos: count('Inválido'),
    bajoMinimo: analyzed.filter((a) => a.stockBajoMinimo).length,
    conDependenciasFaltantes: analyzed.filter((a) => a.dependenciasFaltantes.length > 0).length,
    conDependenciasCirculares: analyzed.filter((a) => a.ciclosDetectados.length > 0).length,
    registrosIncompletos: analyzed.filter((a) => a.esRegistroIncompleto).length,
    valorTotalIndividuales: round2(
      analyzed
        .filter((a) => !a.esCompuesto && a.stockValido && a.costoIndividual !== null)
        .reduce((acc, a) => acc + a.stockDisponible * (a.costoIndividual as number), 0),
    ),
  };

  const porId: Record<string, AnalyzedArticle> = {};
  for (const a of analyzed) porId[a.id] = a;

  return {
    meta: {
      apiVersion: data?.apiVersion ?? '',
      generatedAt: data?.generatedAt ?? '',
      source: data?.source ?? '',
      moneda: data?.moneda ?? '',
    },
    articulos: analyzed,
    porId,
    summary,
    categorias: [...new Set(analyzed.map((a) => a.categoria))].sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' }),
    ),
    estadosDisponibles: ESTADOS,
  };
}

/** Regla 1: un producto solicitado que no existe es "Inválido". */
export function lookupArticle(result: InventoryAnalysisResult, id: string): ArticleLookupResult {
  const articulo = result.porId[id];
  if (articulo) return { found: true, articulo };
  return {
    found: false,
    id,
    estadoDisponibilidad: 'Inválido',
    message: `El artículo "${id}" no existe en el inventario.`,
  };
}
