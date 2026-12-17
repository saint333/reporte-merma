import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "primereact/card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Dropdown } from "primereact/dropdown";
import { MultiSelect } from "primereact/multiselect";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";
import { Link } from "react-router-dom";

import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { decimal, integer } from "../lib/formatters";
import { useFiltros } from "../lib/filters";
import { semanasEntre, type SemanaIso } from "../lib/fechas";
import { metaQuery, resumenSemanalQuery } from "../lib/queries";
import type { FilaResumenSemanal } from "../lib/types";

function diaMes(fecha: string): string {
  const [, mes = "01", dia = "01"] = fecha.split("-");
  return `${dia}/${mes}`;
}

function etiquetaSemana(semana: SemanaIso): string {
  return `Semana ${semana.semana} · ${semana.anio} · ${diaMes(semana.inicio)} – ${diaMes(semana.fin)}`;
}

const NOMBRES_DIA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const TODOS_LOS_DIAS = [1, 2, 3, 4, 5, 6, 7];

function opcionesDias(semana: SemanaIso) {
  const [anio = 0, mes = 1, dia = 1] = semana.inicio.split("-").map(Number);
  return NOMBRES_DIA.map((nombre, indice) => {
    const fecha = new Date(Date.UTC(anio, mes - 1, dia + indice));
    const texto = fecha.toISOString().slice(0, 10);
    return {
      value: indice + 1,
      label: `${nombre} ${diaMes(texto)}`,
    };
  });
}

export default function ResumenSemanalPage() {
  const { filtros, aplicarVista } = useFiltros();
  const meta = useQuery(metaQuery);
  const [dias, setDias] = useState<number[]>(TODOS_LOS_DIAS);

  const semanas = useMemo(
    () => semanasEntre(meta.data?.rango.min ?? "", meta.data?.rango.max ?? ""),
    [meta.data?.rango.min, meta.data?.rango.max],
  );

  const semanaActual = useMemo(
    () =>
      semanas.find(
        (semana) =>
          semana.inicio === filtros.desde && semana.fin === filtros.hasta,
      ) ?? null,
    [semanas, filtros.desde, filtros.hasta],
  );

  // Al entrar con un rango largo, la pantalla se ubica en la última semana con datos.
  useEffect(() => {
    if (semanaActual || semanas.length === 0) return;
    const ultima = semanas[semanas.length - 1];
    if (ultima) aplicarVista(ultima.inicio, ultima.fin);
  }, [semanaActual, semanas, aplicarVista]);

  // Al cambiar de semana, el filtro de días vuelve a incluir toda la semana.
  useEffect(() => {
    setDias(TODOS_LOS_DIAS);
  }, [semanaActual?.clave]);

  const todosLosDias = dias.length === TODOS_LOS_DIAS.length;
  const resumen = useQuery({
    ...resumenSemanalQuery(filtros, todosLosDias ? undefined : dias),
    enabled: semanaActual !== null && dias.length > 0,
  });

  const filas = resumen.data?.data ?? [];
  const total = resumen.data?.total;
  const diasOrdenados = semanaActual
    ? opcionesDias(semanaActual)
        .filter((opcion) => dias.includes(opcion.value))
        .map((opcion) => opcion.label)
    : [];
  const opciones = semanas.map((semana) => ({
    value: semana.clave,
    label: etiquetaSemana(semana),
    semana,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Estudios"
        titulo="Resumen semanal"
        descripcion="Cantidad de merma por material en la semana ISO seleccionada, con el total general."
        acciones={
          total ? (
            <>
              <Tag
                value={`${integer(filas.length)} materiales`}
                severity="info"
                className="tag-app"
              />
              <Tag
                value={`Total ${decimal(total.cantidad, 2)}`}
                severity="warning"
                className="tag-app"
              />
            </>
          ) : undefined
        }
      />

      <Card
        title="Semana ISO"
        subTitle="Elige la semana y los días que quieres incluir en el resumen"
      >
        <div className="grid max-w-2xl gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-muted text-[10px] font-medium tracking-[0.12em] uppercase">
              Semana
            </span>
            <Dropdown
              value={semanaActual?.clave ?? null}
              options={opciones}
              optionLabel="label"
              optionValue="value"
              onChange={(evento) => {
                const elegida = opciones.find(
                  (opcion) => opcion.value === evento.value,
                );
                if (elegida) {
                  aplicarVista(elegida.semana.inicio, elegida.semana.fin);
                }
              }}
              disabled={meta.isPending || semanas.length === 0}
              placeholder={
                meta.isPending
                  ? "Cargando semanas…"
                  : "Selecciona una semana"
              }
              aria-label="Semana ISO"
              className="w-full"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-muted text-[10px] font-medium tracking-[0.12em] uppercase">
              Días de la semana
            </span>
            <MultiSelect
              value={dias}
              options={semanaActual ? opcionesDias(semanaActual) : []}
              optionLabel="label"
              optionValue="value"
              onChange={(evento) => setDias(evento.value as number[])}
              disabled={!semanaActual}
              placeholder="Selecciona los días"
              aria-label="Días de la semana"
              display="chip"
              className="w-full"
            />
          </div>
        </div>
      </Card>

      <Card
        title="Resumen a semana"
        subTitle={
          semanaActual
            ? `${etiquetaSemana(semanaActual)}${todosLosDias ? "" : ` · ${diasOrdenados.join(", ")}`} · ${filas.length} materiales`
            : "Cargando la semana seleccionada"
        }
      >
        {!semanaActual || dias.length === 0 ? (
          <p className="text-muted text-sm">
            Selecciona al menos un día de la semana.
          </p>
        ) : resumen.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5].map((indice) => (
              <Skeleton key={indice} className="h-8 w-full" />
            ))}
          </div>
        ) : resumen.error ? (
          <ErrorState
            error={resumen.error}
            onRetry={() => void resumen.refetch()}
            compact
          />
        ) : (
          <>
            <DataTable<FilaResumenSemanal[]>
              value={filas}
              dataKey="codigo"
              size="small"
              stripedRows
              emptyMessage="No hay mermas registradas en la semana seleccionada."
              paginator={filas.length > 50}
              rows={50}
            >
              <Column
                header="Código"
                body={(fila: FilaResumenSemanal) => (
                  <Link
                    to={`/productos/${fila.codigo}`}
                    className="text-cyan font-mono text-xs underline underline-offset-4"
                  >
                    {fila.codigo}
                  </Link>
                )}
                style={{ width: "8rem" }}
              />
              <Column field="descripcion" header="Descripción" />
              <Column field="um" header="UM" style={{ width: "5rem" }} />
              <Column
                header="Cantidad"
                body={(fila: FilaResumenSemanal) => decimal(fila.cantidad, 2)}
                style={{ textAlign: "right" }}
              />
            </DataTable>

            {total && (
              <div className="border-border text-ink mt-3 flex items-center justify-between border-t pt-3 text-xs font-semibold">
                <span>Total general</span>
                <span className="tabular-nums">
                  {decimal(total.cantidad, 2)}
                </span>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
