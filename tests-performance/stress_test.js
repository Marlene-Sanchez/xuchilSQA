import http from 'k6/http';
import { check, sleep, group } from 'k6';

// Prueba de estrés escalonada (20 -> 50 -> 100 -> 150 VUs) para localizar el punto de quiebre.
export const options = {
  stages: [
    { duration: '15s', target: 20 },
    { duration: '20s', target: 50 },
    { duration: '20s', target: 100 },
    { duration: '20s', target: 150 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'],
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

  group('stress_mix', () => {
    const resSummary = http.get(`${BASE_URL}/api/inventory/summary`, { headers });
    check(resSummary, {
      'stress inventory 200': (r) => r.status === 200,
    });

    const resOrders = http.get(`${BASE_URL}/api/orders`, { headers });
    check(resOrders, {
      'stress orders 200': (r) => r.status === 200,
    });

    const payload = JSON.stringify({
      clientName: `Stress VU-${__VU}-${Date.now()}`,
      addressText: 'Calle Estrés 789',
      deliveryDate: new Date(Date.now() + 86400000).toISOString(),
      deliveryVariant: 'MAIL',
      status: 'SCHEDULED',
      notes: 'Prueba de estrés k6',
      orderItems: [{ productVariantId: 1, quantity: 1, unitId: 5 }],
    });

    const resPost = http.post(`${BASE_URL}/api/orders`, payload, { headers });
    check(resPost, {
      'stress create order 201': (r) => r.status === 201,
    });
  });

  sleep(0.2);
}

export function handleSummary(data) {
  return {
    'tests-performance/captures/stress_test_summary.json': JSON.stringify(data, null, 2),
    stdout: textSummary(data),
  };
}

function textSummary(data) {
  const p95 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(95)'] : 0;
  const p90 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(90)'] : 0;
  const max = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['max'] : 0;
  const errorRate = data.metrics.http_req_failed ? data.metrics.http_req_failed.values.rate * 100 : 0;
  const totalReqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0;
  const rateReqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.rate : 0;

  return `
--- Resumen Stress Test (k6) ---
Peticiones: ${totalReqs}
Throughput: ${rateReqs.toFixed(2)} req/s
P90: ${p90.toFixed(2)} ms
P95: ${p95.toFixed(2)} ms
Max: ${max.toFixed(2)} ms
Error rate: ${errorRate.toFixed(2)}%
`;
}
