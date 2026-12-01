import { describe, expect, it } from 'vitest';
import inventoryJson from '../src/data/inventory.json';
import { analyzeInventory, lookupArticle } from '../src/lib/inventoryEngine';
import { filterAndSortArticles } from '../src/lib/inventoryFilters';
import type { RawArticle, RawInventoryResponse } from '../src/types/inventory';

const data = inventoryJson as unknown as RawInventoryResponse;
const res = analyzeInventory(data);
const get = (id: string) => res.porId[id]!;
const codes = (id: string) => get(id).alertas.map((a) => a.code);

describe('Carga general', () => {
  it('analiza los 24 artículos sin mutar la entrada', () => {
    const copia = JSON.stringify(data);
    analyzeInventory(data);
    expect(JSON.stringify(data)).toBe(copia);
    expect(res.articulos).toHaveLength(24);
    expect(res.summary.totalArticulos).toBe(24);
  });
});

describe('Regla 1 — Disponibilidad', () => {
  it('stock >= 5 → Disponible', () => {
    expect(get('INS-001').estadoDisponibilidad).toBe('Disponible');
  });
  it('stock 1..4 → Disponibilidad en riesgo', () => {
    expect(get('INS-004').estadoDisponibilidad).toBe('Disponibilidad en riesgo');
  });
  it('stock 0 → Sin disponibilidad, y manda sobre el estado declarado', () => {
    const a = get('INS-005');
    expect(a.estadoDisponibilidad).toBe('Sin disponibilidad');
    expect(a.estadoDeclarado).toBe('Disponible');
    expect(codes('INS-005')).toContain('ESTADO_INCONSISTENTE');
    expect(codes('INS-005')).toContain('SIN_STOCK');
  });
  it('producto inexistente → Inválido', () => {
    const r = lookupArticle(res, 'INEXISTENTE');
    expect(r.found).toBe(false);
    if (!r.found) expect(r.estadoDisponibilidad).toBe('Inválido');
    expect(lookupArticle(res, 'INS-001').found).toBe(true);
  });
});

describe('Regla 2 — Escasez y datos inválidos', () => {
  it('Opción A: Disponible (6) pero bajo el mínimo (10) → alerta independiente', () => {
    const a = get('INS-006');
    expect(a.estadoDisponibilidad).toBe('Disponible');
    expect(a.stockBajoMinimo).toBe(true);
    expect(codes('INS-006')).toContain('STOCK_BAJO_MINIMO');
  });
  it('en riesgo y bajo el mínimo (2 < 4)', () => {
    expect(get('INS-004').stockBajoMinimo).toBe(true);
  });
  it('en riesgo pero sobre el mínimo (3 >= 2) → sin alerta de escasez', () => {
    const a = get('INS-008');
    expect(a.estadoDisponibilidad).toBe('Disponibilidad en riesgo');
    expect(a.stockBajoMinimo).toBe(false);
  });
  it('INS-012 sin stock (0) y bajo el mínimo (0 < 3) queda Sin disponibilidad sin valores negativos', () => {
    const a = get('INS-012');
    expect(a.stockRaw).toBe(0);
    expect(a.stockDisponible).toBe(0);
    expect(a.stockValido).toBe(true);
    expect(a.stockBajoMinimo).toBe(true);
    expect(a.estadoDisponibilidad).toBe('Sin disponibilidad');
    expect(codes('INS-012')).toContain('SIN_STOCK');
    expect(codes('INS-012')).toContain('STOCK_BAJO_MINIMO');
    expect(codes('INS-012')).toContain('ESTADO_INCONSISTENTE');
  });
  it('defensivo: si una fuente externa envía stock negativo, lo normaliza a 0 y marca Inválido', () => {
    const ext = { ...data.articulos[0]!, id: 'EXT-NEG', stockDisponible: -4 } as RawArticle;
    const r = analyzeInventory({ ...data, articulos: [...data.articulos, ext] });
    const a = r.porId['EXT-NEG']!;
    expect(a.stockDisponible).toBe(0);
    expect(a.stockValido).toBe(false);
    expect(a.estadoDisponibilidad).toBe('Inválido');
    expect(a.alertas.map((x) => x.code)).toContain('STOCK_INVALIDO');
  });
  it('ningún artículo del catálogo JSON tiene stock negativo', () => {
    expect(
      data.articulos.every((a) => typeof a.stockDisponible !== 'number' || a.stockDisponible >= 0),
    ).toBe(true);
  });
  it('stock no numérico → Inválido y relación inversa inconsistente', () => {
    const a = get('INS-023');
    expect(a.stockDisponible).toBe(0);
    expect(a.estadoDisponibilidad).toBe('Inválido');
    expect(codes('INS-023')).toContain('STOCK_INVALIDO');
    expect(codes('INS-023')).toContain('RELACION_INVERSA_INCONSISTENTE');
  });
  it('costo nulo → Inválido', () => {
    const a = get('INS-013');
    expect(a.costoIndividual).toBeNull();
    expect(a.estadoDisponibilidad).toBe('Inválido');
    expect(codes('INS-013')).toContain('COSTO_INVALIDO');
  });
  it('registro incompleto sigue siendo analizable', () => {
    const a = get('INS-022');
    expect(a.esRegistroIncompleto).toBe(true);
    expect(a.estadoDisponibilidad).toBe('Disponible');
    expect(a.categoria).toBe('Sin categoría');
    expect(a.tieneDescripcion).toBe(false);
    expect(codes('INS-022')).toContain('REGISTRO_INCOMPLETO');
  });
  it('nunca hay stock normalizado negativo', () => {
    expect(res.articulos.every((a) => a.stockDisponible >= 0)).toBe(true);
  });
});

describe('Regla 3 — Costos acumulados', () => {
  it('kit estándar excluye el estuche: 42 + 2×14 = 70', () => {
    const a = get('KIT-014');
    expect(a.costoAcumulado).toBe(70);
    expect(a.costoConfiable).toBe(true);
    expect(a.dependencias.find((d) => d.rol === 'estuche')?.factorCosto).toBe(0);
    expect(a.estadoDisponibilidad).toBe('Disponible');
  });
  it('kit grande suma 10% del total de insumos: 440 + 10%×440 = 484', () => {
    const a = get('KIT-016');
    expect(a.costoAcumulado).toBe(484);
    const carcasa = a.dependencias.find((d) => d.rol === 'carcasa');
    expect(carcasa?.factorCosto).toBe(0.1);
    expect(carcasa?.costoUnitarioAplicado).toBe(440);
    expect(carcasa?.subtotal).toBe(44);
    expect(a.dependencias.map((d) => d.articuloId)).toEqual(['INS-001', 'INS-006', 'INS-009', 'CNT-011']);
  });
  it('kit estándar con insumo barato: 110 + 5×0.05 = 110.25, sin error de punto flotante', () => {
    const a = get('KIT-024');
    expect(a.costoAcumulado).toBe(110.25);
    expect(a.estadoDisponibilidad).toBe('Disponibilidad en riesgo');
  });
  it('kit anidado usa el costo del subkit: (85+18) + 35 + 10%×138 = 151.8', () => {
    expect(get('CMP-017').costoAcumulado).toBe(103);
    expect(get('KIT-018').costoAcumulado).toBe(151.8);
    expect(get('KIT-018').estadoDisponibilidad).toBe('Sin disponibilidad');
  });
  it('dependencia inexistente → costo parcial 85 + 10%×85 = 93.5, no confiable', () => {
    const a = get('KIT-019');
    expect(a.costoAcumulado).toBe(93.5);
    expect(a.costoConfiable).toBe(false);
    expect(codes('KIT-019')).toContain('COSTO_INCOMPLETO');
  });
  it('artículo individual usa su costo propio', () => {
    expect(get('INS-007').costoEfectivo).toBe(0.05);
    expect(get('INS-008').costoEfectivo).toBe(185000);
    expect(get('INS-001').reglaCostoAplicada).toMatch(/individual/i);
  });
});

describe('Regla 4 — Dependencias, ciclos e impacto', () => {
  it('dependencia inexistente → Fuera de stock', () => {
    const a = get('KIT-019');
    expect(a.estadoDisponibilidad).toBe('Fuera de stock');
    expect(a.dependenciasFaltantes).toEqual(['INS-999']);
    expect(codes('KIT-019')).toContain('DEPENDENCIA_INEXISTENTE');
    expect(res.summary.fueraDeStock).toBe(1);
  });
  it('ciclo KIT-020 ↔ CMP-021 se detecta sin bucle infinito', () => {
    for (const id of ['KIT-020', 'CMP-021']) {
      const a = get(id);
      expect(a.estadoDisponibilidad).toBe('Inválido');
      expect(codes(id)).toContain('DEPENDENCIA_CIRCULAR');
      expect(a.ciclosDetectados.length).toBeGreaterThan(0);
      expect(a.costoConfiable).toBe(false);
    }
    expect(get('KIT-020').ciclosDetectados[0]).toEqual(['KIT-020', 'CMP-021', 'KIT-020']);
  });
  it('impacto en cascada de INS-005: directos e indirectos', () => {
    const imp = get('INS-005').impactoSiFalta;
    const directos = imp.filter((i) => i.nivel === 'directo').map((i) => i.articuloId).sort();
    const indirectos = imp.filter((i) => i.nivel === 'indirecto').map((i) => i.articuloId);
    expect(directos).toEqual(['CMP-017', 'KIT-015']);
    expect(indirectos).toEqual(['KIT-018']);
    expect(imp.find((i) => i.articuloId === 'KIT-018')?.ruta).toEqual([
      'INS-005',
      'CMP-017',
      'KIT-018',
    ]);
    expect(get('INS-005').afectaAOtrosActualmente).toBe(true);
  });
});

describe('Prueba de exigencia (artículos agregados durante la evaluación)', () => {
  const extra: RawArticle[] = [
    {
      id: 'EX-MISS',
      nombre: 'Kit con dependencia fantasma',
      categoria: 'Kits',
      tipo: 'kit',
      tipoKit: 'estandar',
      stockDisponible: 10,
      stockMinimo: 2,
      dependencias: [{ articuloId: 'NO-EX-01', cantidad: 1, rol: 'insumo' }],
    },
    {
      id: 'EX-A',
      nombre: 'Ciclo A',
      categoria: 'Kits',
      tipo: 'compuesto',
      stockDisponible: 10,
      stockMinimo: 2,
      dependencias: [{ articuloId: 'EX-B', cantidad: 1, rol: 'subkit' }],
    },
    {
      id: 'EX-B',
      nombre: 'Ciclo B',
      categoria: 'Kits',
      tipo: 'compuesto',
      stockDisponible: 10,
      stockMinimo: 2,
      dependencias: [{ articuloId: 'EX-C', cantidad: 1, rol: 'subkit' }],
    },
    {
      id: 'EX-C',
      nombre: 'Ciclo C',
      categoria: 'Kits',
      tipo: 'compuesto',
      stockDisponible: 10,
      stockMinimo: 2,
      dependencias: [{ articuloId: 'EX-A', cantidad: 1, rol: 'subkit' }],
    },
  ];
  const ampliado = analyzeInventory({ ...data, articulos: [...data.articulos, ...extra] });

  it('detecta la dependencia inexistente y el ciclo de 3 nodos', () => {
    expect(ampliado.porId['EX-MISS']!.estadoDisponibilidad).toBe('Fuera de stock');
    for (const id of ['EX-A', 'EX-B', 'EX-C']) {
      expect(ampliado.porId[id]!.estadoDisponibilidad).toBe('Inválido');
      expect(ampliado.porId[id]!.ciclosDetectados.length).toBeGreaterThan(0);
    }
    expect(ampliado.porId['EX-A']!.ciclosDetectados[0]).toEqual(['EX-A', 'EX-B', 'EX-C', 'EX-A']);
  });
  it('no altera los resultados de los 24 artículos originales', () => {
    expect(ampliado.articulos).toHaveLength(28);
    for (const a of res.articulos) {
      const b = ampliado.porId[a.id]!;
      expect(b.estadoDisponibilidad).toBe(a.estadoDisponibilidad);
      expect(b.costoEfectivo).toBe(a.costoEfectivo);
      expect(b.alertas.length).toBe(a.alertas.length);
    }
  });
});

describe('Filtros y ordenamiento', () => {
  it('combina búsqueda, categoría y estado', () => {
    const r = filterAndSortArticles(res.articulos, {
      query: 'kit',
      categoria: 'Kits',
      estado: 'Sin disponibilidad',
    });
    expect(r.map((a) => a.id)).toEqual(['KIT-015', 'KIT-018']);
  });
  it('busca por ID sin distinguir mayúsculas', () => {
    const r = filterAndSortArticles(res.articulos, { query: 'cnt-' });
    expect(r.map((a) => a.id).sort()).toEqual(['CNT-010', 'CNT-011']);
  });
  it('soloAlertas excluye artículos sin alertas', () => {
    const r = filterAndSortArticles(res.articulos, { soloAlertas: true });
    expect(r.every((a) => a.alertas.length > 0)).toBe(true);
    expect(r.find((a) => a.id === 'INS-001')).toBeUndefined();
  });
  it('soloBajoMinimo filtra exclusivamente artículos con stock inferior al mínimo', () => {
    const r = filterAndSortArticles(res.articulos, { soloBajoMinimo: true });
    expect(r.length).toBe(res.summary.bajoMinimo);
    expect(r.every((a) => a.stockBajoMinimo)).toBe(true);
    expect(r.map((a) => a.id).sort()).toEqual(['INS-004', 'INS-005', 'INS-006', 'INS-012', 'INS-023']);
  });
  it('ordena por costo con nulos siempre al final', () => {
    const asc = filterAndSortArticles(res.articulos, { sortBy: 'costo', sortDir: 'asc' });
    const desc = filterAndSortArticles(res.articulos, { sortBy: 'costo', sortDir: 'desc' });
    expect(asc[0]!.id).toBe('INS-007');
    expect(asc.at(-1)!.id).toBe('INS-013');
    expect(desc[0]!.id).toBe('INS-008');
    expect(desc.at(-1)!.id).toBe('INS-013');
  });
  it('ordena por stock y por nombre', () => {
    const porStock = filterAndSortArticles(res.articulos, { sortBy: 'stock', sortDir: 'desc' });
    expect(porStock[0]!.id).toBe('INS-007');
    const porNombre = filterAndSortArticles(res.articulos, { sortBy: 'nombre', sortDir: 'asc' });
    expect(porNombre[0]!.nombre.localeCompare(porNombre[1]!.nombre, 'es')).toBeLessThanOrEqual(0);
  });
  it('no muta el arreglo original', () => {
    const ids = res.articulos.map((a) => a.id).join(',');
    filterAndSortArticles(res.articulos, { sortBy: 'stock', sortDir: 'desc' });
    expect(res.articulos.map((a) => a.id).join(',')).toBe(ids);
  });
  it('tolera un artículo malformado sin nombre y permite filtrarlo y ordenarlo', () => {
    const malformado = { id: 'MAL-01', costoUnitario: 10, stockDisponible: 5 } as unknown as RawArticle;
    const r = analyzeInventory({ ...data, articulos: [...data.articulos, malformado] });
    const a = r.porId['MAL-01']!;
    expect(a.nombre).toBe('Artículo sin nombre');
    expect(a.esRegistroIncompleto).toBe(true);
    expect(a.alertas.map((x) => x.code)).toContain('REGISTRO_INCOMPLETO');
    expect(filterAndSortArticles(r.articulos, { query: 'mal-01', sortBy: 'nombre' })).toHaveLength(1);
  });
});
