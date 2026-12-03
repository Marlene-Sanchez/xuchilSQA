import { describe, it, expect, vi, beforeEach } from "vitest";
import { getRawMaterialAvailability, EPS } from "@/lib/availability";
import prisma from "@/lib/db";
import { ReservationStatus } from "@prisma/client";

vi.mock("@/lib/db", () => {
  return {
    default: {
      rawMaterial: {
        findMany: vi.fn(),
      },
    },
  };
});

describe("getRawMaterialAvailability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna un mapa vacío cuando no existen materias primas activas", async () => {
    vi.mocked(prisma.rawMaterial.findMany).mockResolvedValue([]);

    const result = await getRawMaterialAvailability();
    expect(result).toBeInstanceOf(Map);
    expect(result.size).toBe(0);
  });

  it("calcula stock base y disponible cuando no hay reservas activas", async () => {
    const mockMaterials = [
      {
        id: 1,
        name: "Cera de Soya",
        defaultUnitId: 10,
        defaultUnit: { id: 10, factorToBase: 1000 }, // 1 kg = 1000 g
        inventoryItems: [
          {
            inventoryLots: [
              { unitId: 10, qtyOnHand: 5, unit: { factorToBase: 1000 } }, // 5000 g
              { unitId: 10, qtyOnHand: 2.5, unit: { factorToBase: 1000 } }, // 2500 g
            ],
          },
        ],
        materialReservations: [],
      },
    ];

    vi.mocked(prisma.rawMaterial.findMany).mockResolvedValue(mockMaterials as any);

    const result = await getRawMaterialAvailability();
    expect(result.has(1)).toBe(true);
    const data = result.get(1)!;
    expect(data.totalOnHandBase).toBe(7500);
    expect(data.reservedBase).toBe(0);
    expect(data.availableBase).toBe(7500);
    expect(data.availableInDefaultUnit).toBe(7.5);
  });

  it("descuenta reservas activas y retorna 0 cuando la reserva iguala el stock", async () => {
    const mockMaterials = [
      {
        id: 2,
        name: "Aceite Esencial Lavanda",
        defaultUnitId: 20,
        defaultUnit: { id: 20, factorToBase: 1 }, // Base = 1 ml
        inventoryItems: [
          {
            inventoryLots: [
              { unitId: 20, qtyOnHand: 100, unit: { factorToBase: 1 } },
            ],
          },
        ],
        materialReservations: [
          {
            unitId: 20,
            qty: 100, // Reserva exactamente igual al stock en mano (Valor Frontera)
            status: ReservationStatus.RESERVED,
            unit: { factorToBase: 1 },
          },
        ],
      },
    ];

    vi.mocked(prisma.rawMaterial.findMany).mockResolvedValue(mockMaterials as any);

    const result = await getRawMaterialAvailability([2]);
    const data = result.get(2)!;
    expect(data.totalOnHandBase).toBe(100);
    expect(data.reservedBase).toBe(100);
    expect(data.availableBase).toBe(0);
    expect(data.availableInDefaultUnit).toBe(0);
  });

  it("calcula saldo negativo cuando las reservas superan el stock en mano", async () => {
    // Si la reserva excede el stock (inconsistencia temporal en BD), availableBase no debe ser negativo o debe absorber EPS
    const mockMaterials = [
      {
        id: 3,
        name: "Colorante Natural",
        defaultUnitId: 30,
        defaultUnit: { id: 30, factorToBase: 1 },
        inventoryItems: [
          {
            inventoryLots: [
              { unitId: 30, qtyOnHand: 0.0000000001, unit: { factorToBase: 1 } },
            ],
          },
        ],
        materialReservations: [
          {
            unitId: 30,
            qty: 50,
            status: ReservationStatus.RESERVED,
            unit: { factorToBase: 1 },
          },
        ],
      },
    ];

    vi.mocked(prisma.rawMaterial.findMany).mockResolvedValue(mockMaterials as any);

    const result = await getRawMaterialAvailability([3]);
    const data = result.get(3)!;
    expect(data.availableBase).toBeLessThan(0);
    expect(data.availableInDefaultUnit).toBeLessThan(0); // El sistema calcula stock deficitario negativo sin normalizar a cero
  });

  it("ignora lotes con unitId nulo y usa factor 1 si falta defaultUnit", async () => {
    const mockMaterials = [
      {
        id: 4,
        name: "Pabilo de Algodón",
        defaultUnitId: null,
        defaultUnit: null,
        inventoryItems: [
          {
            inventoryLots: [
              { unitId: null, qtyOnHand: 10, unit: null }, // lote anómalo sin unidad
              { unitId: 1, qtyOnHand: 5, unit: { factorToBase: 1 } },
            ],
          },
        ],
        materialReservations: [],
      },
    ];

    vi.mocked(prisma.rawMaterial.findMany).mockResolvedValue(mockMaterials as any);

    const result = await getRawMaterialAvailability([4]);
    const data = result.get(4)!;
    expect(data.totalOnHandBase).toBe(5);
    expect(data.defaultUnitFactor).toBe(1);
  });
});
