# Auditoría de Calidad y Observabilidad de Software — Xuchil

Reporte técnico de Verificación y Validación (V&V) para el backend de **Xuchil** bajo el modelo **ISO/IEC 25010**.  
Para consultar el manual de instalación y ejecución original de la aplicación, revisar [README.app.md](./README.app.md).

## 1. Descripción del Sistema Bajo Prueba (SUT)

**Xuchil** es una aplicación web full-stack para control de inventario, órdenes de entrega y seguimiento de procesos de producción por etapas, desarrollada en materias previas.

- **Arquitectura**: Monolito en Next.js App Router, con rutas REST en `src/app/api/`, lógica de dominio en `src/lib/` y acceso a datos mediante Prisma.
- **Stack tecnológico**:
  - Lenguaje: TypeScript (`strict: true`).
  - Framework: Next.js 16.4.5 sobre Node.js 24.
  - ORM y base de datos: Prisma 6.19 con SQLite 3 (`dev.db`).
  - Autenticación y validación: `jose` (JWT HS256 en cookie `httpOnly`), `bcrypt` y `zod` v4.
- **Endpoints principales auditados**:
  - `GET /api/health`: verificación de runtime y consulta `SELECT 1` a la base de datos.
  - `POST /api/auth/login`: inicio de sesión y emisión de cookie.
  - `GET` y `POST /api/orders`: listado y creación de órdenes.
  - `GET /api/inventory/summary`: resumen de existencias y lotes.
  - `POST /api/step-executions/[stepId]/[action]`: transiciones `start`, `pause`, `resume` y `finish` de pasos de producción.

## 2. Modelado Matemático

Las métricas del reporte se calculan con las siguientes fórmulas:

1. **Throughput efectivo**:
   $$X = \frac{C}{T_{\text{total}}} \quad [\text{req/s}]$$
   donde $C$ es el total de peticiones completadas y $T_{\text{total}}$ la duración de la prueba en segundos.

2. **Carga teórica según perfil operativo (Pressman Cap. 20)**:
   $$L = \frac{N}{T} \quad [\text{req/s}]$$
   donde $N$ son los usuarios concurrentes (VUs) y $T$ el *think time* (`sleep`) en segundos.

3. **Percentil 95 de latencia ($P_{95}$)**:
   Valor $L_{95}$ tal que el 95% de las respuestas cumplen:
   $$\text{Tiempo de Respuesta} \le L_{95}$$

4. **Tasa de error HTTP**:
   $$\text{Error Rate (\%)} = \left( \frac{\text{Peticiones con estado } \ge 400}{\text{Total de peticiones}} \right) \times 100$$

5. **Porcentaje de mejora tras optimización**:
   $$\Delta(\%) = \left( \frac{M_{\text{before}} - M_{\text{after}}}{M_{\text{before}}} \right) \times 100$$

## 3. Inspección Estática y Métricas de Producto (Dimensión 1)

El análisis estático está documentado en [metrics-static/](./metrics-static/) y automatizado con [calculate_metrics.ts](./metrics-static/scripts/calculate_metrics.ts).

### Complejidad Ciclomática de McCabe ($V(G)$)

Se identificaron las 3 funciones con mayor complejidad en `src/app/api/` y `src/lib/`:

| Rango | Archivo | Función | Línea | Predicados ($P$) | $V(G) = P + 1$ | LOC |
|---|---|---|---|---|---|---|
| 1 | `src/app/api/step-executions/[stepId]/[action]/route.ts` | `POST` | 10 | 46 | **47** | 266 |
| 2 | `src/app/api/process-runs/[id]/finish/route.ts` | `POST` | 11 | 34 | **35** | 172 |
| 3 | `src/app/api/orders/[id]/status/route.ts` | `PUT` | 7 | 32 | **33** | 183 |

El desglose de nodos predicado y el grafo de flujo de control están en [mccabe_analysis.md](./metrics-static/mccabe_analysis.md).

### Acoplamiento (CBO) y Cohesión

El handler `POST` de `step-executions/[stepId]/[action]/route.ts` presenta `CBO = 8` (8 módulos importados directamente) y mezcla validación HTTP, sesión, reglas de transición, consumo de inventario y cálculo de pausas en una misma función. En contraste, los servicios `src/lib/consumption.ts` y `src/lib/availability.ts` tienen `CBO = 2` y una sola responsabilidad cada uno. El detalle completo está en [oo_metrics.md](./metrics-static/oo_metrics.md).

### Deuda técnica (ESLint)

Al correr `pnpm run lint` se encontraron **43 problemas** (22 errores y 21 warnings), principalmente por uso de `any` explícito en 8 puntos (`no-explicit-any`), llamadas a `setState` dentro de `useEffect` en componentes de órdenes y uso de `<img>` en lugar de `next/image`. El reporte completo está en [technical_debt_report.md](./metrics-static/technical_debt_report.md).

## 4. Arnés de Pruebas Funcionales (Dimensión 2)

Los artefactos funcionales se encuentran en [tests-functional/](./tests-functional/):

- **Pruebas unitarias de caja blanca (Vitest)**:
  Se implementaron 16 pruebas sobre [availability.test.ts](./tests-functional/unit/availability.test.ts), [consumption.test.ts](./tests-functional/unit/consumption.test.ts) y [step-executions.test.ts](./tests-functional/unit/step-executions.test.ts), cubriendo valores frontera (stock exacto, saldo negativo, `stepId` no numérico) y caminos independientes de transiciones y FIFO.
  - Resultado: **16/16 pruebas aprobadas (100%)**.
  - Cobertura de líneas (v8): `src/lib/availability.ts` **100%**, `src/lib/consumption.ts` **98.03%**, `src/app/api/step-executions/[stepId]/[action]/route.ts` **30.39%** (enfocado en validaciones y guardas de estado).
- **Pruebas de integración y contrato (Postman)**:
  Colección exportada en [xuchil_sqa.postman_collection.json](./tests-functional/xuchil_sqa.postman_collection.json) y script equivalente en [run_postman.mjs](./tests-functional/run_postman.mjs). Valida códigos `200`, `201`, `400`, `401` y `403`, esquemas JSON y encadenamiento de `createdOrderId` entre `POST /api/orders` y `GET /api/orders`.
- **Prueba de humo (Smoke Test)**:
  [smoke_test.ts](./tests-functional/smoke_test.ts) (`pnpm test:smoke`) comprueba que el servidor responda `200` en `/api/health` y que `database` sea `"ok"` antes de correr pruebas de carga.

## 5. Eficiencia de Desempeño y Observabilidad (Dimensión 3)

Los archivos de infraestructura y scripts están en [tests-performance/](./tests-performance/):

### Stack de observabilidad

[docker-compose.yml](./tests-performance/docker-compose.yml) levanta InfluxDB 1.8 (puerto `8086`) y Grafana (puerto `3001`) con el dashboard [k6-dashboard.json](./tests-performance/grafana/dashboards/k6-dashboard.json) preconfigurado. Los pasos para levantar el entorno y tomar capturas están en [grafana_observability_guide.md](./tests-performance/captures/grafana_observability_guide.md).

### Resultados de carga nominal vs. estrés

| Métrica | Carga Nominal ([load_test.js](./tests-performance/load_test.js)) | Estrés ([stress_test.js](./tests-performance/stress_test.js)) | Umbral |
|---|---|---|---|
| Usuarios virtuales (VUs) | 10 VUs | Escalonado hasta 150 VUs | Nominal: 10 VUs |
| Think Time ($T$) | 1.0 s | 0.2 s | - |
| Carga teórica ($L = N/T$) | 10 req/s | Hasta 750 req/s | - |
| Throughput efectivo ($X$) | 21.34 req/s (1,221 peticiones) | 32.34 req/s (2,968 peticiones; techo ~32–38 req/s) | - |
| Latencia promedio | 107.07 ms | 2,173.44 ms | - |
| Latencia P95 | **210.63 ms** | 4,053.01 ms (máx. 4,324.25 ms) | **< 500 ms (nominal)** |
| Tasa de error HTTP | **0.00 %** | 0.00 % | **< 1.00 % (nominal)** |
| Punto de saturación / degradación | - | SLA (`> 500 ms`) desde ~45–50 VUs; saturación `> 2,000 ms` desde ~90 VUs | - |

![Prueba de carga nominal en Grafana](./tests-performance/captures/grafana_load_test.png)

![Prueba de estrés en Grafana](./tests-performance/captures/grafana_stress_test.png)

### Diagnóstico de cuello de botella y optimización

En `GET /api/orders`, `OrderItem.orderId` no tenía índice en `prisma/schema.prisma`, lo que obligaba a escanear toda la tabla al hacer `include: { orderItems: ... }`, y no existía límite de filas en la respuesta. Se agregaron `@@index([orderId])`, `@@index([productVariantId])` en `OrderItem`, `@@index([status, deliveryDate])` en `Order` y un límite por defecto `take: 50` en [src/app/api/orders/route.ts](./src/app/api/orders/route.ts).

Comparativa documentada en [bottleneck_diagnosis.md](./tests-performance/optimization/bottleneck_diagnosis.md):
- Latencia P95 nominal: de `482.40 ms` a `210.63 ms` (**56.34% de reducción**).
- Latencia promedio nominal: de `215.10 ms` a `107.07 ms` (**50.22% de reducción**).
- Throughput efectivo: de `21.10 req/s` a `21.34 req/s` (**+1.14%**).

## 6. Matriz de Calidad del Producto (ISO/IEC 25010)

| Característica ISO 25010 | Evidencia / Métrica | Resultado Cuantitativo | Calificación (1 a 5) | Diagnóstico Técnico |
|---|---|---|---|---|
| **Adecuación Funcional** | Pruebas unitarias en Vitest y colección de contrato Postman | 16/16 unitarias aprobadas; validación de 8 escenarios HTTP (200/201/400/401/403) | 4.8 | La lógica de disponibilidad, consumo FIFO y contratos principales de órdenes y auth funciona según lo esperado. |
| **Eficiencia de Desempeño** | Latencia P95 y Throughput en `load_test.js` (10 VUs) | $P_{95} = 210.63\text{ ms}$; $X = 21.34\text{ req/s}$ | 4.4 | Responde por debajo del límite de 500 ms en perfil nominal tras indexar `OrderItem` y limitar el listado de órdenes. |
| **Fiabilidad** | Tasa de error en carga nominal y comportamiento bajo estrés | 0.00% errores en nominal y estrés (150 VUs); degradación de latencia hasta 4.05 s P95 al saturar | 3.8 | Estable sin caídas ni errores HTTP 5xx, pero bajo estrés encola peticiones y degrada latencia al saturarse SQLite y el hilo de Node.js. |
| **Mantenibilidad** | Complejidad de McCabe, CBO y reporte de ESLint | $V(G)_{\text{máx}} = 47$; $CBO = 8$; 43 problemas en ESLint | 3.2 | Los controladores `step-executions`, `process-runs/finish` y `orders/status` concentran demasiada lógica y requieren modularización. |
| **Seguridad** | Validación de sesiones, RBAC y validación de entrada | Rutas admin protegidas (401/403); JWT HS256 en cookie `httpOnly`; contraseñas con `bcrypt`; schemas `zod` | 4.6 | Buen manejo de autenticación y validación de entrada sin exponer detalles internos en errores 400/401. |

## 7. Dictamen y Conclusiones de SQA

### ¿El software está listo para producción o clasifica como "suficientemente bueno" (*good enough software*)?
Clasifica como **suficientemente bueno (*good enough software*)** para un entorno interno o de baja/media concurrencia, pero no está listo para producción de alto tráfico mientras siga usando SQLite. La parte funcional y de validación de entradas es consistente, pero bajo estrés con SQLite en modo desarrollo el throughput toca techo en ~32–38 req/s y el umbral de 500 ms se rompe a partir de ~45–50 VUs (alcanzando >4 s de latencia P95 en 150 VUs). Para producción real habría que desplegar en modo producción (`pnpm start`) y migrar `DATABASE_URL` a PostgreSQL (el proyecto ya incluye `scripts/set-db-provider.mjs` para facilitar el cambio).

### ¿Qué deuda técnica y vicios de desarrollo previos se descubrieron al auditar el sistema?
1. **Controladores muy densos**: `POST /api/step-executions/[stepId]/[action]` ($V(G) = 47$) y `POST /api/process-runs/[id]/finish` ($V(G) = 35$) mezclan validación HTTP, reglas de negocio y transacciones Prisma en un solo bloque.
2. **Tipado relajado**: 8 ocurrencias de `any` explícito en rutas API y scripts, además de algunos warnings y errores de React Hooks en vistas de órdenes.
3. **Índices faltantes en relaciones**: `OrderItem` no tenía índices en sus llaves foráneas, problema que pasó desapercibido con pocos datos de prueba pero impactó en cuanto creció la tabla bajo carga.

### ¿Qué aprendizaje de arquitectura y aseguramiento de calidad se obtuvo de la experiencia?
1. Separar la lógica de dominio en módulos puros (como `src/lib/consumption.ts` y `src/lib/availability.ts`) facilita mucho escribir pruebas unitarias con alta cobertura; en cambio, meter transacciones directas dentro de `route.ts` vuelve rígidas y difíciles de probar las rutas.
2. Las métricas estáticas por sí solas no detectan cuellos de botella de base de datos, y las pruebas funcionales de caja negra no revelan código espagueti interno: combinar ambas con pruebas de carga permite tener un diagnóstico completo antes de liberar.
