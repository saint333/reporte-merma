import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { Decimal } from "decimal.js";
import ExcelJS from "exceljs";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { costoTotal } from "../src/etl/dinero.js";
import { fechaISO, semanaISO } from "../src/etl/fechas.js";
import { hashFila } from "../src/etl/hash.js";
import { ejecutar } from "../src/etl/load-xlsx.js";
import { factorPalletReferencia } from "../src/etl/pallets-referencia.js";
import { normalizar,
  resolverMotivo,
  validarFila,
  type Material,
} from "../src/etl/reglas.js";

const material: Material = {
  codigo: 13060001,
  descripcion: "BOLSA ATMÓSFERA 4KG",
  um: "UNI",
  valorUnitario: "0.2800000000",
  codSubgrupo: "001",
  grupoMaterial: "BOLSAS",
  programa: "GENÉRICO",
  unidadesPorPallet: 84000,
};

const catalogo = new Set([
  "ROTURA DE EMBALAJES",
  "ERROR DE IMPRESIÓN",
  "SIN CLASIFICAR",
]);
const alias = new Map([["MALA IMPRESIÓN", "ERROR DE IMPRESIÓN"]]);

function revisar(overrides: Partial<Parameters<typeof validarFila>[0]> = {}) {
  return validarFila({
    fecha: "2026-09-01",
    codigo: material.codigo,
    cantidad: new Decimal(10),
    motivoOriginal: "ROTURA DE EMBALAJES",
    material,
    catalogo,
    alias,
    esDuplicado: false,
    ...overrides,
  });
}

describe("pallets de referencia", () => {
  it("conserva las unidades por pallet de los materiales conocidos", () => {
    expect(factorPalletReferencia(13060001)).toBe(84000);
    expect(factorPalletReferencia(24030042)).toBe(780);
    expect(factorPalletReferencia(99999999)).toBeUndefined();
  });
});

describe("redondeo de dinero", () => {
  it("reproduce el ROUND de 15 dígitos del Excel", () => {
    expect(costoTotal("50", "0.005699")).toBe("0.2850");
    expect(costoTotal("3", "5.09985")).toBe("15.2996");
    expect(costoTotal("75", "0.0038722407")).toBe("0.2904");
  });
});

describe("fechas", () => {
  it("convierte Date UTC y texto ISO", () => {
    expect(fechaISO(new Date("2026-05-08T00:00:00.000Z"))).toBe("2026-05-08");
    expect(fechaISO("2026-11-23")).toBe("2026-11-23");
    expect(fechaISO("no es fecha")).toBeNull();
  });

  it("calcula semanas ISO", () => {
    expect(semanaISO("2026-05-08")).toBe(19);
    expect(semanaISO("2026-11-23")).toBe(48);
    expect(semanaISO("2026-01-01")).toBe(1);
    expect(semanaISO("2026-12-31")).toBe(53);
  });
});

describe("motivos", () => {
  it("normaliza tildes, mayúsculas y espacios", () => {
    expect(normalizar("  mala   impresión ")).toBe("MALA IMPRESIÓN");
  });

  it("resuelve catálogo, alias y huérfano", () => {
    expect(resolverMotivo("rotura de embalajes", catalogo, alias)).toEqual({
      codigo: "ROTURA DE EMBALAJES",
      esAlias: false,
      huerfano: false,
    });
    expect(resolverMotivo("MALA IMPRESIÓN", catalogo, alias)).toEqual({
      codigo: "ERROR DE IMPRESIÓN",
      esAlias: true,
      huerfano: false,
    });
    expect(resolverMotivo("MOTIVO RARO", catalogo, alias)).toEqual({
      codigo: "SIN CLASIFICAR",
      esAlias: false,
      huerfano: true,
    });
  });
});

describe("validación de filas", () => {
  it("rechaza un código inexistente", () => {
    const revision = revisar({ codigo: 99999999, material: undefined });
    expect(revision.estado).toBe("error");
    expect(revision.observaciones[0]?.codigo).toBe("MATERIAL_NO_REGISTRADO");
  });

  it("rechaza cantidad cero o negativa", () => {
    const revision = revisar({ cantidad: new Decimal(0) });
    expect(revision.estado).toBe("error");
    expect(revision.observaciones[0]?.codigo).toBe("CANTIDAD_INVALIDA");
  });

  it("marca alias y conserva el motivo resuelto", () => {
    const revision = revisar({ motivoOriginal: "MALA IMPRESIÓN" });
    expect(revision.estado).toBe("observada");
    expect(revision.motivoCodigo).toBe("ERROR DE IMPRESIÓN");
    expect(revision.observaciones.map((o) => o.codigo)).toContain("MOTIVO_ALIAS");
  });

  it("marca motivo no catalogado como SIN CLASIFICAR", () => {
    const revision = revisar({ motivoOriginal: "MOTIVO RARO" });
    expect(revision.estado).toBe("observada");
    expect(revision.motivoCodigo).toBe("SIN CLASIFICAR");
    expect(revision.observaciones.map((o) => o.codigo)).toContain(
      "MOTIVO_NO_CATALOGADO",
    );
  });

  it("marca duplicado, fecha fuera de campaña y cantidad atípica", () => {
    expect(revisar({ esDuplicado: true }).observaciones.map((o) => o.codigo)).toContain(
      "POSIBLE_DUPLICADO",
    );
    expect(revisar({ fecha: "2025-12-31" }).observaciones.map((o) => o.codigo)).toContain(
      "FECHA_FUERA_DE_CAMPANIA",
    );
    expect(
      revisar({ cantidad: new Decimal("10000001") }).observaciones.map((o) => o.codigo),
    ).toContain("CANTIDAD_ATIPICA");
  });
});

describe("hash de fila", () => {
  it("ignora mayúsculas y espacios del motivo", () => {
    const a = hashFila("2026-09-01", 13060001, "10.0000", "ROTURA DE EMBALAJES");
    const b = hashFila("2026-09-01", 13060001, "10", "  rotura   de embalajes ");
    expect(a).toBe(b);
  });
});

describe("archivo inválido", () => {
  let dir = "";

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "merma-etl-"));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("falla si falta la hoja de registro", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("OTRA_HOJA").addRow(["solo una hoja"]);
    const ruta = path.join(dir, "incompleto.xlsx");
    await wb.xlsx.writeFile(ruta);

    await expect(
      ejecutar({ ruta }, "dry-run", {
        pool: {} as Pool,
        reportDir: dir,
      }),
    ).rejects.toThrow(/Faltan hojas/);
  });

  it("acepta el libro nuevo con REJISTRO DIARIO, DATOS y CATALAGO DE MOTIVOS", async () => {
    const wb = new ExcelJS.Workbook();

    const catalogo = wb.addWorksheet("CATALAGO DE MOTIVOS");
    catalogo.addRow(["CATÁLOGO DE MOTIVOS"]);
    catalogo.addRow([]);
    catalogo.addRow([]);
    catalogo.addRow([
      "MOTIVO",
      "CATEGORÍA DE PÉRDIDA",
      "ÁREA RESPONSABLE",
      "GESTIONABILIDAD",
      "ACCIÓN CORRECTIVA RECOMENDADA",
    ]);
    catalogo.addRow([
      "ROTURA DE EMBALAJES",
      "Operativa",
      "Packing",
      "Controlable",
      "Acción",
    ]);

    const datos = wb.addWorksheet("DATOS");
    datos.addRow([
      "CODIGO FRUSYS",
      "DESCRIPCION",
      "U.M",
      "VALOR UNITARIO",
      "GRUPO MATERIAL",
      "PROGRAMA",
    ]);
    datos.addRow([13060001, "BOLSA", "UNI", 0.5, "BOLSAS", "GENÉRICO"]);

    const registro = wb.addWorksheet("REJISTRO DIARIO");
    registro.addRow(["REGISTRO DIARIO DE MERMAS"]);
    registro.addRow([]);
    registro.addRow([
      "AÑO",
      "MES",
      "SEMANA ISO",
      "FECHA",
      "ID FRUSYS",
      "DESCRIPCION",
      "UND",
      "GRUPO MATERIAL",
      "PROGRAMA",
      "CANTIDAD",
      "MOTIVO",
      "GESTIONABILIDAD",
      "AREA RESPONSABLE",
      "VALOR UNITARIO",
      "COSTO TOTAL",
    ]);
    registro.addRow([
      2026,
      "2026-09",
      36,
      new Date("2026-09-01T00:00:00Z"),
      13060001,
      "BOLSA",
      "UNI",
      "BOLSAS",
      "GENÉRICO",
      10,
      "ROTURA DE EMBALAJES",
      "Controlable",
      "Packing",
      0.5,
      5,
    ]);
    registro.addRow([null, null, null, null, null, null, null, null, null, { formula: "SUBTOTAL(109,J4:J4)", result: 10 }]);
    wb.addWorksheet("RESUMEN A SEMANA").addRow(["SEMANA ISO", 36]);

    const ruta = path.join(dir, "nuevo.xlsx");
    await wb.xlsx.writeFile(ruta);

    const cliente = { query: async () => ({ rows: [] }), release: () => undefined };
    const pool = {
      query: async (sql: string) => {
        if (sql.includes("dim_motivo_alias")) return { rows: [] };
        if (sql.includes("dim_motivo")) return { rows: [] };
        if (sql.includes("dim_material")) return { rows: [] };
        return { rows: [] };
      },
      connect: async () => cliente,
    } as unknown as Pool;

    const reporte = await ejecutar({ ruta }, "dry-run", {
      pool,
      reportDir: dir,
      guardarReporte: false,
    });

    expect(reporte.leidas).toBe(1);
    expect(reporte.errores).toBe(0);
    expect(reporte.hojas).toEqual([
      "REJISTRO DIARIO",
      "DATOS",
      "CATALAGO DE MOTIVOS",
      "RESUMEN A SEMANA",
    ]);
    expect(reporte.costo_total).toBe("5.0000");
  });

  it("lee fórmulas, detecta duplicados, material inexistente y motivo no catalogado", async () => {
    const wb = new ExcelJS.Workbook();

    const catalogo = wb.addWorksheet("CATALAGO DE MOTIVOS");
    catalogo.addRow(["CATÁLOGO DE MOTIVOS"]);
    catalogo.addRow([]);
    catalogo.addRow([]);
    catalogo.addRow([
      "MOTIVO",
      "CATEGORÍA DE PÉRDIDA",
      "ÁREA RESPONSABLE",
      "GESTIONABILIDAD",
      "ACCIÓN CORRECTIVA RECOMENDADA",
    ]);
    catalogo.addRow(["ROTURA DE EMBALAJES", "Operativa", "Packing", "Controlable", "Acción"]);
    catalogo.addRow(["SIN CLASIFICAR", "Auditoría", "Supervisor", "Por Auditar", "Regularizar"]);

    const datos = wb.addWorksheet("DATOS");
    datos.addRow([
      "CODIGO FRUSYS",
      "DESCRIPCION",
      "U.M",
      "VALOR UNITARIO",
      "GRUPO MATERIAL",
      "PROGRAMA",
    ]);
    datos.addRow([13060001, "BOLSA", "UNI", 0.5, "BOLSAS", "GENÉRICO"]);

    const registro = wb.addWorksheet("REJISTRO DIARIO");
    registro.addRow(["REGISTRO DIARIO DE MERMAS"]);
    registro.addRow([]);
    registro.addRow([
      "AÑO",
      "MES",
      "SEMANA ISO",
      "FECHA",
      "ID FRUSYS",
      "DESCRIPCION",
      "UND",
      "GRUPO MATERIAL",
      "PROGRAMA",
      "CANTIDAD",
      "MOTIVO",
      "GESTIONABILIDAD",
      "AREA RESPONSABLE",
      "VALOR UNITARIO",
      "COSTO TOTAL",
    ]);
    const formula = { formula: "1100*6", result: 6600 };
    registro.addRow([
      2026, "2026-09", 36, new Date("2026-09-01T00:00:00Z"),
      13060001, "BOLSA", "UNI", "BOLSAS", "GENÉRICO", formula,
      "ROTURA DE EMBALAJES", "Controlable", "Packing", 0.5, 3300,
    ]);
    registro.addRow([
      2026, "2026-09", 36, new Date("2026-09-01T00:00:00Z"),
      13060001, "BOLSA", "UNI", "BOLSAS", "GENÉRICO", 6600,
      "ROTURA DE EMBALAJES", "Controlable", "Packing", 0.5, 3300,
    ]);
    registro.addRow([
      2026, "2026-09", 36, new Date("2026-09-02T00:00:00Z"),
      99999999, "NO EXISTE", "UNI", "BOLSAS", "GENÉRICO", 10,
      "ROTURA DE EMBALAJES", "Controlable", "Packing", 0.5, 5,
    ]);
    registro.addRow([
      2026, "2026-09", 36, new Date("2026-09-03T00:00:00Z"),
      13060001, "BOLSA", "UNI", "BOLSAS", "GENÉRICO", 5,
      "MOTIVO INVENTADO", "Por Auditar", "Supervisor", 0.5, 2.5,
    ]);
    registro.addRow([
      "TOTAL GENERAL", null, null, null, null, null, null, null, null,
      { formula: "SUBTOTAL(109,J4:J7)", result: 6615 },
    ]);

    wb.addWorksheet("RESUMEN A SEMANA");

    const ruta = path.join(dir, "formulas-y-errores.xlsx");
    await wb.xlsx.writeFile(ruta);

    const cliente = { query: async () => ({ rows: [] }), release: () => undefined };
    const pool = {
      query: async (sql: string) => {
        if (sql.includes("dim_motivo_alias")) return { rows: [] };
        if (sql.includes("dim_motivo")) return { rows: [] };
        if (sql.includes("dim_material")) return { rows: [] };
        return { rows: [] };
      },
      connect: async () => cliente,
    } as unknown as Pool;

    const reporte = await ejecutar({ ruta }, "dry-run", {
      pool,
      reportDir: dir,
      guardarReporte: false,
    });

    expect(reporte.hojas).toEqual([
      "REJISTRO DIARIO",
      "DATOS",
      "CATALAGO DE MOTIVOS",
      "RESUMEN A SEMANA",
    ]);
    expect(reporte.leidas).toBe(4);
    expect(reporte.por_estado).toEqual({ ok: 1, observada: 2, error: 1 });
    expect(reporte.errores).toBe(1);
    expect(reporte.detalle_errores[0]).toMatchObject({
      fila: 6,
      codigo: "MATERIAL_NO_REGISTRADO",
    });
    expect(reporte.duplicadas).toBe(1);
    expect(reporte.posibles_duplicados).toEqual([
      expect.objectContaining({ filas: [4, 5], codigo: 13060001, cantidad: "6600.0000" }),
    ]);
    expect(reporte.motivos_no_catalogados).toEqual([
      { motivo: "MOTIVO INVENTADO", filas: [7], costo: "2.5000" },
    ]);
    expect(reporte.costo_total).toBe("6602.5000");
  });

  it("usa el maestro y el catálogo de la base si esas hojas no vienen", async () => {
    const wb = new ExcelJS.Workbook();
    const registro = wb.addWorksheet("REJISTRO DIARIO");
    registro.addRow(["REJISTRO DIARIO"]);
    registro.addRow([]);
    registro.addRow([
      "AÑO",
      "MES",
      "SEMANA ISO",
      "FECHA",
      "ID FRUSYS",
      "CANTIDAD",
      "MOTIVO",
    ]);
    registro.addRow([
      2026,
      "2026-09",
      36,
      new Date("2026-09-02T00:00:00Z"),
      13060001,
      4,
      "ROTURA DE EMBALAJES",
    ]);

    const ruta = path.join(dir, "sin-catalogos.xlsx");
    await wb.xlsx.writeFile(ruta);

    const cliente = { query: async () => ({ rows: [] }), release: () => undefined };
    const pool = {
      query: async (sql: string) => {
        if (sql.includes("dim_motivo_alias")) return { rows: [] };
        if (sql.includes("dim_motivo")) {
          return {
            rows: [
              {
                codigo: "ROTURA DE EMBALAJES",
                categoria: "Operativa",
                area_responsable: "Packing",
                gestionabilidad: "Controlable",
                accion_correctiva: null,
              },
            ],
          };
        }
        if (sql.includes("dim_material")) {
          return {
            rows: [
              {
                codigo: "13060001",
                descripcion: "BOLSA",
                um: "UNI",
                valor_unitario: "0.5",
                cod_subgrupo: null,
                grupo_material: "BOLSAS",
                programa: "GENÉRICO",
                unidades_por_pallet: 84000,
              },
            ],
          };
        }
        return { rows: [] };
      },
      connect: async () => cliente,
    } as unknown as Pool;

    const reporte = await ejecutar({ ruta }, "dry-run", {
      pool,
      reportDir: dir,
      guardarReporte: false,
    });

    expect(reporte.leidas).toBe(1);
    expect(reporte.errores).toBe(0);
    expect(reporte.hojas).toEqual(["REJISTRO DIARIO"]);
    expect(reporte.costo_total).toBe("2.0000");
  });
});
