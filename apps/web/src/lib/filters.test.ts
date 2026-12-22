import { describe, expect, it } from "vitest";

import { avisoCorte, CAMPANIA, paramsFiltros, rangoInicial } from "./filters";

describe("rangoInicial", () => {
  it("usa el rango completo de la base cuando la URL no trae fechas", () => {
    expect(
      rangoInicial(null, null, {
        rango: { min: "2026-05-08", max: "2026-12-19", dias: 226 },
      }),
    ).toEqual({ desde: "2026-05-08", hasta: "2026-12-19" });
  });

  it("respeta una campaña o fechas explícitas en la URL", () => {
    expect(
      rangoInicial("2026-05-08", "2026-11-11", {
        rango: { min: "2026-05-08", max: "2026-12-19", dias: 226 },
      }),
    ).toEqual({ desde: "2026-05-08", hasta: "2026-11-11" });
  });

  it("cae en la campaña histórica mientras no llega /meta", () => {
    expect(rangoInicial(null, null, undefined)).toEqual({
      desde: CAMPANIA.desde,
      hasta: CAMPANIA.hasta,
    });
  });
});

describe("paramsFiltros", () => {
  it("convierte los filtros opcionales ausentes en cadenas vacías", () => {
    expect(
      paramsFiltros({ desde: "2026-05-08", hasta: "2026-11-11" }),
    ).toEqual({
      desde: "2026-05-08",
      hasta: "2026-11-11",
      mes: "",
      programa: "",
      familia: "",
      gestion: "",
    });
  });

  it("avisa solo en la campaña cerrada si hay datos posteriores", () => {
    const meta = {
      rango: { min: "2026-05-08", max: "2026-12-14", dias: 221 },
      vistas: [
        {
          id: CAMPANIA.id,
          nombre: "Campaña cerrada al 11/11 (no incluye datos posteriores)",
          desde: CAMPANIA.desde,
          hasta: CAMPANIA.hasta,
        },
        {
          id: "todo",
          nombre: "Todo el registro",
          desde: "2026-05-08",
          hasta: "2026-12-14",
        },
      ],
    };

    expect(
      avisoCorte({ desde: CAMPANIA.desde, hasta: CAMPANIA.hasta }, meta),
    ).toEqual({ max: "2026-12-14" });
    expect(
      avisoCorte({ desde: "2026-05-08", hasta: "2026-12-14" }, meta),
    ).toBeNull();
    expect(
      avisoCorte(
        { desde: "2026-05-08", hasta: "2026-11-30" },
        { ...meta, vistas: [] },
      ),
    ).toBeNull();
    expect(
      avisoCorte(
        { desde: CAMPANIA.desde, hasta: CAMPANIA.hasta },
        { ...meta, rango: { min: "2026-05-08", max: "2026-11-11", dias: 188 } },
      ),
    ).toBeNull();
    expect(avisoCorte({ desde: CAMPANIA.desde, hasta: CAMPANIA.hasta }, undefined)).toBeNull();
  });

  it("conserva los filtros que sí tienen valor", () => {
    expect(
      paramsFiltros({
        desde: "2026-05-08",
        hasta: "2026-11-11",
        mes: "2026-07",
        programa: "Frutas",
      }),
    ).toMatchObject({ mes: "2026-07", programa: "Frutas", familia: "" });
  });
});
