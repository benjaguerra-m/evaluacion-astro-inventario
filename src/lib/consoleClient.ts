/**
 * Controlador de la consola: estado + eventos. El HTML lo generan consoleRenderers/uiMeta.
 */
import { filterAndSortArticles } from './inventoryFilters';
import {
  renderCards,
  renderDetailBody,
  renderDetailHeader,
  renderEmptyState,
  renderImpactList,
  renderTable,
} from './consoleRenderers';
import type {
  AvailabilityStatus,
  InventoryAnalysisResult,
  SortDirection,
  SortField,
} from '../types/inventory';

type View = 'table' | 'cards';

interface State {
  query: string;
  categoria: string;
  estado: AvailabilityStatus | 'todos';
  soloAlertas: boolean;
  soloBajoMinimo: boolean;
  sortBy: SortField;
  sortDir: SortDirection;
  view: View;
  detailStack: string[];
}

const ACTIVE = ['bg-slate-900', 'text-white', 'border-slate-900'];
const INACTIVE = ['bg-white', 'text-slate-700'];
const RING = ['ring-2', 'ring-slate-900'];

const setActive = (el: Element, on: boolean, onCls = ACTIVE, offCls = INACTIVE) => {
  el.classList.add(...(on ? onCls : offCls));
  el.classList.remove(...(on ? offCls : onCls));
};

export function initInventoryConsole(): void {
  const dataEl = document.getElementById('inventory-analysis-data');
  if (!dataEl) return;
  const analysis = JSON.parse(dataEl.textContent ?? '{}') as InventoryAnalysisResult;
  const all = analysis.articulos;
  const moneda = analysis.meta.moneda || 'USD';

  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const el = {
    search: $<HTMLInputElement>('search-input'),
    category: $<HTMLSelectElement>('category-select'),
    status: $<HTMLSelectElement>('status-select'),
    sort: $<HTMLSelectElement>('sort-select'),
    sortDir: $<HTMLButtonElement>('sort-dir-btn'),
    alerts: $<HTMLInputElement>('alerts-only-toggle'),
    lowStock: $<HTMLInputElement>('low-stock-toggle'),
    impactSelect: document.getElementById('impact-sim-select') as HTMLSelectElement | null,
    impactOutput: document.getElementById('impact-sim-output'),
    reset: $<HTMLButtonElement>('reset-filters-btn'),
    count: $<HTMLElement>('results-count'),
    active: $<HTMLElement>('active-filters'),
    viewTable: $<HTMLButtonElement>('view-table-btn'),
    viewCards: $<HTMLButtonElement>('view-cards-btn'),
    table: $<HTMLElement>('table-view-container'),
    cards: $<HTMLElement>('cards-view-container'),
    empty: $<HTMLElement>('empty-state'),
    dialog: $<HTMLDialogElement>('article-detail-dialog'),
    detailHeader: $<HTMLElement>('detail-header'),
    detailBody: $<HTMLElement>('detail-body'),
    detailBack: $<HTMLButtonElement>('detail-back-btn'),
    detailClose: $<HTMLButtonElement>('detail-close-btn'),
  };

  const defaults = {
    query: '',
    categoria: 'todas',
    estado: 'todos',
    soloAlertas: false,
    soloBajoMinimo: false,
    sortBy: 'nombre',
    sortDir: 'asc',
  } as const;
  const state: State = {
    ...defaults,
    view: window.matchMedia('(max-width: 767px)').matches ? 'cards' : 'table',
    detailStack: [],
  };

  /* ------------------------------ detalle ------------------------------ */

  const showDetail = (): void => {
    const a = analysis.porId[state.detailStack[state.detailStack.length - 1] ?? ''];
    if (!a) return;
    el.detailHeader.innerHTML = renderDetailHeader(a);
    el.detailBody.innerHTML = renderDetailBody(a, moneda);
    el.detailBody.scrollTop = 0;
    el.detailBack.hidden = state.detailStack.length < 2;
    if (!el.dialog.open) el.dialog.showModal();
  };

  const openDetail = (id: string): void => {
    if (!analysis.porId[id]) return;
    state.detailStack.push(id);
    showDetail();
  };

  /* ------------------------------ render ------------------------------ */

  const syncControls = (): void => {
    el.search.value = state.query;
    el.category.value = state.categoria;
    el.status.value = state.estado;
    el.sort.value = state.sortBy;
    el.alerts.checked = state.soloAlertas;
    el.lowStock.checked = state.soloBajoMinimo;
  };

  /** Resalta KPI, pills rápidas y botones de vista según el estado actual. */
  const syncActiveVisuals = (): void => {
    const noFilters =
      state.estado === 'todos' &&
      !state.soloAlertas &&
      !state.soloBajoMinimo &&
      !state.query.trim() &&
      state.categoria === 'todas';
    document.querySelectorAll<HTMLElement>('[data-kpi-card]').forEach((card) => {
      const key = card.dataset.kpiCard;
      const on =
        key === 'all'
          ? noFilters
          : key === 'alertas'
            ? state.soloAlertas && !state.soloBajoMinimo
            : key === state.estado && !state.soloAlertas && !state.soloBajoMinimo;
      setActive(card, on, RING, []);
    });
    document.querySelectorAll<HTMLElement>('[data-quick-estado]').forEach((pill) => {
      setActive(pill, pill.dataset.quickEstado === state.estado);
    });
    setActive(el.viewTable, state.view === 'table');
    setActive(el.viewCards, state.view === 'cards');
    el.viewTable.setAttribute('aria-pressed', String(state.view === 'table'));
    el.viewCards.setAttribute('aria-pressed', String(state.view === 'cards'));
    el.sortDir.textContent = state.sortDir === 'asc' ? 'Asc ↑' : 'Desc ↓';
  };

  const describeFilters = (): string => {
    const active = [
      state.query.trim() && `búsqueda "${state.query.trim()}"`,
      state.categoria !== 'todas' && `categoría ${state.categoria}`,
      state.estado !== 'todos' && `estado ${state.estado}`,
      state.soloAlertas && 'solo con alertas',
      state.soloBajoMinimo && 'solo bajo mínimo',
    ].filter(Boolean);
    return active.length ? `Filtros activos: ${active.join(' · ')}` : '';
  };

  const renderImpactSim = (): void => {
    if (!el.impactOutput) return;
    const selected = el.impactSelect ? analysis.porId[el.impactSelect.value] : undefined;
    el.impactOutput.innerHTML = selected
      ? renderImpactList(selected)
      : '<p class="text-xs text-slate-500">Ningún artículo tiene dependientes.</p>';
  };

  const render = (): void => {
    const rows = filterAndSortArticles(all, state);
    el.count.textContent = `Mostrando ${rows.length} de ${all.length} artículos`;
    el.active.textContent = describeFilters();
    syncActiveVisuals();

    const empty = rows.length === 0;
    el.empty.hidden = !empty;
    el.table.hidden = empty || state.view !== 'table';
    el.cards.hidden = empty || state.view !== 'cards';
    el.empty.innerHTML = empty ? renderEmptyState(state.query) : '';
    el.table.innerHTML = !empty && state.view === 'table' ? renderTable(rows, moneda) : '';
    el.cards.innerHTML = !empty && state.view === 'cards' ? renderCards(rows, moneda) : '';
  };

  const update = (patch: Partial<State>): void => {
    Object.assign(state, patch);
    syncControls();
    render();
  };

  const resetFilters = () => update({ ...defaults });
  const filterBy = (patch: Partial<State>) => update({ ...defaults, ...patch });

  /* ------------------------------ eventos ------------------------------ */

  el.search.addEventListener('input', () => update({ query: el.search.value }));
  el.category.addEventListener('change', () => update({ categoria: el.category.value }));
  el.status.addEventListener('change', () => update({ estado: el.status.value as State['estado'] }));
  el.sort.addEventListener('change', () => update({ sortBy: el.sort.value as SortField }));
  el.sortDir.addEventListener('click', () => update({ sortDir: state.sortDir === 'asc' ? 'desc' : 'asc' }));
  el.alerts.addEventListener('change', () => update({ soloAlertas: el.alerts.checked }));
  el.lowStock.addEventListener('change', () => update({ soloBajoMinimo: el.lowStock.checked }));
  el.impactSelect?.addEventListener('change', renderImpactSim);
  el.reset.addEventListener('click', resetFilters);
  el.viewTable.addEventListener('click', () => update({ view: 'table' }));
  el.viewCards.addEventListener('click', () => update({ view: 'cards' }));

  el.detailBack.addEventListener('click', () => {
    state.detailStack.pop();
    showDetail();
  });
  el.detailClose.addEventListener('click', () => el.dialog.close());
  el.dialog.addEventListener('close', () => {
    state.detailStack = [];
  });
  el.dialog.addEventListener('click', (e) => {
    if (e.target === el.dialog) el.dialog.close();
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const hit = (selector: string) => target.closest<HTMLElement>(selector);

    if (hit('[data-reset], [data-kpi-reset]')) return resetFilters();
    const kpi = hit('[data-kpi-estado]');
    if (kpi) return filterBy({ estado: kpi.dataset.kpiEstado as AvailabilityStatus });
    if (hit('[data-kpi-alertas]')) return filterBy({ soloAlertas: true });
    if (hit('[data-filter-low-stock]')) return filterBy({ soloBajoMinimo: true });
    const quick = hit('[data-quick-estado]');
    if (quick) return update({ estado: quick.dataset.quickEstado as State['estado'] });
    const open = hit('[data-open-detail]');
    if (open?.dataset.openDetail) openDetail(open.dataset.openDetail);
  });

  syncControls();
  renderImpactSim();
  render();
}
