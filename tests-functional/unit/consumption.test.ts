import { describe, it, expect, vi, beforeEach } from "vitest";
import { consumeForStep, InsufficientStockError } from "@/lib/consumption";
import { ReservationStatus } from "@prisma/client";

describe("consumeForStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna sin modificar inventario cuando no hay reservaciones pendientes", async () => {
    const mockTx: any = {
      materialReservation: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    await consumeForStep(mockTx, {
      stepExecutionId: 1,
      processRunId: 10,
      templateStepId: 100,
      now: new Date(),
    });

    expect(mockTx.materialReservation.findMany).toHaveBeenCalledTimes(1);
    expect(mockTx.materialReservation.update).toBeUndefined();
  });

  it("consume la cantidad reservada en orden FIFO y marca la reserva como CONSUMED", async () => {
    const mockReservations = [
      {
        id: 501,
        rawMaterialId: 10,
        qty: 2,
        unitId: 1,
        unit: { factorToBase: 1 },
      },
    ];

    const mockUnits = [{ id: 1, factorToBase: 1 }];

    const mockLots = [
      {
        id: 901,
        qtyOnHand: 5,
        unitId: 1,
        unit: { factorToBase: 1 },
        inventoryItem: { rawMaterial: { defaultUnitId: 1 } },
      },
    ];

    const mockTx: any = {
      materialReservation: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce(mockReservations) // initial reservations
          .mockResolvedValueOnce([]), // other reservations
        update: vi.fn().mockResolvedValue({}),
      },
      unit: {
        findMany: vi.fn().mockResolvedValue(mockUnits),
      },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([{ id: 1 }]),
      },
      inventoryLot: {
        findMany: vi.fn().mockResolvedValue(mockLots),
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryMovement: {
        create: vi.fn().mockResolvedValue({}),
      },
      stepMaterialUsage: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    await consumeForStep(mockTx, {
      stepExecutionId: 1,
      processRunId: 10,
      templateStepId: 100,
      now: new Date("2026-11-18T12:00:00Z"),
    });

    // Validar deducción de lote (5 - 2 = 3)
    expect(mockTx.inventoryLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 901 },
        data: { qtyOnHand: 3 },
      })
    );

    // Validar actualización de estado a CONSUMED
    expect(mockTx.materialReservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 501 },
        data: expect.objectContaining({
          status: ReservationStatus.CONSUMED,
        }),
      })
    );
  });

  it("lanza InsufficientStockError si el consumo real supera el stock disponible", async () => {
    const mockReservations = [
      {
        id: 502,
        rawMaterialId: 20,
        qty: 1,
        unitId: 1,
        unit: { factorToBase: 1 },
      },
    ];

    const mockUnits = [{ id: 1, factorToBase: 1 }];

    // Simular que el lote solo tiene 2 unidades en mano
    const mockLots = [
      {
        id: 902,
        qtyOnHand: 2,
        unitId: 1,
        unit: { factorToBase: 1 },
      },
    ];

    // Simular que el operario pide 10 unidades reales (delta = 9 unidades adicionales)
    const actualByMaterial = new Map<number, { qty: number; unitId: number }>([
      [20, { qty: 10, unitId: 1 }],
    ]);

    const mockTx: any = {
      materialReservation: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce(mockReservations)
          .mockResolvedValueOnce([]), // no other reservations
      },
      unit: {
        findMany: vi.fn().mockResolvedValue(mockUnits),
      },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([{ id: 20 }]),
      },
      inventoryLot: {
        findMany: vi.fn().mockResolvedValue(mockLots),
      },
    };

    await expect(
      consumeForStep(mockTx, {
        stepExecutionId: 2,
        processRunId: 11,
        templateStepId: 101,
        now: new Date(),
        actualByMaterial,
      })
    ).rejects.toThrow(InsufficientStockError);
  });

  it("descuenta en cascada FIFO a través de múltiples lotes", async () => {
    const mockReservations = [
      {
        id: 503,
        rawMaterialId: 30,
        qty: 8, // Se necesitan 8 unidades en total
        unitId: 1,
        unit: { factorToBase: 1 },
      },
    ];

    const mockUnits = [{ id: 1, factorToBase: 1 }];

    // Lote 1 tiene 5 unidades (se agotará a 0)
    // Lote 2 tiene 10 unidades (se consumirán 3, quedarán 7)
    const mockLots = [
      {
        id: 801,
        qtyOnHand: 5,
        unitId: 1,
        unit: { factorToBase: 1 },
      },
      {
        id: 802,
        qtyOnHand: 10,
        unitId: 1,
        unit: { factorToBase: 1 },
      },
    ];

    const mockTx: any = {
      materialReservation: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce(mockReservations)
          .mockResolvedValueOnce([]),
        update: vi.fn().mockResolvedValue({}),
      },
      unit: {
        findMany: vi.fn().mockResolvedValue(mockUnits),
      },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([{ id: 30 }]),
      },
      inventoryLot: {
        findMany: vi.fn().mockResolvedValue(mockLots),
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryMovement: {
        create: vi.fn().mockResolvedValue({}),
      },
      stepMaterialUsage: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    await consumeForStep(mockTx, {
      stepExecutionId: 3,
      processRunId: 12,
      templateStepId: 102,
      now: new Date(),
    });

    // Se actualizó lote 1 a 0
    expect(mockTx.inventoryLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 801 },
        data: { qtyOnHand: 0 },
      })
    );

    // Se actualizó lote 2 a 7 (10 - 3)
    expect(mockTx.inventoryLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 802 },
        data: { qtyOnHand: 7 },
      })
    );

    expect(mockTx.inventoryMovement.create).toHaveBeenCalledTimes(2);
  });
});
