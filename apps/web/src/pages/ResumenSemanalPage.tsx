import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "primereact/card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Dropdown } from "primereact/dropdown";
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

export default function ResumenSemanalPage() {
  const { filtros, aplicarVista } = useFiltros();
  const meta = useQuery(metaQuery);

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

  const resumen = useQuery({
    ...resumenSemanalQuery(filtros),
    enabled: semanaActual !== null,
  });

  const filas = resumen.data?.data ?? [];
  const total = resumen.data?.total;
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
        subTitle="Elige la semana para ver el resumen por material"
      >
        <div className="max-w-md">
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
        </div>
      </Card>

      <Card
        title="Resumen a semana"
        subTitle={
          semanaActual
            ? `${etiquetaSemana(semanaActual)} · ${filas.length} materiales`
            : "Cargando la semana seleccionada"
        }
      >
        {!semanaActual || resumen.isPending ? (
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
