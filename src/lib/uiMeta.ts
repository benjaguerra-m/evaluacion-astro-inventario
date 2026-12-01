/**
 * Única fuente de verdad de la presentación: textos, colores, íconos y formatos.
 * Sin dependencias de DOM ni de Node: se importa tanto desde Astro como desde el cliente.
 */
import type { AlertSeverity, AnalyzedArticle, AvailabilityStatus } from '../types/inventory';

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export const formatCurrency = (value: number, moneda = 'USD'): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: moneda || 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

export const getArticleTypeLabel = (a: Pick<AnalyzedArticle, 'tipo' | 'tipoKit'>): string => {
  if (a.tipo === 'kit') return a.tipoKit === 'grande' ? 'Kit grande' : 'Kit estándar';
  if (a.tipo === 'compuesto') return 'Compuesto';
  if (a.tipo) return a.tipo.charAt(0).toUpperCase() + a.tipo.slice(1);
  return 'Sin tipo';
};

export interface StatusMeta {
  hint: string;
  badgeClass: string;
  dotClass: string;
  borderAccent: string;
  kpiBorder: string;
  kpiText: string;
}

export const STATUS_META: Record<AvailabilityStatus, StatusMeta> = {
  Disponible: {
    hint: 'Stock de 5 o más y dependencias completas',
    badgeClass: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dotClass: 'bg-emerald-500',
    borderAccent: 'border-l-emerald-500',
    kpiBorder: 'border-emerald-200',
    kpiText: 'text-emerald-700',
  },
  'Disponibilidad en riesgo': {
    hint: 'Quedan entre 1 y 4 unidades (o un insumo en riesgo)',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-200',
    dotClass: 'bg-amber-500',
    borderAccent: 'border-l-amber-500',
    kpiBorder: 'border-amber-200',
    kpiText: 'text-amber-700',
  },
  'Sin disponibilidad': {
    hint: 'No quedan unidades o falta stock de un insumo',
    badgeClass: 'bg-orange-50 text-orange-800 ring-orange-200',
    dotClass: 'bg-orange-500',
    borderAccent: 'border-l-orange-500',
    kpiBorder: 'border-orange-200',
    kpiText: 'text-orange-700',
  },
  'Fuera de stock': {
    hint: 'Depende de un artículo que no existe en el catálogo',
    badgeClass: 'bg-rose-50 text-rose-800 ring-rose-200',
    dotClass: 'bg-rose-500',
    borderAccent: 'border-l-rose-500',
    kpiBorder: 'border-rose-200',
    kpiText: 'text-rose-700',
  },
  Inválido: {
    hint: 'Datos corruptos o dependencia circular',
    badgeClass: 'bg-red-50 text-red-800 ring-red-200',
    dotClass: 'bg-red-600',
    borderAccent: 'border-l-red-600',
    kpiBorder: 'border-red-200',
    kpiText: 'text-red-700',
  },
};

export const SEVERITY_META: Record<AlertSeverity, { label: string; rowClass: string }> = {
  critical: { label: 'Crítica', rowClass: 'border-red-200 bg-red-50 text-red-800' },
  warning: { label: 'Aviso', rowClass: 'border-amber-200 bg-amber-50 text-amber-800' },
  info: { label: 'Info', rowClass: 'border-sky-200 bg-sky-50 text-sky-800' },
};

const svg = (path: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0" aria-hidden="true">${path}</svg>`;

export const ICONS = {
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  table: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>'),
  cards: svg('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>'),
  cycle: svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
  missing: svg('<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  corrupt: svg('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>'),
  cascade: svg('<path d="M4 4h6v6H4zM14 14h6v6h-6z"/><path d="M10 7h4a2 2 0 0 1 2 2v5"/>'),
  alert: svg('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>'),
  arrowRight: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
} as const;

export const renderPillHtml = (text: string, cls = 'bg-slate-100 text-slate-700'): string =>
  `<span class="inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${cls}">${escapeHtml(text)}</span>`;

export const renderStatusBadgeHtml = (status: AvailabilityStatus): string => {
  const m = STATUS_META[status];
  return `<span title="${escapeHtml(m.hint)}" class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${m.badgeClass}"><span class="size-2 rounded-full ${m.dotClass}"></span>${escapeHtml(status)}</span>`;
};
