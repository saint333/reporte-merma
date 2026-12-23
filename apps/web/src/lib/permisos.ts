import type { Rol } from "./sesion";

/** Rutas visibles para el rol de solo lectura. */
const RUTAS_LECTURA: RegExp[] = [
  /^\/$/,
  /^\/registros\/?$/,
  /^\/registros\/\d+\/?$/,
  /^\/productos\/\d+\/?$/,
  /^\/reportes\/?$/,
  /^\/resumen-semanal\/?$/,
];

export function puedeVerRuta(rol: Rol, pathname: string): boolean {
  if (rol === "admin") return true;
  return RUTAS_LECTURA.some((patron) => patron.test(pathname));
}

export function puedeEscribirRol(rol: Rol | null): boolean {
  return rol === "admin";
}
