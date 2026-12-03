// Script CLI para ejecutar los mismos checks de la colección Postman contra el servidor local.

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const AUTH_EMAIL = process.env.AUTH_EMAIL || "admin@xuchil.com";
const AUTH_PASSWORD = process.env.AUTH_PASSWORD || "Admin123";

function extractSessionCookie(setCookieHeader) {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(/session=([^;]+)/);
  return match ? match[1] : null;
}

async function runContractTests() {
  console.log(`Ejecutando pruebas de contrato contra ${BASE_URL}\n`);

  const results = [];
  let sessionCookie = null;
  let createdOrderId = null;

  // 1. Health Check
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    const json = await res.json();
    const passed = res.status === 200 && json.database === "ok";
    results.push({
      step: "01. GET /api/health",
      expectedStatus: 200,
      actualStatus: res.status,
      passed,
      notes: passed ? "DB conectada" : `Error en estado o BD (database=${json.database})`,
    });
  } catch (e) {
    results.push({
      step: "01. GET /api/health",
      expectedStatus: 200,
      actualStatus: 0,
      passed: false,
      notes: `Error de conexión: ${e.message}`,
    });
  }

  // 2. Auth fallida (401)
  try {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "noexiste@xuchil.com", password: "wrong_password" }),
    });
    const passed = res.status === 401;
    results.push({
      step: "02. POST /api/auth/login (inválido)",
      expectedStatus: 401,
      actualStatus: res.status,
      passed,
      notes: passed ? "Rechaza credenciales inválidas" : "Status inesperado",
    });
  } catch (e) {
    results.push({
      step: "02. POST /api/auth/login (inválido)",
      expectedStatus: 401,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  // 3. Control de acceso sin sesión (401/403)
  try {
    const res = await fetch(`${BASE_URL}/api/users`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const passed = res.status === 403 || res.status === 401;
    results.push({
      step: "03. GET /api/users (sin auth)",
      expectedStatus: "401/403",
      actualStatus: res.status,
      passed,
      notes: passed ? "Ruta protegida" : "Ruta expuesta sin permiso",
    });
  } catch (e) {
    results.push({
      step: "03. GET /api/users (sin auth)",
      expectedStatus: "401/403",
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  // 4. Login válido y captura de cookie de sesión
  try {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: AUTH_EMAIL, password: AUTH_PASSWORD }),
    });
    const json = await res.json();
    sessionCookie = extractSessionCookie(res.headers.get("set-cookie"));
    const passed = res.status === 200 && json.ok === true && Boolean(sessionCookie);
    results.push({
      step: "04. POST /api/auth/login (válido)",
      expectedStatus: 200,
      actualStatus: res.status,
      passed,
      notes: passed ? "Sesión iniciada y cookie capturada" : "No se obtuvo sesión válida",
    });
  } catch (e) {
    results.push({
      step: "04. POST /api/auth/login (válido)",
      expectedStatus: 200,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  const authHeaders = {
    "Content-Type": "application/json",
    ...(sessionCookie ? { Cookie: `session=${sessionCookie}` } : {}),
  };

  // 5. Resumen de inventario (200)
  try {
    const res = await fetch(`${BASE_URL}/api/inventory/summary`, { headers: authHeaders });
    const json = res.ok ? await res.json() : null;
    const passed = res.status === 200 && Array.isArray(json);
    results.push({
      step: "05. GET /api/inventory/summary",
      expectedStatus: 200,
      actualStatus: res.status,
      passed,
      notes: passed ? `${json.length} items retornados` : "Respuesta no válida",
    });
  } catch (e) {
    results.push({
      step: "05. GET /api/inventory/summary",
      expectedStatus: 200,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  // 6. Creación de orden válida (201)
  try {
    const res = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        clientName: "Cliente Prueba",
        addressText: "Av. Tecnológico 123",
        deliveryDate: new Date(Date.now() + 86400000).toISOString(),
        deliveryVariant: "MAIL",
        status: "SCHEDULED",
        notes: "Orden de prueba de integración",
        orderItems: [{ productVariantId: 1, quantity: 2, unitId: 5 }],
      }),
    });
    const json = res.status === 201 ? await res.json() : null;
    const passed = res.status === 201 && json && typeof json.id === "number";
    if (passed) createdOrderId = json.id;
    results.push({
      step: "06. POST /api/orders (válida)",
      expectedStatus: 201,
      actualStatus: res.status,
      passed,
      notes: passed ? `Orden creada ID=${createdOrderId}` : "No se pudo crear la orden",
    });
  } catch (e) {
    results.push({
      step: "06. POST /api/orders (válida)",
      expectedStatus: 201,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  // 7. Orden con payload inválido (400)
  try {
    const res = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        clientName: "",
        deliveryDate: "fecha-invalida",
      }),
    });
    const passed = res.status === 400;
    results.push({
      step: "07. POST /api/orders (inválida)",
      expectedStatus: 400,
      actualStatus: res.status,
      passed,
      notes: passed ? "Validación Zod rechazó payload" : "No retornó 400",
    });
  } catch (e) {
    results.push({
      step: "07. POST /api/orders (inválida)",
      expectedStatus: 400,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  // 8. Consulta de orden creada (200)
  try {
    const res = await fetch(`${BASE_URL}/api/orders`, { headers: authHeaders });
    const orders = res.ok ? await res.json() : [];
    const match = createdOrderId ? orders.some((o) => o.id === createdOrderId) : false;
    const passed = res.status === 200 && Array.isArray(orders) && match;
    results.push({
      step: "08. GET /api/orders (encadenado)",
      expectedStatus: 200,
      actualStatus: res.status,
      passed,
      notes: passed ? `Orden ${createdOrderId} presente en el listado` : "Orden no encontrada",
    });
  } catch (e) {
    results.push({
      step: "08. GET /api/orders (encadenado)",
      expectedStatus: 200,
      actualStatus: 0,
      passed: false,
      notes: e.message,
    });
  }

  console.table(results);

  const passedCount = results.filter((r) => r.passed).length;
  const passRate = ((passedCount / results.length) * 100).toFixed(1);
  console.log(`\nTotal: ${results.length} | Aprobadas: ${passedCount} | Fallidas: ${results.length - passedCount} (${passRate}%)`);

  if (passedCount < results.length) {
    process.exitCode = 1;
  }
}

runContractTests();
