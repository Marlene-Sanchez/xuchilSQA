# Observabilidad con InfluxDB y Grafana

## 1. Levantar el stack

Desde la raíz del proyecto:

```bash
docker compose -f tests-performance/docker-compose.yml up -d
docker ps
```

Servicios configurados:
- **InfluxDB 1.8**: `http://localhost:8086` (base de datos `k6` sin autenticación para pruebas locales).
- **Grafana**: `http://localhost:3001` (mapeado al 3001 para no chocar con Next.js en el 3000; acceso anónimo habilitado).

El dashboard se aprovisiona automáticamente desde `tests-performance/grafana/dashboards/k6-dashboard.json` bajo el UID `xuchil-sqa-k6` y muestra cuatro paneles:
1. Usuarios virtuales activos (`vus`).
2. Throughput efectivo en `req/s` (`http_reqs`).
3. Tasa de error HTTP en porcentaje (`http_req_failed`).
4. Latencia `P95`, `P90` y promedio (`http_req_duration`).

## 2. Ejecutar las pruebas de k6 enviando métricas

Con la aplicación corriendo en `http://localhost:3000`:

```bash
# Prueba de carga nominal
k6 run --out influxdb=http://localhost:8086/k6 tests-performance/load_test.js

# Prueba de estrés
k6 run --out influxdb=http://localhost:8086/k6 tests-performance/stress_test.js
```

Al terminar cada corrida, k6 guarda además los archivos resumen en:
- `tests-performance/captures/load_test_summary.json`
- `tests-performance/captures/stress_test_summary.json`

## 3. Capturas de Grafana

Abrir `http://localhost:3001/d/xuchil-sqa-k6/xuchil-sqa-observabilidad-y-rendimiento`, ajustar el rango de tiempo (por ejemplo `Last 15 minutes`) y guardar las capturas de pantalla de la prueba nominal y de estrés en esta misma carpeta (`tests-performance/captures/`).
