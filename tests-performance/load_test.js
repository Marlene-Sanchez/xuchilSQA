import http from 'k6/http';
import { check, sleep, group } from 'k6';

// Prueba de carga nominal: 10 VUs, think time = 1s, P95 < 500ms, error rate < 1%.
export const options = {
  stages: [
    { duration: '15s', target: 10 },
    { duration: '30s', target: 10 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export function setup() {
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({
      email: __ENV.AUTH_EMAIL || 'admin@xuchil.com',
      password: __ENV.AUTH_PASSWORD || 'Admin123',
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  if (res.status !== 200) {
    throw new Error(`Login en setup() falló con status ${res.status}: ${res.body}`);
  }

  const sessionCookie = res.cookies.session?.[0]?.value;
  if (!sessionCookie) {
    throw new Error('No se recibió cookie de sesión en /api/auth/login');
  }

  return { sessionCookie };
}

export default function (data) {
  const headers = {
    'Content-Type': 'application/json',
    'Cookie': `session=${data.sessionCookie}`,
  };

  group('health', () => {
    const res = http.get(`${BASE_URL}/api/health`, { headers });
    check(res, {
      'health status 200': (r) => r.status === 200,
      'health DB ok': (r) => {
        try {
          return JSON.parse(r.body).database === 'ok';
        } catch {
          return false;
        }
      },
    });
  });

  group('inventory_summary', () => {
    const res = http.get(`${BASE_URL}/api/inventory/summary`, { headers });
    check(res, {
      'inventory status 200': (r) => r.status === 200,
      'inventory < 500ms': (r) => r.timings.duration < 500,
    });
  });

  group('orders_list', () => {
    const res = http.get(`${BASE_URL}/api/orders`, { headers });
    check(res, {
      'orders status 200': (r) => r.status === 200,
      'orders < 500ms': (r) => r.timings.duration < 500,
    });
  });

  group('orders_create', () => {
    const payload = JSON.stringify({
      clientName: `K6 VU-${__VU}-${Date.now()}`,
      addressText: 'Calle Prueba 456',
      deliveryDate: new Date(Date.now() + 86400000).toISOString(),
      deliveryVariant: 'MAIL',
      status: 'SCHEDULED',
      notes: 'Carga nominal k6',
      orderItems: [{ productVariantId: 1, quantity: 1, unitId: 5 }],
    });

    const res = http.post(`${BASE_URL}/api/orders`, payload, { headers });
    check(res, {
      'create order 201': (r) => r.status === 201,
      'create order < 500ms': (r) => r.timings.duration < 500,
    });
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    'tests-performance/captures/load_test_summary.json': JSON.stringify(data, null, 2),
    stdout: textSummary(data),
  };
}

function textSummary(data) {
  const p95 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(95)'] : 0;
  const errorRate = data.metrics.http_req_failed ? data.metrics.http_req_failed.values.rate * 100 : 0;
  const totalReqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0;
  const rateReqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.rate : 0;
  const status = p95 < 500 && errorRate < 1 ? 'PASS' : 'FAIL';

  return `
--- Resumen Load Test (k6) ---
Peticiones: ${totalReqs}
Throughput: ${rateReqs.toFixed(2)} req/s
P95: ${p95.toFixed(2)} ms (umbral < 500 ms)
Error rate: ${errorRate.toFixed(2)}% (umbral < 1.00%)
Thresholds: ${status}
`;
}
