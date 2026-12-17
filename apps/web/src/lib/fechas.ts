export const CAMPANA_DESDE = "2026-01-01";

export function hoyLima(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
  }).format(new Date());
}

export type SemanaIso = {
  clave: string;
  anio: number;
  semana: number;
  inicio: string;
  fin: string;
};

function aUTC(fecha: string): Date {
  const [anio = 0, mes = 1, dia = 1] = fecha.split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function iso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function semanaDeFecha(fecha: string): SemanaIso {
  const dia = aUTC(fecha);
  const diaSemana = dia.getUTCDay() || 7;
  const lunes = new Date(dia);
  lunes.setUTCDate(dia.getUTCDate() - (diaSemana - 1));
  const jueves = new Date(lunes);
  jueves.setUTCDate(lunes.getUTCDate() + 3);
  const anio = jueves.getUTCFullYear();
  const inicioAnio = Date.UTC(anio, 0, 1);
  const semana = Math.ceil(
    ((jueves.getTime() - inicioAnio) / 86_400_000 + 1) / 7,
  );
  const domingo = new Date(lunes);
  domingo.setUTCDate(lunes.getUTCDate() + 6);

  return {
    clave: `${anio}-W${String(semana).padStart(2, "0")}`,
    anio,
    semana,
    inicio: iso(lunes),
    fin: iso(domingo),
  };
}

export function semanasEntre(desde: string, hasta: string): SemanaIso[] {
  if (!desde || !hasta) return [];
  const semanas: SemanaIso[] = [];
  let actual = semanaDeFecha(desde);
  const limite = semanaDeFecha(hasta);

  while (actual.inicio <= limite.inicio) {
    semanas.push(actual);
    const siguiente = aUTC(actual.inicio);
    siguiente.setUTCDate(siguiente.getUTCDate() + 7);
    actual = semanaDeFecha(iso(siguiente));
  }

  return semanas;
}
