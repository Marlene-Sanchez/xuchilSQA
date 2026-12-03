// Smoke test básico contra /api/health antes de correr pruebas de integración o carga.

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

async function runSmokeTest() {
  console.log(`[smoke] Verificando ${BASE_URL}/api/health`);
  const startTime = Date.now();

  try {
    const response = await fetch(`${BASE_URL}/api/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    const elapsedMs = Date.now() - startTime;
    console.log(`[smoke] HTTP ${response.status} (${elapsedMs} ms)`);

    if (response.status !== 200) {
      console.error(`[smoke] FAIL: se esperaba 200 y respondió ${response.status}`);
      process.exit(1);
    }

    const data = await response.json();

    if (data.database !== "ok") {
      console.error(`[smoke] FAIL: base de datos con estado "${data.database}"`);
      process.exit(1);
    }

    if (!data.sessionSecretConfigured) {
      console.warn("[smoke] WARN: SESSION_SECRET no está definido en el entorno");
    }

    console.log("[smoke] PASS: servidor y base de datos listos");
    process.exit(0);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[smoke] FAIL: no se pudo conectar a ${BASE_URL} (${message})`);
    process.exit(1);
  }
}

runSmokeTest();
