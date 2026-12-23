const CLAVE_SESION = "merma.sesion";

export type Rol = "admin" | "lectura";

export type Sesion = {
  token: string;
  usuario: string;
  rol: Rol;
  expira: string;
};

function esRol(valor: unknown): valor is Rol {
  return valor === "admin" || valor === "lectura";
}

export function leerSesion(): Sesion | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_SESION);
    if (!crudo) return null;
    const sesion = JSON.parse(crudo) as Partial<Sesion>;
    if (
      typeof sesion.token !== "string" ||
      typeof sesion.usuario !== "string" ||
      !esRol(sesion.rol) ||
      typeof sesion.expira !== "string"
    ) {
      borrarSesion();
      return null;
    }
    if (new Date(sesion.expira).getTime() <= Date.now()) {
      borrarSesion();
      return null;
    }
    return sesion as Sesion;
  } catch {
    return null;
  }
}

export function guardarSesion(sesion: Sesion): void {
  try {
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
  } catch {
    // Sin almacenamiento disponible: la sesión dura lo que la pestaña en memoria.
  }
}

export function borrarSesion(): void {
  try {
    sessionStorage.removeItem(CLAVE_SESION);
  } catch {
    // Sin almacenamiento disponible: nada que limpiar.
  }
}

export function tokenSesion(): string | null {
  return leerSesion()?.token ?? null;
}

export function rolSesion(): Rol | null {
  return leerSesion()?.rol ?? null;
}

export function puedeEscribir(): boolean {
  return rolSesion() === "admin";
}
