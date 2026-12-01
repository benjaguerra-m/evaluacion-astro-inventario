/**
 * Renderizadores puros (datos → HTML). No tocan el DOM ni guardan estado.
 * Tabla, tarjetas y detalle reutilizan los mismos bloques para no repetir markup.
 */
import type { AnalyzedArticle, DependencyBreakdown } from '../types/inventory';
import {
  ICONS,
  SEVERITY_META,
  STATUS_META,
  escapeHtml as esc,
  formatCurrency,
  getArticleTypeLabel,
  renderPillHtml as pill,
  renderStatusBadgeHtml,
} from './uiMeta';

const btnOutline =
  'rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-900';

const rawStock = (a: AnalyzedArticle) =>
  a.stockRaw === undefined ? 'faltante' : (JSON.stringify(a.stockRaw) ?? 'faltante');

/* ------------------------- bloques reutilizables ------------------------- */

export function renderStockBlock(a: AnalyzedArticle): string {
  const min = a.stockMinimo === null ? 'sin mín.' : `mín. ${a.stockMinimo}`;
  const target = Math.max(a.stockMinimo ?? 5, 5);
  const pct = Math.min(100, Math.round((a.stockDisponible / target) * 100));
  const barColor = !a.stockValido
    ? 'bg-red-500'
    : a.stockDisponible === 0
      ? 'bg-red-500'
      : a.stockDisponible < 5 || a.stockBajoMinimo
        ? 'bg-amber-500'
        : 'bg-emerald-500';
  const notes = [
    !a.stockValido ? `<span class="block text-[11px] text-red-700">Dato inválido: ${esc(rawStock(a))}</span>` : '',
    a.stockBajoMinimo ? '<span class="block text-[11px] text-amber-700">Bajo el mínimo</span>' : '',
  ].join('');
  return `<span class="whitespace-nowrap"><span class="text-base font-semibold tabular-nums">${a.stockDisponible}</span> <span class="text-xs text-slate-500">/ ${esc(min)}</span></span>
    <span class="mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"><span class="block h-full rounded-full ${barColor}" style="width:${pct}%"></span></span>${notes}`;
}

export function renderCostBlock(a: AnalyzedArticle, moneda: string): string {
  if (a.costoEfectivo === null) return '<span class="font-medium text-red-700">Costo inválido</span>';
  const kind = a.esCompuesto ? 'Acumulado' : 'Unitario';
  const partial = a.costoConfiable ? '' : ` ${pill('Parcial', 'bg-amber-100 text-amber-800')}`;
  return `<span class="whitespace-nowrap font-semibold tabular-nums">${esc(formatCurrency(a.costoEfectivo, moneda))}</span><span class="block text-[11px] text-slate-500">${kind}${partial}</span>`;
}

export function renderRelationBadges(a: AnalyzedArticle): string {
  const crit = a.alertas.filter((x) => x.severity === 'critical').length;
  const badges: [boolean, string, string?][] = [
    [a.esCompuesto, `${a.dependencias.length} componentes`],
    [a.usadoEnKitsReales.length > 0, `usado en ${a.usadoEnKitsReales.length}`],
    [a.ciclosDetectados.length > 0, 'ciclo', 'bg-red-100 text-red-800'],
    [a.dependenciasFaltantes.length > 0, 'dependencia faltante', 'bg-rose-100 text-rose-800'],
    [a.afectaAOtrosActualmente, `bloquea ${a.impactoSiFalta.length}`, 'bg-orange-100 text-orange-800'],
    [a.alertas.some((x) => x.code === 'ESTADO_INCONSISTENTE'), 'estado declarado distinto', 'bg-amber-100 text-amber-800'],
    [a.esRegistroIncompleto, 'registro incompleto', 'bg-sky-100 text-sky-800'],
    [crit > 0, `${crit} crítica(s)`, 'bg-red-100 text-red-800'],
  ];
  return badges
    .filter(([on]) => on)
    .map(([, text, cls]) => pill(text, cls))
    .join(' ');
}

const renderShortDesc = (a: AnalyzedArticle) =>
  a.descripcion
    ? `<p class="line-clamp-2 break-words text-xs text-slate-500">${esc(a.descripcion)}</p>`
    : '<p class="text-xs italic text-slate-400">Sin descripción registrada</p>';

const renderDetailButton = (id: string, extra = '') =>
  `<button type="button" data-open-detail="${esc(id)}" class="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-sm font-medium ${btnOutline} ${extra}">Ver detalle ${ICONS.arrowRight}</button>`;

/* ----------------------------- lista principal ----------------------------- */

export function renderTable(rows: AnalyzedArticle[], moneda: string): string {
  const th = 'px-3 py-2 whitespace-nowrap';
  const body = rows
    .map(
      (a) => `
    <tr data-open-detail="${esc(a.id)}" class="cursor-pointer border-l-4 align-top hover:bg-slate-50 ${STATUS_META[a.estadoDisponibilidad].borderAccent}">
      <td class="whitespace-nowrap px-3 py-3 font-mono text-xs font-semibold">${esc(a.id)}</td>
      <td class="min-w-[230px] max-w-[340px] px-3 py-3">
        <p class="line-clamp-2 break-words font-medium">${esc(a.nombre)}</p>
        ${renderShortDesc(a)}
        <p class="mt-1 flex flex-wrap gap-1">${pill(getArticleTypeLabel(a))} ${pill(a.categoria)}</p>
      </td>
      <td class="px-3 py-3">${renderStockBlock(a)}</td>
      <td class="px-3 py-3">${renderCostBlock(a, moneda)}</td>
      <td class="px-3 py-3">${renderStatusBadgeHtml(a.estadoDisponibilidad)}</td>
      <td class="min-w-[180px] px-3 py-3"><div class="flex flex-wrap gap-1">${renderRelationBadges(a)}</div></td>
      <td class="whitespace-nowrap px-3 py-3">${renderDetailButton(a.id)}</td>
    </tr>`,
    )
    .join('');
  return `<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
    <table class="w-full min-w-[880px] text-left text-sm">
      <thead class="bg-slate-100 text-xs uppercase tracking-wide text-slate-600"><tr>
        <th class="${th}">ID</th><th class="${th}">Artículo</th><th class="${th}">Stock</th><th class="${th}">Costo</th><th class="${th}">Estado</th><th class="${th}">Relaciones y alertas</th><th class="${th}"><span class="sr-only">Acción</span></th>
      </tr></thead>
      <tbody class="divide-y divide-slate-100">${body}</tbody>
    </table></div>`;
}

export function renderCards(rows: AnalyzedArticle[], moneda: string): string {
  const cards = rows
    .map(
      (a) => `
    <article class="flex min-w-0 flex-col gap-3 rounded-xl border border-l-4 border-slate-200 bg-white p-4 shadow-xs ${STATUS_META[a.estadoDisponibilidad].borderAccent}">
      <div class="flex items-start justify-between gap-2">
        <span class="font-mono text-xs font-semibold text-slate-600">${esc(a.id)}</span>
        ${renderStatusBadgeHtml(a.estadoDisponibilidad)}
      </div>
      <div class="min-w-0">
        <h3 class="line-clamp-2 break-words font-semibold">${esc(a.nombre)}</h3>
        ${renderShortDesc(a)}
        <p class="mt-1 flex flex-wrap gap-1">${pill(getArticleTypeLabel(a))} ${pill(a.categoria)}</p>
      </div>
      <dl class="grid grid-cols-2 gap-3">
        <div><dt class="text-[11px] uppercase text-slate-500">Stock</dt><dd>${renderStockBlock(a)}</dd></div>
        <div><dt class="text-[11px] uppercase text-slate-500">Costo</dt><dd>${renderCostBlock(a, moneda)}</dd></div>
      </dl>
      <div class="flex flex-wrap gap-1">${renderRelationBadges(a)}</div>
      ${renderDetailButton(a.id, 'mt-auto w-full')}
    </article>`,
    )
    .join('');
  return `<div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">${cards}</div>`;
}

export function renderEmptyState(query: string): string {
  const q = query.trim();
  const reason = q
    ? `Nada coincide con "${esc(q)}" y los filtros activos. Si buscabas un artículo puntual, no existe en el catálogo (estado: Inválido, Regla 1).`
    : 'Ningún artículo cumple los filtros activos.';
  return `<div class="mx-auto mb-2 flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">${ICONS.search}</div>
    <p class="text-base font-semibold">No se encontraron artículos</p>
    <p class="mx-auto mt-1 max-w-md text-sm text-slate-600">${reason}</p>
    <button type="button" data-reset class="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700">Limpiar filtros</button>`;
}

/* --------------------------------- detalle --------------------------------- */

const renderSection = (title: string, inner: string) =>
  `<section><h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">${esc(title)}</h3>${inner}</section>`;

const renderArticleLink = (id: string, exists: boolean) =>
  exists
    ? `<button type="button" data-open-detail="${esc(id)}" class="font-mono text-xs font-semibold text-sky-700 underline hover:text-sky-900">${esc(id)}</button>`
    : `<span class="font-mono text-xs font-semibold text-red-700">${esc(id)}</span> ${pill('No existe', 'bg-red-100 text-red-800')}`;

const renderMetric = (label: string, value: string, note = '') =>
  `<div class="rounded-lg border border-slate-200 p-3"><p class="text-[11px] uppercase text-slate-500">${label}</p><p class="mt-0.5 text-base">${value}</p>${note}</div>`;

/** "Insumos $440.00 + carcasa (10%) $44.00 = $484.00", armado con los mismos subtotales de la tabla. */
function renderCostSummary(a: AnalyzedArticle, moneda: string): string {
  const money = (n: number) => formatCurrency(n, moneda);
  const sum = (ds: DependencyBreakdown[]) => ds.reduce((s, d) => s + (d.subtotal ?? 0), 0);
  const grande = a.tipo === 'kit' && a.tipoKit === 'grande';
  const carcasas = grande ? a.dependencias.filter((d) => d.rol === 'carcasa') : [];
  const estuches = a.tipo === 'kit' && !grande ? a.dependencias.filter((d) => d.rol === 'estuche') : [];
  const insumos = a.dependencias.filter((d) => !carcasas.includes(d));
  const parts = [`Insumos ${money(sum(insumos))}`];
  if (carcasas.length) parts.push(`carcasa (10% de insumos) ${money(sum(carcasas))}`);
  const excluded = estuches.reduce((s, d) => s + (d.costoUnitarioAplicado ?? 0) * d.cantidad, 0);
  const note = estuches.length ? ` · estuche excluido (${money(excluded)} no suma)` : '';
  const total = a.costoAcumulado === null ? '—' : money(a.costoAcumulado);
  const partialSuffix = a.costoConfiable ? '' : ' (parcial — faltan datos válidos)';
  return `<p class="rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><span class="block text-xs text-slate-500">${esc(a.reglaCostoAplicada)}</span><span class="mt-1 block font-medium">${esc(parts.join(' + '))} = ${esc(total)}${esc(note)}${esc(partialSuffix)}</span></p>`;
}

export function renderDetailHeader(a: AnalyzedArticle): string {
  return `<div class="flex flex-wrap items-center gap-2">
      <span class="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">${esc(a.id)}</span>
      ${renderStatusBadgeHtml(a.estadoDisponibilidad)} ${pill(getArticleTypeLabel(a))}
    </div>
    <p class="mt-1 text-xs text-slate-500">${esc(STATUS_META[a.estadoDisponibilidad].hint)}</p>
    <h2 id="detail-title" class="mt-1 break-words text-lg font-semibold leading-snug">${esc(a.nombre)}</h2>`;
}

function renderDependencyTable(a: AnalyzedArticle, moneda: string): string {
  const rows = a.dependencias
    .map((d) => {
      const rule = !d.existe
        ? 'Dependencia inexistente'
        : d.enCiclo
          ? 'Ciclo: recursión cortada'
          : !d.cantidadValida
            ? 'Cantidad inválida'
            : (d.notaRegla ?? '100%');
      return `<tr class="align-top">
        <td class="px-2 py-2">${renderArticleLink(d.articuloId, d.existe)}<span class="block break-words text-xs text-slate-500">${esc(d.nombre ?? '')}</span></td>
        <td class="px-2 py-2 text-xs">${esc(d.rol)}</td>
        <td class="px-2 py-2 text-xs tabular-nums">${d.cantidadValida ? d.cantidad : '—'}</td>
        <td class="px-2 py-2">${renderStatusBadgeHtml(d.estadoDependencia)}</td>
        <td class="px-2 py-2 text-xs">${esc(rule)}</td>
        <td class="whitespace-nowrap px-2 py-2 text-right text-xs tabular-nums">${d.subtotal === null ? '—' : esc(formatCurrency(d.subtotal, moneda))}</td>
      </tr>`;
    })
    .join('');
  const th = 'px-2 py-1.5';
  return `<div class="overflow-x-auto rounded-lg border border-slate-200"><table class="min-w-full text-left text-sm">
    <thead class="bg-slate-50 text-[11px] uppercase text-slate-500"><tr><th class="${th}">Artículo</th><th class="${th}">Rol</th><th class="${th}">Cant.</th><th class="${th}">Estado</th><th class="${th}">Regla</th><th class="${th} text-right">Subtotal</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${rows}</tbody></table></div>`;
}

export function renderImpactList(a: AnalyzedArticle): string {
  if (!a.impactoSiFalta.length) return '<p class="text-sm text-slate-500">Ningún artículo depende de este.</p>';
  const tone = a.afectaAOtrosActualmente ? 'border-orange-200 bg-orange-50' : 'border-slate-200';
  return `<ul class="space-y-1.5">${a.impactoSiFalta
    .map((i) => {
      const direct = i.nivel === 'directo';
      return `<li class="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${tone}">
        ${pill(direct ? 'Directo' : 'Indirecto', direct ? 'bg-orange-100 text-orange-800' : 'bg-slate-200 text-slate-700')}
        ${renderArticleLink(i.articuloId, true)}
        <span class="min-w-0 break-words text-xs text-slate-600">${esc(i.nombre)}</span>
        <span class="w-full break-words font-mono text-[11px] text-slate-500">${esc(i.ruta.join(' → '))}</span></li>`;
    })
    .join('')}</ul>`;
}

export function renderDetailBody(a: AnalyzedArticle, moneda: string): string {
  const none = (text: string) => `<span class="text-sm text-slate-500">${text}</span>`;
  const noConfirmados = a.perteneceAKitsDeclarado.filter((k) => !a.usadoEnKitsReales.includes(k));
  const sections: string[] = [
    a.descripcion
      ? `<p class="break-words text-sm leading-relaxed text-slate-700">${esc(a.descripcion)}</p>`
      : '<p class="rounded-lg border border-dashed border-slate-300 p-3 text-sm italic text-slate-500">Sin descripción registrada.</p>',
    `<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      ${renderMetric('Stock normalizado', `<span class="font-semibold tabular-nums">${a.stockDisponible}</span>`, a.stockValido ? '' : `<p class="text-[11px] text-red-700">Valor original: ${esc(rawStock(a))}</p>`)}
      ${renderMetric('Stock mínimo', a.stockMinimo === null ? none('No definido') : `<span class="font-semibold tabular-nums">${a.stockMinimo}</span>`, a.stockBajoMinimo ? '<p class="text-[11px] text-amber-700">Stock bajo el mínimo</p>' : '')}
      ${renderMetric(a.esCompuesto ? 'Costo acumulado' : 'Costo unitario', a.costoEfectivo === null ? '<span class="font-semibold text-red-700">Costo inválido</span>' : `<span class="font-semibold tabular-nums">${esc(formatCurrency(a.costoEfectivo, moneda))}</span>`, a.costoConfiable ? '' : '<p class="text-[11px] text-amber-700">Parcial / no confiable</p>')}
      ${renderMetric('Categoría', `<span class="break-words text-sm">${esc(a.categoria)}</span>`)}
    </div>`,
    renderSection(
      'Cálculo de costo',
      a.esCompuesto
        ? renderCostSummary(a, moneda)
        : `<p class="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">${esc(a.reglaCostoAplicada)}</p>`,
    ),
  ];

  if (a.alertas.length) {
    sections.push(
      renderSection(
        `Alertas detectadas (${a.alertas.length})`,
        `<ul class="space-y-1.5">${a.alertas
          .map((x) => {
            const m = SEVERITY_META[x.severity];
            return `<li class="flex gap-2 rounded-lg border px-3 py-2 text-sm ${m.rowClass}"><span class="shrink-0 text-[11px] font-semibold uppercase">${m.label}</span><span class="min-w-0 break-words">${esc(x.message)}</span></li>`;
          })
          .join('')}</ul>`,
      ),
    );
  }
  if (a.esCompuesto) sections.push(renderSection('Desglose de dependencias', renderDependencyTable(a, moneda)));
  if (a.ciclosDetectados.length) {
    sections.push(
      renderSection(
        'Rutas circulares detectadas',
        `<ul class="space-y-1">${a.ciclosDetectados
          .map(
            (c) =>
              `<li class="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-mono text-xs text-red-800">${esc(c.join(' → '))}</li>`,
          )
          .join('')}</ul>`,
      ),
    );
  }
  sections.push(
    renderSection(
      a.afectaAOtrosActualmente ? 'Impacto activo (este artículo falta hoy)' : 'Impacto si falta este artículo',
      renderImpactList(a),
    ),
    renderSection(
      'Pertenencia y compatibilidades',
      `<div class="space-y-2 text-sm">
        <p><span class="text-slate-500">Usado en:</span> ${a.usadoEnKitsReales.length ? a.usadoEnKitsReales.map((k) => renderArticleLink(k, true)).join(' · ') : none('No es usado por ningún kit.')}</p>
        ${noConfirmados.length ? `<p class="text-amber-700">Declara pertenecer a (no confirmado): ${noConfirmados.map(esc).join(', ')}</p>` : ''}
        <p><span class="text-slate-500">Compatible con:</span> ${a.compatibilidades.length ? a.compatibilidades.map((c) => renderArticleLink(c.id, c.existe)).join(' · ') : none('Sin compatibilidades registradas.')}</p>
      </div>`,
    ),
  );
  return sections.join('');
}
