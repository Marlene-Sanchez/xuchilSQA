import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/step-executions/[stepId]/[action]/route";
import prisma from "@/lib/db";
import { StepStatus, ProcessStatus } from "@prisma/client";
import * as sessionModule from "@/lib/session";

vi.mock("@/lib/db", () => {
  return {
    default: {
      stepExecution: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      processRun: {
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    },
  };
});

describe("POST /api/step-executions/[stepId]/[action]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(sessionModule, "verifySession").mockResolvedValue({
      authUserId: 1,
      workerId: 10,
      isAdmin: true,
    });
  });

  it("retorna 400 cuando stepId no es numérico", async () => {
    const req = new Request("http://localhost:3000/api/step-executions/abc/start", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "abc", action: "start" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/inválido|invalid/i);
  });

  it("retorna 400 cuando action no es válida", async () => {
    const req = new Request("http://localhost:3000/api/step-executions/1/invalid_action", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "1", action: "invalid_action" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid action");
  });

  it("retorna 404 cuando el paso no existe", async () => {
    vi.mocked(prisma.stepExecution.findUnique).mockResolvedValue(null);

    const req = new Request("http://localhost:3000/api/step-executions/999/start", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "999", action: "start" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(404);
  });

  it("retorna 400 al intentar start sobre un paso que no está en PENDING", async () => {
    vi.mocked(prisma.stepExecution.findUnique).mockResolvedValue({
      status: StepStatus.DONE, // Ya completado
      startedAt: new Date(),
      processRunId: 1,
      templateStepId: 1,
      workerId: 1,
      processRun: { status: ProcessStatus.IN_PROGRESS, createdByWorkerId: 1 },
    } as any);

    const req = new Request("http://localhost:3000/api/step-executions/1/start", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "1", action: "start" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Step must be PENDING to start");
  });

  it("retorna 400 al intentar pause sobre un paso que no está en IN_PROGRESS", async () => {
    vi.mocked(prisma.stepExecution.findUnique).mockResolvedValue({
      status: StepStatus.PENDING,
      startedAt: null,
      processRunId: 1,
      templateStepId: 1,
      workerId: 1,
      processRun: { status: ProcessStatus.PLANNED, createdByWorkerId: 1 },
    } as any);

    const req = new Request("http://localhost:3000/api/step-executions/1/pause", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "1", action: "pause" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Step must be IN_PROGRESS to pause");
  });

  it("retorna 400 al intentar resume sobre un paso que no está en BLOCKED", async () => {
    vi.mocked(prisma.stepExecution.findUnique).mockResolvedValue({
      status: StepStatus.DONE,
      startedAt: new Date(),
      processRunId: 1,
      templateStepId: 1,
      workerId: 1,
      processRun: { status: ProcessStatus.PAUSED, createdByWorkerId: 1 },
    } as any);

    const req = new Request("http://localhost:3000/api/step-executions/1/resume", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "1", action: "resume" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Step must be BLOCKED (paused) to resume");
  });

  it("retorna 400 al intentar finish sobre un paso que no está en IN_PROGRESS ni BLOCKED", async () => {
    vi.mocked(prisma.stepExecution.findUnique).mockResolvedValue({
      status: StepStatus.PENDING,
      startedAt: null,
      processRunId: 1,
      templateStepId: 1,
      workerId: 1,
      processRun: { status: ProcessStatus.IN_PROGRESS, createdByWorkerId: 1 },
    } as any);

    const req = new Request("http://localhost:3000/api/step-executions/1/finish", { method: "POST" });
    const context = { params: Promise.resolve({ stepId: "1", action: "finish" }) };

    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Step must be IN_PROGRESS or BLOCKED to finish");
  });
});
