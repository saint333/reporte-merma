import { describe, expect, it } from "vitest";

import { textoResumenPareto } from "../src/services/reporte-pdf.js";

describe("reporte PDF · resumen Pareto", () => {
  it("usa el costo y la participación propios de la clase A", () => {
    const texto = textoResumenPareto({
      skus: 77,
      clase_a: 17,
      clase_b: 25,
      clase_c: 35,
      costo_top: "15659.4153",
      participacion_top: "1.000000",
      costo_clase_a: "12459.1116",
      participacion_clase_a: "0.795631",
    });

    expect(texto).toBe(
      "El análisis Pareto identifica 77 materiales con merma en el periodo. La clase A agrupa 17 materiales críticos que concentran 79.56% del costo total ($12,459.1116).",
    );
  });
});
