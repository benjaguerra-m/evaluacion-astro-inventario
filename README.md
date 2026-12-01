# Consola Inteligente de Inventario y Dependencias

Consola administrativa desarrollada con **Astro 7** y **Tailwind CSS v4.3** para consultar, filtrar y auditar un inventario técnico (24 artículos entre insumos, herramientas, contenedores, productos compuestos y kits), detectando inconsistencias de datos, dependencias faltantes, ciclos circulares e impacto en cascada.

## Stack tecnológico

- **Astro** `7.4.13` (generación estática con islas de cliente TypeScript)
- **Tailwind CSS** `4.3.5` mediante `@tailwindcss/vite` (`4.3.5`)
- **TypeScript** (configuración `astro/tsconfigs/strict`)
- **Vitest** `5.1.2` para pruebas unitarias de lógica de negocio y filtros

## Instalación y ejecución

Requisitos previos: **Node.js** y **npm**.

```bash
# 1. Instalar dependencias
npm install

# 2. Levantar el entorno de desarrollo
npm run dev

# 3. Ejecutar los tests unitarios (34 pruebas)
npm test

# 4. Compilar para producción
npm run build

# 5. Previsualizar la compilación de producción
npm run preview
```

## Estructura del proyecto

```text
├── docs/
│   └── REGLAS-NEGOCIO.md          # Especificación formal de las 4 reglas de negocio
├── src/
│   ├── components/
│   │   ├── ArticleDetailModal.astro   # Modal accesible (<dialog>) con ficha técnica
│   │   ├── ConsoleControls.astro      # Buscador, filtros combinables, pills y vistas
│   │   ├── CriticalAlertsPanel.astro  # Centro de alertas (ciclos, faltantes, corruptos, cascada)
│   │   └── KpiCards.astro             # Indicadores interactivos del inventario
│   ├── data/
│   │   └── inventory.json             # Fuente JSON tipo API con 24 artículos
│   ├── layouts/
│   │   └── Layout.astro               # Layout base responsive
│   ├── lib/
│   │   ├── consoleClient.ts           # Controlador de estado y eventos de la consola
│   │   ├── consoleRenderers.ts        # Renderizadores puros DRY (tabla, tarjetas, detalle)
│   │   ├── inventoryEngine.ts         # Motor de análisis, costos, ciclos e impacto
│   │   ├── inventoryFilters.ts        # Búsqueda, filtros combinables y ordenamiento
│   │   └── uiMeta.ts                  # Metadatos visuales, íconos, colores y formatos (DRY)
│   ├── pages/
│   │   └── index.astro                # Entrada principal de la consola
│   ├── styles/
│   │   └── global.css                 # Importación de Tailwind CSS v4.3 y estilos base
│   └── types/
│       └── inventory.ts               # Tipos crudos tolerantes y dominio analizado
├── tests/
│   └── inventoryEngine.test.ts        # Casos de prueba de reglas, filtros y exigencia
├── astro.config.mjs
├── BITACORA-IA.md                     # Registro del proceso real de prompts y auditoría
└── README.md
```

## Reglas de negocio resumidas

El detalle completo está en [`docs/REGLAS-NEGOCIO.md`](docs/REGLAS-NEGOCIO.md):

1. **Disponibilidad (5 estados cerrados):** `Disponible` (stock `>= 5` y dependencias OK), `Disponibilidad en riesgo` (`1..4` o insumo en riesgo), `Sin disponibilidad` (`0` o insumo sin stock), `Fuera de stock` (dependencia inexistente) e `Inválido` (producto inexistente, dato corrupto o dependencia circular). El estado calculado siempre prevalece sobre `estadoDeclarado`.
2. **Escasez y datos inválidos:** La alerta `STOCK_BAJO_MINIMO` se evalúa de forma independiente cuando `stock < stockMinimo`. Los stocks negativos o no numéricos se normalizan a `0` para evitar saldos negativos y marcan el artículo como `Inválido`.
3. **Costos acumulados:**
   - **Individuales / contenedores:** costo unitario propio.
   - **Kit estándar:** suma de `costo × cantidad` de sus dependencias **excluyendo** el `estuche` (`0%`).
   - **Kit grande:** suma de `costo × cantidad` de insumos/subkits **más el 10 % del precio total de los insumos** por cada `carcasa` válida.
   - **Productos compuestos:** suma recursiva de sus insumos.
   - Si falta una dependencia o hay un ciclo, se corta la recursión y se marca el costo como parcial/no confiable.
4. **Dependencias e impacto:** Detección de ciclos mediante DFS sin bucle infinito e impacto en cascada (directos e indirectos) mediante BFS sobre relaciones inversas.

## Casos de prueba verificados en el dataset (`src/data/inventory.json`)

| Caso | Artículos / Ejemplos | Resultado esperado y verificado |
|---|---|---|
| Stock normal, riesgo y bajo mínimo | `INS-001`, `INS-004` (`2 < 4`), `INS-006` (`6 < 10`), `INS-008` (`3 >= 2`) | `INS-006` es `Disponible` con alerta de escasez; `INS-008` está en riesgo sin escasez |
| Sin stock y estado inconsistente | `INS-005` (`0`), `INS-012` (`0`, mín. `3`, ambos declarados `"Disponible"`) | `Sin disponibilidad` + alertas `SIN_STOCK` y `ESTADO_INCONSISTENTE` (`INS-012` además `STOCK_BAJO_MINIMO`) |
| Stock inválido (texto, sin valores negativos en catálogo) | `INS-023` (`"pendiente"`) | Normalizado a `0`, estado `Inválido`, alerta `STOCK_INVALIDO` (ningún producto del JSON tiene stock negativo) |
| Costo faltante y registro incompleto | `INS-013` (`null`), `INS-022` (sin campos opcionales) | `INS-013` es `Inválido`; `INS-022` es `Disponible` con alerta `REGISTRO_INCOMPLETO` |
| Costos extremos y textos extensos | `INS-007` (`$0.05`), `INS-008` (`$185,000.00`), `INS-009` | Formateo monetario limpio y truncado/ajuste sin desbordar la UI |
| Kit estándar (excluye estuche) | `KIT-014` (`42 + 2×14`, `CNT-010` al `0%`) | `$70.00` (confiable) |
| Kit grande (+10 % total insumos por carcasa) | `KIT-016` (`440 + 10%×440`), `KIT-018` (`138 + 10%×138`) | `$484.00` (`KIT-016`) y `$151.80` (`KIT-018`, anidado con `CMP-017`) |
| Dependencia inexistente | `KIT-019` → `INS-999` | Estado `Fuera de stock`, costo parcial `$93.50` (`COSTO_INCOMPLETO`) |
| Dependencia circular | `KIT-020` ↔ `CMP-021` | Estado `Inválido`, ruta `KIT-020 → CMP-021 → KIT-020` |
| Impacto en cascada y relación inversa | `INS-005`; `INS-023` (`KIT-999`) | `INS-005` bloquea directamente a `KIT-015`, `CMP-017` e indirectamente a `KIT-018` |

## Apartado C — Análisis de inventario en la consola

El panel **Análisis de inventario y alertas críticas** ([`CriticalAlertsPanel.astro`](src/components/CriticalAlertsPanel.astro)) y la barra de filtros ([`ConsoleControls.astro`](src/components/ConsoleControls.astro)) cubren explícitamente los 7 puntos requeridos:

1. **Stock inferior al mínimo:** listado directo + filtro dedicado `Solo bajo mínimo` (`soloBajoMinimo`).
2. **Artículos sin disponibilidad / fuera de stock:** listado agrupado + filtro rápido por estado.
3. **Costo de elementos individuales:** rango y valoración total individual, más detalle unitario por artículo.
4. **Costo acumulado de kits o paquetes:** desglose por dependencia (con regla de estuche `0 %` y carcasa `+10 %` del total de insumos).
5. **Dependencias faltantes:** detección y chips clicables (`KIT-019 → falta INS-999`).
6. **Dependencias circulares:** detección de ciclos con ruta exacta (`KIT-020 → CMP-021 → KIT-020`).
7. **Impacto al faltar un insumo:** simulador interactivo en el panel y sección de impacto en cada ficha técnica (afectados directos e indirectos).
