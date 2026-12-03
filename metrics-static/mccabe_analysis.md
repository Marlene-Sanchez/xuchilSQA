# Análisis de Complejidad Ciclomática de McCabe (V(G))

## 1. Fórmulas utilizadas

Para evaluar la complejidad lógica de los endpoints y servicios del backend (Pressman Cap. 23; Sommerville Cap. 24) se aplicaron las dos formas equivalentes de la complejidad ciclomática de McCabe:

- Fórmula topológica sobre el grafo de flujo de control (CFG):
  $$V(G) = E - N + 2P_{\text{comp}}$$
  donde $E$ es el número de aristas, $N$ el número de nodos y $P_{\text{comp}} = 1$ para un método individual.
- Fórmula basada en nodos predicado:
  $$V(G) = P + 1$$
  donde $P$ es el total de puntos de decisión (`if`, `?:`, `case`, `for`, `while`, `catch`, `&&`, `||`, `??`).

El conteo automático sobre el AST de TypeScript se ejecutó con `metrics-static/scripts/calculate_metrics.ts`, tomando los directorios `src/app/api` y `src/lib`.

## 2. Métodos más complejos del backend

| Rango | Archivo | Función | Línea | Predicados ($P$) | $V(G) = P + 1$ | LOC |
|---|---|---|---|---|---|---|
| 1 | `src/app/api/step-executions/[stepId]/[action]/route.ts` | `POST` | 10 | 46 | **47** | 266 |
| 2 | `src/app/api/process-runs/[id]/finish/route.ts` | `POST` | 11 | 34 | **35** | 172 |
| 3 | `src/app/api/orders/[id]/status/route.ts` | `PUT` | 7 | 32 | **33** | 183 |
| Ref | `src/lib/consumption.ts` | `consumeForStep` | 45 | 12 | **13** | 127 |

## 3. Análisis del método 1: `POST` en `step-executions/[stepId]/[action]/route.ts`

Este endpoint controla las transiciones de estado de cada paso de producción (`start`, `pause`, `resume`, `finish`), actualiza la corrida (`ProcessRun`), registra pausas (`ProcessPause`), descuenta materia prima en el inicio del paso mediante `consumeForStep` y calcula la duración efectiva al finalizar.

### Desglose de nodos predicado ($P = 46$)

El script AST contabilizó 46 predicados dentro de `POST` (incluyendo los callbacks internos dentro de `prisma.$transaction`):
- Validación inicial y búsqueda: `isNaN(stepId)`, `!validActions.includes(action)`, `payload?.workerId ?? null`, `!currentStep` (4 predicados).
- Rama `case "start"`: validación de `PENDING`, parseo opcional de `materials` (`startBody && Array.isArray(...)`, condiciones `typeof` encadenadas con `&&`, `catch` silencioso), lógica dentro de `$transaction` (`runStatus === PLANNED || runStatus === PAUSED`, `if (PLANNED)`, `createdByWorkerId == null && workerId`, operador ternario, `if (PAUSED)`, `if (openPause)`, objetos condicionales con ternarios para `workerId` y `startedAt`), y `catch` con `instanceof InsufficientStockError` (21 predicados).
- Rama `case "resume"`: `runStatus !== PAUSED`, `status !== BLOCKED`, `!activePause` (3 predicados).
- Rama `case "pause"`: `status !== IN_PROGRESS`, `catch` de JSON inválido, `!result.success`, `runStatus !== PAUSED` (4 predicados).
- Rama `case "finish"`: `status !== IN_PROGRESS && status !== BLOCKED`, `status === BLOCKED`, `if (openPause)`, `runStatus === PAUSED`, bucle `for (const pause of completedPauses)`, `if (pause.endedAt && pause.startedAt)`, ternarios de `startedAt`, `if (overlapEnd > overlapStart)` y ternario de `totalTimeMs` (12 predicados).
- Resto de control de flujo: `default` del `switch` y `catch (error)` global (2 predicados).

### Diagrama de flujo por bloques principales

El siguiente diagrama resume las ramas principales del endpoint (vista agrupada por bloques; el valor $V(G)=47$ considera todas las decisiones internas de cada bloque).

```mermaid
flowchart TD
    N1([Inicio POST]) --> N2{stepId es NaN?}
    N2 -- Sí --> E1([400 idError])
    N2 -- No --> N3{action en validActions?}
    N3 -- No --> E2([400 Invalid action])
    N3 -- Sí --> N4[verifySession y buscar stepExecution]
    N4 --> N5{Existe currentStep?}
    N5 -- No --> E3([404 notFoundError])
    N5 -- Sí --> N6{switch action}

    N6 -- start --> S1{status == PENDING?}
    S1 -- No --> ES1([400 Must be PENDING])
    S1 -- Sí --> S2[Leer body opcional de materiales]
    S2 --> S3[Transacción: actualizar run, consumeForStep y pasar a IN_PROGRESS]
    S3 -- InsufficientStockError --> ES2([409 Conflicto de stock])
    S3 -- OK --> RET([200 JSON updated])

    N6 -- pause --> P1{status == IN_PROGRESS?}
    P1 -- No --> EP1([400 Must be IN_PROGRESS])
    P1 -- Sí --> P2[Validar JSON con processPauseSchema]
    P2 -- Inválido --> EP2([400 Invalid request body])
    P2 -- Válido --> P3[Transacción: pausar run y crear ProcessPause]
    P3 --> U1[Actualizar step a BLOCKED] --> RET

    N6 -- resume --> R1{runStatus == PAUSED y step == BLOCKED?}
    R1 -- No --> ER1([400 Estado inválido])
    R1 -- Sí --> R2{Existe ProcessPause abierto?}
    R2 -- No --> ER2([404 No active pause])
    R2 -- Sí --> R3[Transacción: reanudar run y cerrar pausa] --> U2[Actualizar step a IN_PROGRESS] --> RET

    N6 -- finish --> F1{status en IN_PROGRESS o BLOCKED?}
    F1 -- No --> EF1([400 Estado inválido])
    F1 -- Sí --> F2[Cerrar pausa si estaba BLOCKED]
    F2 --> F3[Sumar traslapes de pausas y calcular actualDurationMin]
    F3 --> U3[Actualizar step a DONE] --> RET
```

Con base en la ecuación $V(G) = P + 1$ y $P = 46$, la complejidad ciclomática del método es **47** (equivalente en su grafo completo de control a $E - N + 2(1) = 47$). Un valor superior a 20 indica riesgo alto para pruebas y mantenimiento porque cualquier cambio en una transición puede afectar el resto del flujo.

## 4. Análisis del método 2: `POST` en `process-runs/[id]/finish/route.ts`

Se encarga de cerrar una corrida de producción, calcular el rendimiento neto (`goodOutputQty`, `scrapQty`), acreditar el producto terminado en `InventoryItem` e `InventoryLot`, registrar movimientos y liberar reservas pendientes.

- Nodos predicado ($P$): 34
- Complejidad ciclomática: $V(G) = 34 + 1 = 35$
- LOC: 172

Las principales bifurcaciones vienen de la validación del ID, verificación de que no todos los pasos estén bloqueados o pendientes, creación o búsqueda del `InventoryItem` de producto terminado, conversión entre unidades y manejo opcional de notas o empaque.

## 5. Análisis del método 3: `PUT` en `orders/[id]/status/route.ts`

Gestiona los cambios de estado de un pedido (`SCHEDULED`, `DELIVERED`, `CANCELLED`), realizando el descuento FIFO de inventario al entregar o la devolución/ajuste correspondiente cuando cambia de estado.

- Nodos predicado ($P$): 32
- Complejidad ciclomática: $V(G) = 32 + 1 = 33$
- LOC: 183

Su complejidad se concentra en la validación de transiciones válidas, la transacción interna que itera sobre `orderItems` y los cálculos de unidades y lotes.

## 6. Caminos independientes básicos para `step-executions`

Para cubrir la estructura principal de decisiones del controlador `POST` se derivaron los caminos base principales (priorizados en la suite unitaria):

1. `stepId` no numérico $\to$ `400`.
2. `action` fuera de `["start", "pause", "resume", "finish"]` $\to$ `400`.
3. `stepExecution` no encontrado $\to$ `404`.
4. `start` cuando el paso no está en `PENDING` $\to$ `400`.
5. `start` válido $\to$ inicia corrida/paso y retorna `200`.
6. `start` con `InsufficientStockError` $\to$ `409`.
7. `pause` cuando el paso no está en `IN_PROGRESS` $\to$ `400`.
8. `pause` con body inválido según `processPauseSchema` $\to$ `400`.
9. `pause` válido $\to$ registra `ProcessPause`, pasa a `BLOCKED` y retorna `200`.
10. `resume` cuando el paso no está en `BLOCKED` o la corrida no está `PAUSED` $\to$ `400`.
11. `resume` válido $\to$ cierra pausa y vuelve a `IN_PROGRESS`, retorna `200`.
12. `finish` cuando el paso no está en `IN_PROGRESS` ni `BLOCKED` $\to$ `400`.
13. `finish` válido $\to$ calcula `actualDurationMin` descontando pausas, pasa a `DONE` y retorna `200`.
