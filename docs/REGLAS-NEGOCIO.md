# Reglas de negocio — Consola Inteligente de Inventario y Dependencias

Definidas en la Etapa 1 (acordadas con el estudiante antes de escribir código).

## Regla 1 — Disponibilidad (estados cerrados)

| Estado | Condición |
|---|---|
| `Disponible` | Stock `>= 5` (kits/compuestos: además todas sus dependencias válidas y disponibles). |
| `Disponibilidad en riesgo` | Stock `1..4` (kits/compuestos: al menos una dependencia en riesgo y ninguna sin stock, inexistente o circular). |
| `Sin disponibilidad` | Stock `= 0` (kits/compuestos: falta stock en algún insumo existente). |
| `Fuera de stock` | Artículo/kit con al menos una dependencia **inexistente**. |
| `Inválido` | Artículo inexistente consultado, dato corrupto (stock/costo negativo, nulo o no numérico) o involucrado en una dependencia circular. |

- El estado **calculado** siempre prevalece sobre el `estadoDeclarado` del JSON. Toda discrepancia genera una alerta de inconsistencia.

## Regla 2 — Escasez y datos inválidos

- La escasez es una **alerta independiente** de la disponibilidad (Opción A): se dispara cuando `stock normalizado < stockMinimo` (alerta `stockBajoMinimo`).
- Los stocks negativos, nulos o no numéricos se **normalizan a 0** para los cálculos (no existen saldos negativos), el artículo se marca `Inválido` y se emite una alerta de dato corrupto.

## Regla 3 — Costos acumulados de kits y compuestos

- Artículo individual / contenedor: costo unitario propio (si es válido y `>= 0`).
- **Kit estándar** (`tipoKit: "estandar"`): suma de `costoEfectivo(dependencia) × cantidad`, **excluyendo** las dependencias con rol `estuche` (aportan `$0`).
- **Kit grande** (`tipoKit: "grande"`): suma de `costoEfectivo × cantidad` de insumos/subkits, más el **10 % del precio total de los insumos** por cada dependencia con rol `carcasa` válida (no se usa el costo propio de la carcasa).
- **Producto compuesto**: suma recursiva `costoEfectivo × cantidad` de sus dependencias.
- Kits anidados usan el costo acumulado del subkit.
- Si hay dependencia inexistente, costo inválido o ciclo: se corta la recursión, se calcula el costo parcial de lo válido y se marca **"Costo incompleto / no confiable"**.

## Regla 4 — Dependencias, ciclos e impacto

- Dependencia inexistente → el artículo pasa a `Fuera de stock` + alerta.
- Dependencia circular → se detecta recorriendo el grafo con el conjunto de ancestros, se corta la recursión, los involucrados pasan a `Inválido` y se muestra la ruta del ciclo.
- Impacto en cascada: cuando un insumo falta (sin stock, fuera de stock o inválido) se informan los artículos afectados **directamente** y los afectados **indirectamente** (transitivos).
