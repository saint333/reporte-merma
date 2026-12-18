import { describe, expect, it } from "vitest";

import {
  anioSemana,
  compactMoney,
  dateLabel,
  decimal,
  integer,
  money,
  money4,
  monthLabel,
  percent,
  percentFromString,
  valorAlerta,
  weekLabel,
} from "./formatters";

describe("formatters", () => {
  it("formatea moneda con dos decimales", () => {
    expect(money("17999.6033")).toBe("$17,999.60");
    expect(money4("17999.6033")).toBe("$17,999.6033");
    expect(compactMoney("9108.9505")).toBe("$9.1K");
  });

  it("formatea porcentajes y enteros", () => {
    expect(percent(0.624)).toBe("62.4%");
    expect(percentFromString("0.5061")).toBe("50.61%");
    expect(integer(1795)).toBe("1,795");
    expect(decimal("14.898022")).toBe("14.90");
  });

  it("formatea el valor de una alerta según su formato", () => {
    expect(valorAlerta("-0.9313", "porcentaje")).toBe("-93.1%");
    expect(valorAlerta("0.5", "porcentaje")).toBe("50.0%");
    expect(valorAlerta("1051.9381", "moneda")).toBe("$1,051.94");
  });

  it("formatea meses, semanas y fechas", () => {
    expect(monthLabel("2026-05")).toBe("may-26");
    expect(weekLabel(40)).toBe("S40");
    expect(weekLabel(40, 2026)).toBe("S40/2026");
    expect(anioSemana("2026-11-09")).toBe(2026);
    expect(anioSemana("2025-12-29")).toBe(2026);
    expect(dateLabel("2026-11-23")).toBe("23/11/2026");
  });
});
