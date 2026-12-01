# Bitácora de Trabajo con Inteligencia Artificial (`BITACORA-IA.md`)

Registro del desarrollo paso a paso del **Ejercicio 2: Consola Inteligente de Inventario y Dependencias** utilizando Astro y Tailwind CSS v4.3.

---

## 1. Prompts utilizados para definir las reglas de negocio

El trabajo se planificó etapa por etapa, definiendo primero las reglas propias antes de solicitar código:

1. **Prompt inicial de Regla 1 (Disponibilidad):**
   > *"Planiemos paso a paso. 1. En la disponibilidad, quiero que un articulo sea descrito como 'disponible' cuando tenga al menos cinco unidades disponibles. Si tiene menos de cinco y más de cero, será marcado como 'Disponibilidad en riesgo'. Si tiene cero unidades, pero el producto existe, debe ser marcado como 'sin disponibilidad'. Si el producto solicitado no existe, este debe ser marcado como 'Inválido'."*

2. **Revisión crítica y cierre de reglas 1 a 4:**
   La IA cuestionó cuatro casos borde (stock negativo en el JSON, relación entre el umbral `5` y `stockMinimo`, kits con insumos faltantes y estado declarado inconsistente). A partir de esa revisión se definieron las respuestas finales:
   > *"1. si el producto llegara a tener 0 unidades, no se continuará restando su cantidad, puesto que el comprador no podría acceder a comprar este producto. 2. Opción A (disponibilidad por umbral 5 y escasez como alerta independiente). 3. el estado del kit pasaría a 'no disponible' de no existir insumos para ser completado. 4. Si el stock real es 0, entonces este debe mostrarse como 'No disponible'."*
   > *"2. Si el stock disponible es menor al mínimo (el mínimo correspondería a una cantidad entre 1 a 4), este será marcado como sin disponibilidad, puesto que la cantidad será 0. No pueden haber productos negativos. 3. El costo de un kit será igual a la suma de los precios individuales de los insumos, quitando el precio del estuche en el cual estos se resguarden. En el caso de ser un kit grande, el cual necesite tamaño y calidad, se le sumará el 80% del precio de la carcasa utilizada para contener los insumos. 4. Con dependencias inexistentes, debe mostrarse como 'Fuera de stock'."*

3. **Ajuste de contradicciones y refinamiento de Regla 3:**
   - Tras detectar una contradicción matemática en la Regla 2 (`stock = 2 < stockMinimo = 4` no implica `stock = 0`) y distinguir entre `Sin disponibilidad`, `Fuera de stock` (dependencia inexistente) e `Inválido` (corruptos/ciclos), se aprobaron las 4 propuestas consolidadas en `docs/REGLAS-NEGOCIO.md`.
   - Posteriormente, durante la revisión previa a la Etapa 4, se ajustó la regla de **Kit grande**:
     > *"mejor hagamos lo siguiente. En un kit grande, uno con rol carcasa, que sume el 10% del precio total de los insumos. Después de esto, sigamos con la etapa 4."*

---

## 2. Instrucciones utilizadas para generar los datos

Se acordó inicializar Astro + Tailwind CSS v4.3 y generar el esquema TypeScript tolerante (`src/types/inventory.ts`) junto con un archivo JSON tipo API (`src/data/inventory.json`) ambientado en **Equipamiento Técnico y Diagnóstico de Campo**, con **24 artículos** que cubren de forma explícita todas las situaciones problemáticas exigidas:

- Artículos sin stock y estado declarado contradictorio (`INS-005`, `INS-012`).
- Valores de stock inválidos no numéricos (`INS-023` con `"pendiente"`), manteniendo **cero stocks negativos** en el catálogo a pedido expreso del estudiante (el motor sigue normalizando cualquier negativo externo en forma defensiva).
- Costos nulos (`INS-013`) y costos extremos (`INS-007` `$0.05` y `INS-008` `$185,000.00`).
- Dependencias inexistentes (`KIT-019` → `INS-999`) y relaciones inversas inconsistentes (`INS-023` → `KIT-999`).
- Dependencias circulares (`KIT-020` ↔ `CMP-021`).
- Kits estándar con `estuche` (`KIT-014`, `KIT-015`, `KIT-024`), kits grandes con `carcasa` (`KIT-016`, `KIT-018`, `KIT-019`) y subkits anidados con impacto en cascada (`INS-005` → `CMP-017` → `KIT-018`).
- Nombres y descripciones extensas (`INS-009`) y registros sin campos opcionales (`INS-022`).

---

## 3. Prompts de implementación de las funcionalidades

1. **Etapa 3 (Motor de análisis, filtros y pruebas):**
   > *"Continuemos."* (sobre el plan revisado para implementar `inventoryEngine.ts`, `inventoryFilters.ts` y la batería de 30 pruebas en `tests/inventoryEngine.test.ts` antes de pasar a la interfaz).

2. **Ajuste de regla + Etapa 4 (Consola visual):**
   > *"mejor hagamos lo siguiente. En un kit grande, uno con rol carcasa, que sume el 10% del precio total de los insumos. Después de esto, sigamos con la etapa 4."*

3. **Auditoría de calidad de código y usabilidad (principio DRY):**
   > *"Recuerda, utilizar el principio 'Dry Code' En este proyecto. También necesito que sea un poco más intuitivo a la vista."*

4. **Etapa 5 (Auditoría final y entregables):**
   > *"Sí, prosigamos."*

5. **Corrección final de datos y cobertura explícita del Apartado C:**
   > *"No quiero tener productos los cuales tengan stock en negativo. Necesito que sí o sí haga como el apartado C. Análisis de inventario pide: Identificar artículos con stock inferior al mínimo. Detectar artículos sin disponibilidad. Calcular el costo de los elementos individuales. Calcular el costo acumulado de kits o paquetes. Identificar dependencias faltantes. Detectar dependencias circulares. Mostrar qué otros elementos pueden verse afectados cuando falta un insumo."*

---

## 4. Errores detectados en las respuestas de la IA y hallazgos de auditoría

1. **Contradicción inicial entre Regla 1 y Regla 2:** En el borrador inicial se asumía que todo artículo por debajo del mínimo (`1..4`) debía quedar en `0`, lo cual chocaba con la Regla 1 (`1..4` = `Disponibilidad en riesgo`). Se detectó antes de programar.
2. **Regla inicial de costo de carcasa:** La primera implementación aplicaba el `80 %` sobre el precio propio de la carcasa; luego se corrigió a una regla de negocio más representativa del dominio: **10 % del total de los insumos del kit grande** (`KIT-016` pasó de `$560.00` a `$484.00`, `KIT-018` de `$258.00` a `$151.80` y `KIT-019` de `$205.00` a `$93.50`).
3. **Conteo esperado en prueba de navegador (`Sin disponibilidad`):** En la primera prueba funcional en navegador se esperaba ver 3 filas para `Sin disponibilidad` (`KIT-015`, `KIT-018`, `INS-005`), pero la consola mostró **4** al incluir correctamente a `CMP-017`, que también depende de `INS-005` y hereda `Sin disponibilidad`.
4. **Desborde visual y corte de IDs en pantallas medianas (~860 px):** La tabla inicial usaba `table-fixed` sin `whitespace-nowrap` en la columna `ID`, partiendo códigos como `INS-012` en dos líneas y apretando el botón de acción.
5. **Duplicación de marcado y estilos (violación parcial de DRY):** Antes de la refactorización, `KpiCards.astro` repetía 6 tarjetas HTML similares, `CriticalAlertsPanel.astro` repetía 4 secciones, y `consoleClient.ts` mezclaba lógica de estado/eventos con renderizado HTML y etiquetas duplicadas respecto de los componentes Astro.
6. **Inconsistencia menor en KPI "Bajo mínimo" y validaciones defensivas:** La sexta tarjeta KPI mostraba el conteo de `bajoMinimo` pero al hacer clic filtraba por `soloAlertas` (`11` artículos); además, en la auditoría final se detectó que un registro malformado sin campo `nombre` habría dejado un texto vacío y que el resumen de costo parcial en el modal podía enfatizarse mejor.
7. **Stock negativo remanente en el catálogo y visibilidad del Apartado C:** `INS-012` tenía `stockDisponible: -4` en `inventory.json` cuando el estudiante definió no tener productos con stock negativo, y el filtro dedicado `soloBajoMinimo` + un simulador interactivo de impacto por insumo faltante no estaban expuestos directamente en el panel principal.

---

## 5. Correcciones realizadas

1. **Separación de Disponibilidad vs. Escasez:** Se mantuvo la Disponibilidad por umbral (`>= 5`, `1..4`, `0`) y la Escasez (`stock < stockMinimo`) como alerta independiente (`STOCK_BAJO_MINIMO`), normalizando valores negativos/inválidos a `0` con estado `Inválido`.
2. **Cálculo en dos pasadas para Kits Grandes (`src/lib/inventoryEngine.ts`):** En `computeCost`, la pasada 1 calcula todos los insumos/subkits y obtiene `totalInsumos`; la pasada 2 calcula cada `carcasa` como `10 % × totalInsumos × cantidad`, conservando el orden original del desglose.
3. **Refactorización DRY (`src/lib/uiMeta.ts` y `src/lib/consoleRenderers.ts`):**
   - `uiMeta.ts` quedó como única fuente de verdad de colores, textos de ayuda, íconos SVG, formato de moneda y badges para Astro y el cliente.
   - `consoleRenderers.ts` centralizó el renderizado puro reutilizado entre Tabla, Tarjetas y Modal.
   - `KpiCards.astro` y `CriticalAlertsPanel.astro` pasaron a renderizar configuraciones declarativas mediante `.map(...)`.
4. **Mejoras de usabilidad e intuición visual:** Se agregaron leyenda superior de los 5 estados, pills rápidas con contadores sincronizadas con los KPIs, barras visuales de salud de stock, borde lateral por estado (`border-l-4`), tabla con `min-w-[880px]` dentro de contenedor con scroll propio + `whitespace-nowrap` en IDs, y vista de tarjetas por defecto en pantallas pequeñas (`< 768 px`).
5. **Endurecimiento en auditoría final (Etapa 5):**
   - Se alineó la sexta tarjeta KPI (`Con alertas` con su conteo real `11` y detalle de `bajoMinimo`).
   - Se agregó `nombreDe(raw)` en `inventoryEngine.ts` (`'Artículo sin nombre'` + alerta `REGISTRO_INCOMPLETO` si falta `nombre`).
   - Se añadió el sufijo `(parcial — faltan datos válidos)` al resumen de costo en `consoleRenderers.ts` cuando `!costoConfiable`, y se cubrió el caso malformado en `tests/inventoryEngine.test.ts`.
6. **Eliminación de stocks negativos y panel completo del Apartado C:**
   - Se actualizó `INS-012` a `stockDisponible: 0` en `inventory.json` (verificado por test: cero stocks negativos en el catálogo, manteniendo la normalización defensiva en `inventoryEngine.ts` probada con un caso sintético).
   - Se agregó el filtro `soloBajoMinimo` (`#low-stock-toggle` y acción rápida desde el panel).
   - Se amplió `CriticalAlertsPanel.astro` para mostrar de forma explícita y reutilizable los 7 puntos del Apartado C, incluyendo rango/totales de costos individuales, lista de kits acumulados y un simulador interactivo de impacto en cascada (`#impact-sim-select`) que reutiliza `renderImpactList` de `consoleRenderers.ts` (34 pruebas en total).

---

## 6. Justificación de las decisiones técnicas adoptadas

- **Astro 7 + Tailwind CSS v4.3 con `@tailwindcss/vite`:** Configuración nativa recomendada para Tailwind v4 (sin la integración legada de v3), manteniendo cero JS innecesario en el shell estático y cargando únicamente el controlador de consola en el cliente.
- **Datos crudos tolerantes vs. dominio analizado (`src/types/inventory.ts`):** Separar `RawArticle` de `AnalyzedArticle` permite recibir registros corruptos o incompletos del JSON sin fallar en tiempo de ejecución y aislar toda la normalización en `analyzeInventory`.
- **Grafo con DFS para ciclos y BFS para impacto (`src/lib/inventoryEngine.ts`):** El recorrido DFS con pila de ancestros (`path`) corta cualquier ciclo antes de entrar en recursión infinita y reconstruye la ruta exacta (`A → B → A`). Sobre las aristas inversas reales (`parentsOf`), un BFS calcula tanto los dependientes directos (profundidad 1) como los indirectos (profundidad `>= 2`).
- **Serialización estática segura en `src/pages/index.astro`:** El análisis se calcula en compilación y se incrusta en `<script type="application/json">` escapando `<` como `\u003c`, evitando peticiones extra y garantizando coherencia inmediata entre KPIs, alertas y tabla/tarjetas.
- **Validación automática + prueba en navegador real:** `Vitest` verifica de forma determinista las 34 reglas y casos borde (incluyendo simulación de artículos agregados en caliente), complementado con pruebas reales de interacción y diseño responsive en navegador.

---

## Anexo — Registro para prueba de exigencia durante la actividad

*(Completar durante la evaluación si el docente incorpora los 2 artículos adicionales en clase)*

- **Artículos incorporados:** *(IDs y condiciones agregadas en `src/data/inventory.json`)*
- **Prompt utilizado para investigar y resolver el impacto:** *(Redactar aquí el prompt específico aplicado)*
- **Consecuencias detectadas y resultado verificado:** *(Anotar el comportamiento observado en consola y en `npm test`)*
