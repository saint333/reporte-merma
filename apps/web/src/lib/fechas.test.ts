import { describe, expect, it } from "vitest";

import { semanaDeFecha, semanasEntre } from "./fechas";

describe("semanaDeFecha", () => {
  it("calcula la semana ISO con inicio el lunes y fin el domingo", () => {
    expect(semanaDeFecha("2026-12-09")).toEqual({
      clave: "2026-W50",
      anio: 2026,
      semana: 50,
      inicio: "2026-12-07",
      fin: "2026-12-13",
    });
    expect(semanaDeFecha("2026-11-30")).toEqual({
      clave: "2026-W49",
      anio: 2026,
      semana: 49,
      inicio: "2026-11-30",
      fin: "2026-12-06",
    });
  });

  it("conserva el año ISO cuando la semana cruza de año", () => {
    expect(semanaDeFecha("2025-12-29")).toEqual({
      clave: "2026-W01",
      anio: 2026,
      semana: 1,
      inicio: "2025-12-29",
      fin: "2026-01-04",
    });
  });
});

describe("semanasEntre", () => {
  it("lista las semanas ISO que tocan el rango", () => {
    const semanas = semanasEntre("2026-12-07", "2026-12-20");
    expect(semanas.map((semana) => semana.semana)).toEqual([50, 51]);
    expect(semanas[1]).toMatchObject({
      inicio: "2026-12-14",
      fin: "2026-12-20",
    });
  });

  it("incluye una semana que cruza de año", () => {
    const semanas = semanasEntre("2025-12-29", "2026-01-04");
    expect(semanas).toEqual([
      {
        clave: "2026-W01",
        anio: 2026,
        semana: 1,
        inicio: "2025-12-29",
        fin: "2026-01-04",
      },
    ]);
  });
});
