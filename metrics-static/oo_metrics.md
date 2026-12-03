# Métricas de Acoplamiento (CBO) y Cohesión (LCOM)

## 1. Criterio de medición en Next.js App Router

Las métricas de Chidamber y Kemerer están pensadas originalmente para clases en programación orientada a objetos. Como el backend de Xuchil está construido con módulos de TypeScript y handlers de ruta en Next.js (`GET`, `POST`, `PUT`), se adaptó el análisis de la siguiente manera:

- **CBO (Coupling Between Objects / Módulos)**: número de módulos externos de los que depende directamente cada archivo (`import`), junto con los modelos de Prisma que consulta o modifica.
- **LCOM (Falta de Cohesión)**: evaluación cualitativa sobre cuántas responsabilidades distintas (validación HTTP, autenticación, reglas de negocio y consultas transaccionales) se mezclan en un mismo módulo.

## 2. Resultados por módulo evaluado

| Módulo | Rol | Módulos importados (CBO) | Modelos Prisma tocados directamente | Cohesión (Evaluación) | Observación |
|---|---|---|---|---|---|
| `src/app/api/step-executions/[stepId]/[action]/route.ts` | Controlador API | **8** | 3 (`StepExecution`, `ProcessRun`, `ProcessPause`) + 6 vía `consumeForStep` | **Baja** | Concentra validación HTTP, sesión, 4 acciones de estado, consumo de stock y cálculo de pausas en una sola función `POST`. |
| `src/app/api/orders/[id]/status/route.ts` | Controlador API | **5** | 5 (`Order`, `InventoryItem`, `InventoryLot`, `InventoryMovement`, `Unit`) | **Baja** | Maneja validación de entrada y lógica de descuento/restitución de inventario directamente en el handler `PUT`. |
| `src/app/api/process-runs/[id]/finish/route.ts` | Controlador API | **4** | 6 (`ProcessRun`, `StepExecution`, `InventoryItem`, `InventoryLot`, `InventoryMovement`, `MaterialReservation`) | **Baja** | Mezcla cierre de producción, cálculo de merma y alta de inventario en una sola transacción dentro de `route.ts`. |
| `src/app/api/orders/route.ts` | Controlador CRUD | **4** | 1 (`Order` con relación `OrderItem`) | **Media-Alta** | Delega validación en `orderSchema` (`@/lib/schemas`) y respuestas en `@/utils/responses`. |
| `src/lib/consumption.ts` | Servicio de dominio | **2** | 6 (`MaterialReservation`, `Unit`, `InventoryItem`, `InventoryLot`, `InventoryMovement`, `StepMaterialUsage`) | **Alta** | Enfocado únicamente en el algoritmo de consumo FIFO por paso. |
| `src/lib/availability.ts` | Servicio de consulta | **2** | 1 (`RawMaterial` con sus relaciones) | **Alta** | Responsabilidad única: calcular disponibilidad neta en unidades base. |

## 3. Problemas de diseño identificados

### 3.1 Controlador sobrecargado en `step-executions/[stepId]/[action]/route.ts`
Con un `CBO = 8` (`next/server`, `@/lib/db`, `@prisma/client`, `@/utils/responses`, `@/lib/schemas`, `@/lib/consumption`, `zod`, `@/lib/session`) y 266 líneas en un único `POST`, este archivo actúa como un *God Controller*. Cualquier ajuste en la lógica de pausas, en la sesión o en el consumo de materiales obliga a tocar este mismo archivo.

Como mejora futura, conviene separar cada acción (`start`, `pause`, `resume`, `finish`) en funciones o comandos independientes dentro de `src/lib/` y dejar el `route.ts` solo para parsear parámetros HTTP y devolver respuestas.

### 3.2 Lógica de negocio y transacciones dentro de `route.ts`
En rutas como `process-runs/[id]/finish` y `orders/[id]/status`, las transacciones de Prisma (`prisma.$transaction`) viven directamente dentro del controlador HTTP en lugar de estar encapsuladas en servicios bajo `src/lib/`. En contraste, `consumption.ts` y `availability.ts` sí siguen una separación limpia y por eso fueron mucho más sencillos de probar de forma unitaria.
