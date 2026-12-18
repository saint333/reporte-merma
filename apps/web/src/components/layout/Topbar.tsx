import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "primereact/button";
import { Dropdown } from "primereact/dropdown";
import { Menu } from "primereact/menu";
import type { MenuItem } from "primereact/menuitem";
import { useNavigate } from "react-router-dom";

import logo from "../../assets/logo.jpg";
import { cerrarSesion } from "../../lib/api";
import { dateLabel, dateTimeLabel } from "../../lib/formatters";
import { useFiltros } from "../../lib/filters";
import { metaQuery } from "../../lib/queries";
import { leerSesion } from "../../lib/sesion";
import { useTema, type PreferenciaTema } from "../../lib/tema";

const TITULO = import.meta.env.VITE_APP_TITLE ?? "Control de Mermas";

const ETIQUETAS_TEMA: Record<PreferenciaTema, string> = {
  oscuro: "Oscuro",
  claro: "Claro",
  sistema: "Sistema",
};

const ICONOS_TEMA: Record<PreferenciaTema, string> = {
  oscuro: "pi pi-moon",
  claro: "pi pi-sun",
  sistema: "pi pi-desktop",
};

export function Topbar({
  onAbrirMenu,
  menuAbierto,
}: {
  onAbrirMenu: () => void;
  menuAbierto: boolean;
}) {
  const { filtros, aplicarVista } = useFiltros();
  const meta = useQuery(metaQuery);
  const navigate = useNavigate();
  const usuario = leerSesion()?.usuario;
  const menuTema = useRef<Menu>(null);
  const { preferencia, cambiar } = useTema();

  const itemsTema: MenuItem[] = (
    Object.keys(ETIQUETAS_TEMA) as PreferenciaTema[]
  ).map((valor) => ({
    label: ETIQUETAS_TEMA[valor],
    icon: ICONOS_TEMA[valor],
    command: () => cambiar(valor),
    template: (item, opciones) => (
      <button
        type="button"
        className={opciones.className}
        onClick={opciones.onClick}
        role="menuitem"
      >
        <span className={`${item.icon} mr-2 text-xs`} />
        <span className="flex-1 text-left">{item.label}</span>
        {preferencia === valor ? <span className="pi pi-check text-xs" /> : null}
      </button>
    ),
  }));

  function salir() {
    cerrarSesion();
    navigate("/login", { replace: true });
  }

  const vista =
    meta.data?.vistas.find(
      (opcion) =>
        opcion.desde === filtros.desde && opcion.hasta === filtros.hasta,
    )?.id ?? "custom";

  const opciones = [
    ...(vista === "custom"
      ? [{ id: "custom", nombre: "Personalizado" }]
      : []),
    ...(meta.data?.vistas ?? []),
  ];

  return (
    <header className="border-border bg-header/85 sticky top-0 z-20 border-b backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            type="button"
            icon="pi pi-bars"
            text
            rounded
            severity="secondary"
            onClick={onAbrirMenu}
            aria-label="Abrir menú"
            aria-controls="menu-lateral"
            aria-expanded={menuAbierto}
            className="lg:hidden!"
          />

          <img
            src={logo}
            alt="Unifrutti"
            className="size-7 shrink-0 rounded-md bg-white object-contain p-0.5 lg:hidden"
          />
          <div className="min-w-0">
            <p className="text-ink truncate text-[13px] font-semibold tracking-tight lg:hidden">
              {TITULO}
            </p>
            <p className="text-muted hidden text-[10px] font-semibold tracking-[0.16em] uppercase lg:block">
              Reporte gerencial
            </p>
            <p className="text-muted mt-0.5 truncate text-[11px]">
              Lambayeque · Campaña 2026
              {meta.data?.rango.max
                ? ` · Datos hasta ${dateLabel(meta.data.rango.max)}`
                : ""}
              {meta.data?.ultima_carga
                ? ` · Última carga ${dateTimeLabel(
                    meta.data.ultima_carga.creada_en,
                  )}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          icon={ICONOS_TEMA[preferencia]}
          text
          rounded
          severity="secondary"
          onClick={(evento) => menuTema.current?.toggle(evento)}
          aria-label={`Cambiar tema (actual: ${ETIQUETAS_TEMA[preferencia]})`}
          aria-haspopup="true"
          title={`Tema: ${ETIQUETAS_TEMA[preferencia]}`}
        />
        <Menu
          ref={menuTema}
          model={itemsTema}
          popup
          popupAlignment="right"
        />
        <label className="flex shrink-0 items-center gap-2 text-[10px] tracking-[0.08em] text-muted uppercase">
          <span className="hidden sm:block">Corte</span>
          <Dropdown
            value={vista}
            options={opciones}
            optionLabel="nombre"
            optionValue="id"
            onChange={(evento) => {
              const seleccion = meta.data?.vistas.find(
                (opcion) => opcion.id === evento.value,
              );
              if (seleccion) {
                aplicarVista(seleccion.desde, seleccion.hasta);
              }
            }}
            disabled={!meta.data}
            aria-label="Corte"
            className="max-w-[46vw] text-xs sm:max-w-none"
            style={{ minWidth: "10rem" }}
          />
        </label>
        <Button
            type="button"
            icon="pi pi-sign-out"
            text
            rounded
            severity="secondary"
            onClick={salir}
            aria-label={usuario ? `Cerrar sesión de ${usuario}` : "Cerrar sesión"}
            title="Cerrar sesión"
          />
        </div>
      </div>
    </header>
  );
}
