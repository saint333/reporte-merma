import { describe, expect, it } from "vitest";

import { cargarConfig } from "../src/config.js";

const BASE = {
  DATABASE_URL: "postgresql://merma:merma@localhost:5432/merma_test",
};

const HASH_ADMIN = "scrypt$c2FsLWRlLXBydWViYQ$aGFzaC1hZG1pbg";
const HASH_LECTURA = "scrypt$c2FsLWRlLXBydWViYQ$aGFzaC1sZWN0dXJh";
const SECRETO = "secreto-de-prueba-con-mas-de-32-caracteres";

describe("CORS_ORIGINS", () => {
  it("en desarrollo acepta localhost por defecto", () => {
    expect(cargarConfig({ ...BASE }).corsOrigins).toEqual(["http://localhost:5173"]);
  });

  it("en producción exige CORS_ORIGINS", () => {
    expect(() =>
      cargarConfig({ ...BASE, APP_ENV: "production", CORS_ORIGINS: " " }),
    ).toThrow(/CORS_ORIGINS es obligatoria/);
  });

  it("en producción rechaza localhost", () => {
    expect(() =>
      cargarConfig({
        ...BASE,
        APP_ENV: "production",
        CORS_ORIGINS: "http://localhost:5173",
      }),
    ).toThrow(/https:\/\/ públicos/);
  });

  it("en producción rechaza orígenes que no son https", () => {
    expect(() =>
      cargarConfig({
        ...BASE,
        APP_ENV: "production",
        CORS_ORIGINS: "http://reporte-merma.netlify.app",
      }),
    ).toThrow(/https:\/\/ públicos/);
  });

  it("en producción acepta orígenes https y limpia espacios", () => {
    expect(
      cargarConfig({
        ...BASE,
        APP_ENV: "production",
        CORS_ORIGINS: " https://reporte-merma.netlify.app , https://otro.example.com ",
      }).corsOrigins,
    ).toEqual(["https://reporte-merma.netlify.app", "https://otro.example.com"]);
  });
});

describe("usuarios de sesión", () => {
  it("sin variables de sesión devuelve null", () => {
    expect(cargarConfig({ ...BASE }).sesion).toBeNull();
  });

  it("carga administrador y lectura cuando están completos", () => {
    const sesion = cargarConfig({
      ...BASE,
      ADMIN_USER: "admin",
      ADMIN_PASSWORD_HASH: HASH_ADMIN,
      LECTURA_USER: "lectura",
      LECTURA_PASSWORD_HASH: HASH_LECTURA,
      SESSION_SECRET: SECRETO,
    }).sesion;

    expect(sesion?.secreto).toBe(SECRETO);
    expect(sesion?.usuarios).toEqual([
      { usuario: "admin", passwordHash: HASH_ADMIN, rol: "admin" },
      { usuario: "lectura", passwordHash: HASH_LECTURA, rol: "lectura" },
    ]);
  });

  it("solo con administrador sigue funcionando", () => {
    const sesion = cargarConfig({
      ...BASE,
      ADMIN_USER: "admin",
      ADMIN_PASSWORD_HASH: HASH_ADMIN,
      SESSION_SECRET: SECRETO,
    }).sesion;

    expect(sesion?.usuarios).toHaveLength(1);
    expect(sesion?.usuarios[0]?.rol).toBe("admin");
  });

  it("exige ambos campos de lectura", () => {
    expect(() =>
      cargarConfig({
        ...BASE,
        ADMIN_USER: "admin",
        ADMIN_PASSWORD_HASH: HASH_ADMIN,
        SESSION_SECRET: SECRETO,
        LECTURA_USER: "lectura",
      }),
    ).toThrow(/LECTURA_USER y LECTURA_PASSWORD_HASH deben definirse juntos/);
  });

  it("exige configuración de administrador si hay lectura", () => {
    expect(() =>
      cargarConfig({
        ...BASE,
        LECTURA_USER: "lectura",
        LECTURA_PASSWORD_HASH: HASH_LECTURA,
      }),
    ).toThrow(/ADMIN_USER, ADMIN_PASSWORD_HASH y SESSION_SECRET deben definirse juntos/);
  });

  it("rechaza usuario de lectura igual al administrador", () => {
    expect(() =>
      cargarConfig({
        ...BASE,
        ADMIN_USER: "admin",
        ADMIN_PASSWORD_HASH: HASH_ADMIN,
        LECTURA_USER: "admin",
        LECTURA_PASSWORD_HASH: HASH_LECTURA,
        SESSION_SECRET: SECRETO,
      }),
    ).toThrow(/LECTURA_USER debe ser distinto de ADMIN_USER/);
  });
});
