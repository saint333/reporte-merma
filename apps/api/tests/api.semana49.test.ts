import { readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";

type FilaFixture = {
  codigo: number;
  descripcion: string;
  um: string;
  eventos: number;
  cantidad: string;
};

type Fixture = {
  semana49: {
    semana: number;
    inicio: string;
    fin: string;
    materiales: number;
    eventos: number;
    total: { eventos: number; cantidad: string };
    filas: FilaFixture[];
  };
};

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/libro-pack2.json", import.meta.url), "utf8"),
) as Fixture;
const databaseUrl = process.env.TEST_DATABASE_URL;
const DIAS = [
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
  "2026-12-06",
];
const MOTIVO = "ROTURA DE EMBALAJES";

type Evento = { fecha: string; codigo: number; cantidad: string };

function crearEventos(): Evento[] {
  const eventos: Evento[] = [];
  let indice = 0;
  for (const fila of fixture.semana49.filas) {
    const total = Math.round(Number(fila.cantidad) * 10000);
    const base = Math.floor(total / fila.eventos);
    const resto = total - base * fila.eventos;
    for (let i = 0; i < fila.eventos; i++) {
      const valor = base + (i === fila.eventos - 1 ? resto : 0);
      eventos.push({
        fecha: DIAS[indice % DIAS.length]!,
        codigo: fila.codigo,
        cantidad: (valor / 10000).toFixed(4),
      });
      indice++;
    }
  }
  return eventos;
}

function centesimas(cantidad: string): number {
  return Math.round(Number(cantidad) * 10000);
}

function totalizar(eventos: Evento[]) {
  const porCodigo = new Map<number, { eventos: number; cantidad: number }>();
  for (const evento of eventos) {
    const actual = porCodigo.get(evento.codigo) ?? { eventos: 0, cantidad: 0 };
    actual.eventos++;
    actual.cantidad += centesimas(evento.cantidad);
    porCodigo.set(evento.codigo, actual);
  }
  return {
    eventos: eventos.length,
    cantidad:
      (eventos.reduce((acc, evento) => acc + centesimas(evento.cantidad), 0) / 10000).toFixed(4),
    porCodigo,
  };
}

const suite = databaseUrl ? describe : describe.skip;

suite("Resumen semanal ISO 49 con fixture reproducible", () => {
  let pool: Pool;
  let app: FastifyInstance;
  const eventos = crearEventos();

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl as string, max: 2 });
    await pool.query(
      "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
    );

    for (const fila of fixture.semana49.filas) {
      await pool.query(
        `insert into merma.dim_material
           (codigo, descripcion, um, valor_unitario, grupo_material, programa, unidades_por_pallet)
         values ($1, $2, $3, 1, 'FIXTURE', 'FIXTURE', 100)`,
        [fila.codigo, fila.descripcion, fila.um],
      );
    }

    const carga = await pool.query<{ id: string }>(
      `insert into merma.carga
         (archivo, hash_archivo, filas_leidas, filas_insertadas, filas_observadas,
          desde, hasta, estado)
       values ('semana49-fixture.xlsx', 'semana49-fixture', $1, $1, 0,
               '2026-11-30', '2026-12-06', 'completada')
       returning id::text as id`,
      [eventos.length],
    );
    const cargaId = carga.rows[0]!.id;

    let fila = 0;
    for (const evento of eventos) {
      fila++;
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad, motivo_codigo,
            motivo_original, valor_unitario, costo_total, origen_fila, hash_fila)
         values ($1, $2, 49, $3, $4, $5, $6, $6, 1, $7, $8, $9)`,
        [
          cargaId,
          evento.fecha,
          evento.fecha.slice(0, 7),
          evento.codigo,
          evento.cantidad,
          MOTIVO,
          evento.cantidad,
          fila,
          `semana49-fixture-${fila}`,
        ],
      );
    }

    app = await buildApp({ pool, corsOrigins: [], logger: false });
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(
        "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
      );
    }
    if (app) await app.close();
    if (pool) await pool.end();
  });

  it("la semana 49 reproduce los 45 materiales, 87 eventos y 157864 del Excel", async () => {
    expect(eventos).toHaveLength(fixture.semana49.eventos);
    expect(eventos).toHaveLength(87);

    const res = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-11-30&hasta=2026-12-06",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.data).toEqual(fixture.semana49.filas);
    expect(body.data).toHaveLength(45);
    expect(body.total).toEqual(fixture.semana49.total);
    expect(body.total).toEqual({ eventos: 87, cantidad: "157864.0000" });
    expect(
      body.data.reduce((acc: number, fila: FilaFixture) => acc + fila.eventos, 0),
    ).toBe(87);
  });

  it("el detalle diario de la semana contiene los mismos 87 eventos", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-11-30&hasta=2026-12-06&per_page=100",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.page).toEqual({ page: 1, per_page: 100, total: 87, pages: 1 });
    expect(body.data).toHaveLength(87);
    expect(body.data.every((fila: { semana_iso: number }) => fila.semana_iso === 49)).toBe(true);
  });

  it("filtra por días individuales y por una semana parcial", async () => {
    const soloLunes = eventos.filter((evento) => evento.fecha === "2026-11-30");
    const resLunes = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-11-30&hasta=2026-12-06&dias=1",
    });
    expect(resLunes.statusCode).toBe(200);
    expect(resLunes.json().total).toEqual({
      eventos: soloLunes.length,
      cantidad: totalizar(soloLunes).cantidad,
    });

    const parcial = eventos.filter(
      (evento) => evento.fecha >= "2026-12-02" && evento.fecha <= "2026-12-04",
    );
    const resParcial = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-12-02&hasta=2026-12-04",
    });
    expect(resParcial.statusCode).toBe(200);
    const esperado = totalizar(parcial);
    const body = resParcial.json();
    expect(body.total).toEqual({
      eventos: esperado.eventos,
      cantidad: esperado.cantidad,
    });
    expect(body.data).toHaveLength(esperado.porCodigo.size);
    for (const fila of body.data as FilaFixture[]) {
      const delDia = esperado.porCodigo.get(fila.codigo);
      expect(delDia).toBeDefined();
      expect(fila.eventos).toBe(delDia!.eventos);
      expect(fila.cantidad).toBe((delDia!.cantidad / 10000).toFixed(4));
    }

    const resDosDias = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-11-30&hasta=2026-12-06&dias=1,3",
    });
    const dosDias = eventos.filter(
      (evento) => evento.fecha === "2026-11-30" || evento.fecha === "2026-12-02",
    );
    expect(resDosDias.json().total).toEqual({
      eventos: dosDias.length,
      cantidad: totalizar(dosDias).cantidad,
    });
  });
});
