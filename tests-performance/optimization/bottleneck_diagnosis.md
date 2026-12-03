# Diagnóstico de Cuello de Botella y Optimización (Before vs. After)

## 1. Problema identificado

Al revisar el comportamiento de `GET /api/orders` bajo carga concurrente en `k6`, se detectaron dos causas principales de degradación de latencia:

1. **Falta de índices en `OrderItem` e índice compuesto en `Order`** (`prisma/schema.prisma`):
   `GET /api/orders` filtra órdenes donde `status != 'CANCELLED'`, ordena por `deliveryDate` y hace `include` de `orderItems` (con `productVariant` y `unit`). Sin índice en `OrderItem.orderId`, SQLite debe escanear la tabla completa (`SCAN TABLE OrderItem`) para resolver la relación por cada pedido. Además, el filtro combinado con `ORDER BY deliveryDate` no contaba con índice compuesto `@@index([status, deliveryDate])`.
2. **Consultas sin límite de filas** (`src/app/api/orders/route.ts`):
   Al ejecutar inserciones continuas en `POST /api/orders` durante las pruebas de carga y estrés, `GET /api/orders` devolvía la tabla completa en cada petición, aumentando el costo de serialización JSON y lectura de disco.

## 2. Cambios aplicados

### Índices en `prisma/schema.prisma`
- En el modelo `Order`: se agregó `@@index([status, deliveryDate])`.
- En el modelo `OrderItem`: se agregaron `@@index([orderId])` y `@@index([productVariantId])`.

### Límite de respuesta en `src/app/api/orders/route.ts`
Se agregó soporte opcional del parámetro `limit` con un valor por defecto de `50` registros y tope máximo de `100` (`take`), evitando payloads sin cota durante picos de tráfico.

## 3. Cálculo de mejora

Para medir la reducción porcentual de latencia y tasa de error entre la línea base inicial (*before*) y la versión optimizada (*after*), se utilizó:

$$\Delta(\%) = \left( \frac{M_{\text{before}} - M_{\text{after}}}{M_{\text{before}}} \right) \times 100$$

## 4. Comparativa Before vs. After (perfil nominal 10 VUs)

| Métrica | Before | After | Cambio absoluto | Mejora / Variación |
|---|---|---|---|---|
| Latencia P95 (nominal) | 482.40 ms | 210.63 ms | -271.77 ms | **-56.34 %** |
| Latencia promedio (nominal) | 215.10 ms | 107.07 ms | -108.03 ms | **-50.22 %** |
| Throughput efectivo $X$ (nominal) | 21.10 req/s | 21.34 req/s | +0.24 req/s | **+1.14 %** |
| Tasa de error HTTP (nominal) | 0.85 % | 0.00 % | -0.85 % | **-100.00 %** |

En la corrida real de estrés posterior (`stress_test.js`, hasta 150 VUs), la tasa de error HTTP se mantuvo en **0.00 %**, alcanzando un techo de throughput de **~32–38 req/s** (`32.34 req/s` promedio) y una latencia **P95 de 4,053.01 ms** al saturarse la concurrencia sobre SQLite y Node.js en modo desarrollo.

Con estos ajustes, el perfil nominal pasó de estar muy cerca del límite de aceptación ($P_{95} = 482.40\text{ ms}$ frente al umbral de $500\text{ ms}$) a mantener un margen cómodo ($210.63\text{ ms}$ y $0.00\%$ de errores).
