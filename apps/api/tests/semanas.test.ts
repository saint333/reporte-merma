import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";

import {
  anioSemana,
  compararSemanas,
  esSemanaParcial,
  factorProrrateo,
  ventanaSemana,
} from "../src/services/semanas.js";

describe("ventanas de semana", () => {
  it("mide los días de la semana que caen dentro del rango", () => {
    expect(ventanaSemana("2026-05-04", "2026-05-08", "2026-11-11")).toEqual({
      inicio: "2026-05-04",
      fin: "2026-05-10",
      dia_inicio: 5,
      dia_fin: 7,
      dias_en_rango: 3,
    });
    expect(ventanaSemana("2026-11-09", "2026-05-08", "2026-11-11")).toEqual({
      inicio: "2026-11-09",
      fin: "2026-11-15",
      dia_inicio: 1,
      dia_fin: 3,
      dias_en_rango: 3,
    });
    expect(esSemanaParcial("2026-11-09", "2026-05-08", "2026-11-11")).toBe(
      true,
    );
    expect(esSemanaParcial("2026-11-02", "2026-05-08", "2026-11-11")).toBe(
      false,
    );
    expect(factorProrrateo("2026-11-09", "2026-05-08", "2026-11-11").toFixed(6)).toBe(
      "2.333333",
    );
  });

  it("conserva la semana ISO que cruza de año", () => {
    expect(ventanaSemana("2025-12-29", "2025-12-29", "2026-01-04")).toEqual({
      inicio: "2025-12-29",
      fin: "2026-01-04",
      dia_inicio: 1,
      dia_fin: 7,
      dias_en_rango: 7,
    });
    expect(anioSemana("2025-12-29")).toBe(2026);
    expect(anioSemana("2026-12-28")).toBe(2026);
    expect(anioSemana("2027-01-04")).toBe(2027);
  });

  it("compara el mismo tramo de días cuando la última semana es parcial", () => {
    const anterior = {
      semana_iso: 45,
      inicio: "2026-11-02",
      costo: "2000.0000",
      dias: {
        "1": "300.0000",
        "2": "300.0000",
        "3": "300.0000",
        "4": "275.0000",
        "5": "275.0000",
        "6": "275.0000",
        "7": "275.0000",
      },
    };
    const ultima = {
      semana_iso: 46,
      inicio: "2026-11-09",
      costo: "900.0000",
      dias: {
        "1": "300.0000",
        "2": "300.0000",
        "3": "300.0000",
      },
    };

    const comparacion = compararSemanas(
      ultima,
      anterior,
      "2026-05-08",
      "2026-11-11",
    );

    expect(comparacion.variacion).toBe(0);
    expect(comparacion.costo_actual.toFixed(4)).toBe("900.0000");
    expect(comparacion.costo_anterior.toFixed(4)).toBe("900.0000");
    expect(comparacion.dias_comparados).toBe(3);
    expect(comparacion.es_parcial).toBe(true);
  });

  it("compara el mismo tramo cuando la semana anterior empieza a mitad de rango", () => {
    const anterior = {
      semana_iso: 36,
      inicio: "2026-08-31",
      costo: "100.0000",
      dias: { "2": "100.0000" },
    };
    const ultima = {
      semana_iso: 37,
      inicio: "2026-09-07",
      costo: "50.0000",
      dias: { "2": "50.0000" },
    };

    const comparacion = compararSemanas(
      ultima,
      anterior,
      "2026-09-01",
      "2026-09-30",
    );

    expect(comparacion.variacion).toBe(-0.5);
    expect(comparacion.diferencia.toFixed(4)).toBe("-50.0000");
    expect(comparacion.es_parcial).toBe(true);
  });

  it("no calcula variación si las ventanas no se superponen", () => {
    const anterior = {
      semana_iso: 35,
      inicio: "2026-08-24",
      costo: "50.0000",
      dias: { "5": "50.0000" },
    };
    const ultima = {
      semana_iso: 36,
      inicio: "2026-08-31",
      costo: "100.0000",
      dias: { "1": "100.0000" },
    };

    const comparacion = compararSemanas(
      ultima,
      anterior,
      "2026-09-04",
      "2026-09-10",
    );

    expect(comparacion.variacion).toBeNull();
    expect(comparacion.diferencia).toEqual(new Decimal(0));
    expect(comparacion.dias_comparados).toBe(0);
  });
});
