# Reporte de Deuda Técnica (ESLint)

## 1. Resultado de ejecución

Se ejecutó `pnpm run lint` (`eslint .` con ESLint 9 y `eslint-config-next` 16.4.5). La herramienta reportó **43 problemas** en total:
- **22 errores**
- **21 advertencias (warnings)**

## 2. Detalle por tipo de hallazgo

### 2.1 Uso de `any` explícito (`@typescript-eslint/no-explicit-any`) — 8 errores
Anula la verificación de tipos en consultas y filtros dinámicos de Prisma:
- `src/app/api/inventory/summary/route.ts` (línea 7)
- `src/app/api/logbook/my-tasks/route.ts` (línea 17)
- `src/app/api/logbook/process-runs/route.ts` (línea 19)
- `src/app/api/process-templates/route.ts` (líneas 15, 71)
- `src/app/api/products/route.ts` (línea 36)
- `scripts/edit-user.ts` (líneas 125, 137)

### 2.2 Hooks de React y renders en cascada (`react-hooks/set-state-in-effect`, `react-hooks/refs`) — errores en frontend
Llamar `setState` de forma síncrona dentro de `useEffect` o asignar `.current` de un `useRef` durante el render puede provocar re-renderizados innecesarios:
- `src/app/orders/deliveries/page.tsx` (línea 55)
- `src/components/OrderedProducts.tsx` (líneas 40, 46)

### 2.3 Variables no reasignadas (`prefer-const`) — 2 errores
Dentro del controlador más complejo (`src/app/api/step-executions/[stepId]/[action]/route.ts`, líneas 47 y 48), `processRunId` y `runStatus` se declaran con `let` aunque nunca se reasignan.

### 2.4 Etiquetas `<img>` sin `next/image` (`@next/next/no-img-element`) — 7 warnings
En lugar de usar `<Image />` para optimización automática:
- `src/app/edit_user/page.tsx` (línea 200)
- `src/app/inventory/new-base-product/page.tsx` (línea 322)
- `src/app/inventory/new-product/page.tsx` (línea 256)
- `src/app/inventory/new-raw-material/page.tsx` (línea 290)
- `src/components/ProductCard.tsx` (línea 24)
- `src/components/ProductPicker.tsx` (líneas 43, 71)

### 2.5 Código sin usar y configuración legacy (`@typescript-eslint/no-unused-vars`, `no-require-imports`)
- `.mocharc.js` (línea 3): uso de `require()` en lugar de sintaxis ESM.
- `prisma/seeds/demo/seed.processes.ts` (línea 11): variable `templates` sin usar.
- `tests/helpers/session.ts`, `tests/helpers/test-utils.ts`, `tests/run-tests.ts`, `tests/runner.ts`, `tests/specs/users.test.ts`: imports y variables de error (`e`, `error`) sin utilizar.

## 3. Priorización

| Hallazgo | Ocurrencias | Prioridad | Razón |
|---|---|---|---|
| `no-explicit-any` en rutas API | 8 | Alta | Pueden ocultarse errores de tipos en filtros y payloads de BD. |
| `set-state-in-effect` y acceso a `ref` en render | 3 | Alta | Afecta estabilidad y rendimiento de componentes de órdenes. |
| `prefer-const` | 2 | Media | Fácil de corregir (`eslint --fix`), mejora legibilidad. |
| `no-img-element` | 7 | Baja | Impacta LCP pero no compromete funcionalidad. |
| Variables sin usar en scripts/tests | 10+ | Baja | Limpieza general de código muerto. |
