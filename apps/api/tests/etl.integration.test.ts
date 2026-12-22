import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import ExcelJS from "exceljs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { hashFila } from "../src/etl/hash.js";
import { ejecutar } from "../src/etl/load-xlsx.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const nombreBase = databaseUrl
  ? new URL(databaseUrl).pathname.replace(/^\//, "")
  : "";
const suite =
  databaseUrl && nombreBase.includes("test") ? describe : describe.skip;

type FilaLibro = { fecha: string; cantidad: number; motivo: string };

async function crearLibro(
  ruta: string,
  filas: FilaLibro[] = [
    { fecha: "2026-09-01", cantidad: 10, motivo: "ROTURA DE EMBALAJES" },
    { fecha: "2026-09-02", cantidad: 4, motivo: "ROTURA DE EMBALAJES" },
  ],
): Promise<void> {
  const wb = new ExcelJS.Workbook();

  const catalogo = wb.addWorksheet("CATALOGO_MOTIVOS");
  for (let i = 0; i < 4; i++) catalogo.addRow([]);
  const motivo = catalogo.addRow([]);
  motivo.getCell(1).value = "ROTURA DE EMBALAJES";
  motivo.getCell(2).value = "Operativa";
  motivo.getCell(3).value = "Packing / Estiba";
  motivo.getCell(4).value = "Controlable";
  motivo.getCell(5).value = "Acción";
  const fallback = catalogo.addRow([]);
  fallback.getCell(1).value = "SIN CLASIFICAR";
  fallback.getCell(2).value = "Auditoría Pendiente";
  fallback.getCell(3).value = "Supervisor de Turno";
  fallback.getCell(4).value = "Por Auditar";
  fallback.getCell(5).value = "Regularizar";
  const impresion = catalogo.addRow([]);
  impresion.getCell(1).value = "ERROR DE IMPRESIÓN";
  impresion.getCell(2).value = "Operativa - Etiquetado";
  impresion.getCell(3).value = "Codificación / Trazabilidad";
  impresion.getCell(4).value = "Controlable";
  impresion.getCell(5).value = "Verificación de etiqueta";

  const maestro = wb.addWorksheet("MAESTRO_MATERIALES");
  for (let i = 0; i < 4; i++) maestro.addRow([]);
  const material = maestro.addRow([]);
  material.getCell(1).value = 13060001;
  material.getCell(2).value = "BOLSA ATMÓSFERA 4KG";
  material.getCell(3).value = "UNI";
  material.getCell(4).value = 0.5;
  material.getCell(5).value = "001";
  material.getCell(6).value = "BOLSAS";
  material.getCell(7).value = "GENÉRICO";
  material.getCell(8).value = 84000;

  const registro = wb.addWorksheet("REGISTRO_MERMAS");
  for (let i = 0; i < 4; i++) registro.addRow([]);
  for (const { fecha, cantidad, motivo: texto } of filas) {
    const fila = registro.addRow([]);
    fila.getCell(4).value = new Date(`${fecha}T00:00:00Z`);
    fila.getCell(5).value = 13060001;
    fila.getCell(10).value = cantidad;
    fila.getCell(12).value = texto;
  }

  await wb.xlsx.writeFile(ruta);
}

suite("ETL contra Postgres de prueba", () => {
  let pool: Pool;
  let dir = "";
  let archivo = "";

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl as string, max: 2 });
    await pool.query(
      "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
    );
    dir = await mkdtemp(path.join(os.tmpdir(), "merma-etl-int-"));
    archivo = path.join(dir, "prueba.xlsx");
    await crearLibro(archivo);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(
        "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
      );
      await pool.end();
    }
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("carga dos filas y no duplica en un segundo append", async () => {
    const primero = await ejecutar({ ruta: archivo }, "append", {
      pool,
      reportDir: dir,
    });
    expect(primero.insertadas).toBe(2);
    expect(primero.errores).toBe(0);
    expect(primero.costo_total).toBe("7.0000");

    const segundo = await ejecutar({ ruta: archivo }, "append", {
      pool,
      reportDir: dir,
    });
    expect(segundo.ya_cargado).toBe(true);
    expect(segundo.insertadas).toBe(0);

    const { rows } = await pool.query<{ n: number; costo: string }>(
      "select count(*)::int as n, sum(costo_total)::text as costo from merma.fact_merma",
    );
    expect(rows[0]?.n).toBe(2);
    expect(rows[0]?.costo).toBe("7.0000");
  });

  it("replace reinserta y deja la carga anterior revertida", async () => {
    const reporte = await ejecutar({ ruta: archivo }, "replace", {
      pool,
      reportDir: dir,
    });
    expect(reporte.insertadas).toBe(2);

    const cargas = await pool.query<{ estado: string; n: number }>(
      "select estado, count(*)::int as n from merma.carga group by estado order by estado",
    );
    expect(cargas.rows).toEqual([
      { estado: "completada", n: 1 },
      { estado: "revertida", n: 1 },
    ]);

    const hechos = await pool.query<{ n: number }>(
      "select count(*)::int as n from merma.fact_merma",
    );
    expect(hechos.rows[0]?.n).toBe(2);

    const historial = await pool.query<{ accion: string; n: number }>(
      "select accion, count(*)::int as n from merma.fact_merma_historial group by accion order by accion",
    );
    expect(historial.rows).toEqual([
      { accion: "crear", n: 4 },
      { accion: "eliminar", n: 2 },
    ]);
  });

  it("replace con otro archivo borra todos los hechos anteriores y append no duplica", async () => {
    const otro = path.join(dir, "corregido.xlsx");
    await crearLibro(otro, [
      { fecha: "2026-09-03", cantidad: 7, motivo: "ROTURA DE EMBALAJES" },
    ]);

    const reemplazo = await ejecutar({ ruta: otro }, "replace", {
      pool,
      reportDir: dir,
    });
    expect(reemplazo.insertadas).toBe(1);

    const hechos = await pool.query<{ fecha: string; cantidad: string }>(
      "select fecha::text as fecha, cantidad::text as cantidad from merma.fact_merma order by fecha",
    );
    expect(hechos.rows).toEqual([
      { fecha: "2026-09-03", cantidad: "7.0000" },
    ]);

    const cargas = await pool.query<{ estado: string; n: number }>(
      "select estado, count(*)::int as n from merma.carga group by estado order by estado",
    );
    expect(cargas.rows).toEqual([
      { estado: "completada", n: 1 },
      { estado: "revertida", n: 2 },
    ]);

    const incremental = path.join(dir, "incremental.xlsx");
    await crearLibro(incremental, [
      { fecha: "2026-09-03", cantidad: 7, motivo: "ROTURA DE EMBALAJES" },
      { fecha: "2026-09-04", cantidad: 3, motivo: "ROTURA DE EMBALAJES" },
    ]);

    const agregado = await ejecutar({ ruta: incremental }, "append", {
      pool,
      reportDir: dir,
    });
    expect(agregado.insertadas).toBe(1);
    expect(agregado.omitidas_por_existir).toBe(1);

    const total = await pool.query<{ n: number }>(
      "select count(*)::int as n from merma.fact_merma",
    );
    expect(total.rows[0]?.n).toBe(2);
  });

  it("usa el motivo resuelto en el hash para no duplicar entre Excel y formulario", async () => {
    await pool.query(
      "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
    );

    const conAlias = path.join(dir, "alias.xlsx");
    await crearLibro(conAlias, [
      { fecha: "2026-09-01", cantidad: 10, motivo: "MALA IMPRESIÓN" },
    ]);

    const primero = await ejecutar({ ruta: conAlias }, "append", {
      pool,
      reportDir: dir,
    });
    expect(primero.insertadas).toBe(1);

    const { rows } = await pool.query<{
      hash_fila: string;
      motivo_codigo: string;
    }>("select hash_fila, motivo_codigo from merma.fact_merma");
    expect(rows[0]?.motivo_codigo).toBe("ERROR DE IMPRESIÓN");
    expect(rows[0]?.hash_fila).toBe(
      hashFila("2026-09-01", 13060001, "10", "ERROR DE IMPRESIÓN"),
    );

    const conCodigo = path.join(dir, "codigo.xlsx");
    await crearLibro(conCodigo, [
      { fecha: "2026-09-01", cantidad: 10, motivo: "ERROR DE IMPRESIÓN" },
    ]);

    const segundo = await ejecutar({ ruta: conCodigo }, "append", {
      pool,
      reportDir: dir,
    });
    expect(segundo.insertadas).toBe(0);
    expect(segundo.omitidas_por_existir).toBe(1);
  });
});
