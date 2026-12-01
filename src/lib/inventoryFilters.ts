import type { AnalyzedArticle, InventoryFilterOptions } from '../types/inventory';

/**
 * Búsqueda, filtros combinables y ordenamiento. No muta el arreglo recibido.
 */
export function filterAndSortArticles(
  articulos: AnalyzedArticle[],
  options: InventoryFilterOptions = {},
): AnalyzedArticle[] {
  const {
    query,
    categoria,
    estado,
    soloAlertas,
    soloBajoMinimo,
    sortBy = 'nombre',
    sortDir = 'asc',
  } = options;
  const q = (query ?? '').trim().toLowerCase();

  const filtered = articulos.filter((a) => {
    if (q && !a.id.toLowerCase().includes(q) && !a.nombre.toLowerCase().includes(q)) return false;
    if (categoria && categoria !== 'todas' && a.categoria !== categoria) return false;
    if (estado && estado !== 'todos' && a.estadoDisponibilidad !== estado) return false;
    if (soloAlertas && a.alertas.length === 0) return false;
    if (soloBajoMinimo && !a.stockBajoMinimo) return false;
    return true;
  });

  const dir = sortDir === 'desc' ? -1 : 1;

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'costo': {
        const ca = a.costoEfectivo;
        const cb = b.costoEfectivo;
        // Los costos nulos siempre quedan al final, sin importar la dirección.
        if (ca === null && cb === null) return 0;
        if (ca === null) return 1;
        if (cb === null) return -1;
        return (ca - cb) * dir;
      }
      case 'stock':
        return (a.stockDisponible - b.stockDisponible) * dir;
      case 'nombre':
      default:
        return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }) * dir;
    }
  });
}
