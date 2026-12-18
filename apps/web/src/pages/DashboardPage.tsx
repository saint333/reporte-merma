import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { FamiliaDonut } from "../components/charts/FamiliaDonut";
import { ChartCard } from "../components/charts/ChartCard";
import { MonthlyBars } from "../components/charts/MonthlyBars";
import { MotivoBars } from "../components/charts/MotivoBars";
import { ProgramaBars } from "../components/charts/ProgramaBars";
import { WeeklyLine } from "../components/charts/WeeklyLine";
import { AlertList } from "../components/feedback/AlertList";
import { ColdStartNotice } from "../components/feedback/ColdStartNotice";
import { EmptyState } from "../components/feedback/EmptyState";
import { ErrorState } from "../components/feedback/ErrorState";
import { KpiStrip } from "../components/kpi/KpiStrip";
import { PageHeader } from "../components/layout/PageHeader";
import { GestionMatrix } from "../components/tables/GestionMatrix";
import { ParetoDrawer } from "../components/tables/ParetoDrawer";
import { ParetoTable } from "../components/tables/ParetoTable";
import { SectionCard } from "../components/layout/SectionCard";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";
import { dateLabel, integer, money, percent } from "../lib/formatters";
import { useFiltros } from "../lib/filters";
import {
  alertasQuery,
  corteQuery,
  kpisQuery,
  paretoQuery,
  proyeccionQuery,
  serieMensualQuery,
  serieSemanalQuery,
} from "../lib/queries";
import type { FilaPareto } from "../lib/types";

export default function DashboardPage() {
  const { filtros, limpiar } = useFiltros();
  const navegar = useNavigate();
  const [sku, setSku] = useState<FilaPareto | null>(null);

  function verDetalle(dimension: "programa" | "familia", clave: string) {
    const params = new URLSearchParams({
      desde: filtros.desde,
      hasta: filtros.hasta,
      [dimension]: clave,
    });
    void navegar(`/registros?${params.toString()}`);
  }

  const kpis = useQuery(kpisQuery(filtros));
  const proyeccion = useQuery(proyeccionQuery(filtros));
  const mensual = useQuery(serieMensualQuery(filtros));
  const semanal = useQuery(serieSemanalQuery(filtros));
  const motivos = useQuery(corteQuery("motivos", filtros));
  const familias = useQuery(corteQuery("familias", filtros));
  const programas = useQuery(corteQuery("programas", filtros));
  const gestion = useQuery(corteQuery("gestion", filtros));
  const porAuditar = gestion.data?.data.find(
    (fila) => fila.clave === "Por Auditar",
  );
  const areas = useQuery(corteQuery("areas", filtros));
  const pareto = useQuery(paretoQuery(filtros));
  const alertas = useQuery(alertasQuery(filtros));

  const vacio = kpis.data?.eventos === 0;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="General"
        titulo="Panel gerencial"
        descripcion={`Corte ${dateLabel(filtros.desde)} — ${dateLabel(filtros.hasta)} · merma de materiales, control y proyección`}
        acciones={
          kpis.data ? (
            <Tag
              value={`${integer(kpis.data.eventos)} eventos en el corte`}
              severity="info"
              className="tag-app"
            />
          ) : undefined
        }
      />

      {kpis.isPending && kpis.failureCount > 0 && <ColdStartNotice />}

      <KpiStrip
        kpis={kpis.data}
        proyeccion={proyeccion.data}
        serieMensual={mensual.data?.data}
        cargando={kpis.isPending}
        error={kpis.error}
        onRetry={() => void kpis.refetch()}
      />

      {vacio ? (
        <EmptyState
          mensaje="No hay registros para estos filtros."
          onClear={limpiar}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <ChartCard
              titulo="Evolución mensual"
              subtitulo="Costo de merma por mes del rango seleccionado"
              className="xl:col-span-8"
            >
              {mensual.isPending ? (
                <Skeleton className="h-full w-full" />
              ) : mensual.error ? (
                <ErrorState
                  error={mensual.error}
                  onRetry={() => void mensual.refetch()}
                  compact
                />
              ) : (
                <MonthlyBars filas={mensual.data?.data ?? []} />
              )}
            </ChartCard>

            <SectionCard
              titulo="Alertas de calidad"
              subtitulo="Prioriza lo que requiere acción esta semana"
              className="xl:col-span-4"
              accion={
                alertas.data ? (
                  <Tag
                    value={`${alertas.data.length} activas`}
                    severity="warning"
                    className="tag-app"
                  />
                ) : undefined
              }
            >
              {/* En xl, la lista no puede superar el alto del gráfico de la misma fila (300 px). */}
              {porAuditar && porAuditar.eventos > 0 && (
                <div className="border-border bg-header/40 mb-3 rounded-md border p-3">
                  <p className="text-ink text-xs font-semibold">
                    Pendientes por auditar
                  </p>
                  <p className="text-muted mt-1 text-[11px]">
                    {integer(porAuditar.eventos)} eventos ·{" "}
                    {money(porAuditar.costo)} en gestión Por Auditar
                  </p>
                </div>
              )}
              <div className="xl:max-h-[300px] xl:overflow-y-auto xl:pr-1">
                <AlertList
                  alertas={alertas.data}
                  filtros={filtros}
                  cargando={alertas.isPending}
                  error={alertas.error}
                  failureCount={alertas.failureCount}
                  onRetry={() => void alertas.refetch()}
                />
              </div>
            </SectionCard>
          </div>

          <ChartCard
            titulo="Tendencia semanal"
            subtitulo={
              semanal.data
                ? `Promedio ajustado ${semanal.data.resumen.promedio_ajustado} · umbral ${semanal.data.resumen.umbral}`
                : "Costo por semana ISO, promedio ajustado y semanas atípicas"
            }
            altura="alta"
          >
            {semanal.isPending ? (
              <Skeleton className="h-full w-full" />
            ) : semanal.error ? (
              <ErrorState
                error={semanal.error}
                onRetry={() => void semanal.refetch()}
                compact
              />
            ) : (
              <WeeklyLine
                filas={semanal.data?.data ?? []}
                resumen={
                  semanal.data?.resumen ?? {
                    semanas: 0,
                    promedio: "0",
                    promedio_ajustado: "0",
                    umbral: "0",
                  }
                }
              />
            )}
          </ChartCard>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ChartCard
              titulo="Merma por motivo"
              subtitulo="Top motivos, color según gestionabilidad"
              altura="alta"
            >
              {motivos.isPending ? (
                <Skeleton className="h-full w-full" />
              ) : motivos.error ? (
                <ErrorState
                  error={motivos.error}
                  onRetry={() => void motivos.refetch()}
                  compact
                />
              ) : (
                <MotivoBars filas={motivos.data?.data ?? []} />
              )}
            </ChartCard>

            <ChartCard
              titulo="Concentración por familia"
              subtitulo="Participación del costo total del corte · clic para ver el detalle"
              altura="alta"
            >
              {familias.isPending ? (
                <Skeleton className="h-full w-full" />
              ) : familias.error ? (
                <ErrorState
                  error={familias.error}
                  onRetry={() => void familias.refetch()}
                  compact
                />
              ) : (
                <FamiliaDonut
                  filas={familias.data?.data ?? []}
                  total={familias.data?.total.costo ?? "0"}
                  onSeleccionar={(clave) => verDetalle("familia", clave)}
                />
              )}
            </ChartCard>

                          <ChartCard
                titulo="Impacto por programa"
                subtitulo="Costo y peso relativo de cada programa · clic para ver el detalle"
                altura="alta"
              >
              {programas.isPending ? (
                <Skeleton className="h-full w-full" />
              ) : programas.error ? (
                <ErrorState
                  error={programas.error}
                  onRetry={() => void programas.refetch()}
                  compact
                />
              ) : (
                <ProgramaBars
                  filas={programas.data?.data ?? []}
                  onSeleccionar={(clave) => verDetalle("programa", clave)}
                />
              )}
            </ChartCard>

            <ChartCard
              titulo="Impacto por área responsable"
              subtitulo="Cada área con el costo que depende de su gestión"
              altura="alta"
            >
              {areas.isPending ? (
                <Skeleton className="h-full w-full" />
              ) : areas.error ? (
                <ErrorState
                  error={areas.error}
                  onRetry={() => void areas.refetch()}
                  compact
                />
              ) : (
                <ProgramaBars
                  filas={areas.data?.data ?? []}
                  etiqueta="área"
                  anchoEtiquetas={150}
                />
              )}
            </ChartCard>
          </div>

          <SectionCard
            titulo="Pareto de SKUs"
            subtitulo="Selecciona una fila para ver sus eventos; incluye SKUs con eventos de costo $0"
            accion={
              pareto.data ? (
                <div className="flex gap-1.5">
                  <Tag
                    value={`${pareto.data.resumen.skus} SKUs`}
                    severity="info"
                    className="tag-app"
                  />
                  <Tag
                    value={`${pareto.data.resumen.clase_a} A`}
                    severity="danger"
                    className="tag-app"
                  />
                </div>
              ) : undefined
            }
          >
            {pareto.isPending ? (
              <div className="space-y-2">
                {[0, 1, 2, 3, 4, 5].map((indice) => (
                  <Skeleton key={indice} className="h-9 w-full" />
                ))}
              </div>
            ) : pareto.error ? (
              <ErrorState
                error={pareto.error}
                onRetry={() => void pareto.refetch()}
                compact
              />
            ) : !pareto.data?.data.length ? (
              <EmptyState mensaje="No hay SKUs con merma en este rango." />
            ) : (
              <>
                <div className="text-muted mb-3 text-[11px]">
                  Top 15 acumula{" "}
                  <span className="text-ink font-semibold">
                    {pareto.data.resumen.participacion_top
                      ? percent(
                          Number(pareto.data.resumen.participacion_top),
                          2,
                        )
                      : "—"}
                  </span>{" "}
                  del costo · {money(pareto.data.resumen.costo_top)} en valor
                </div>
                <ParetoTable
                  filas={pareto.data.data}
                  onSeleccionar={setSku}
                />
              </>
            )}
          </SectionCard>

          <SectionCard
            titulo="Matriz de gestionabilidad"
            subtitulo="Qué se puede controlar y qué decisión tomar"
          >
            {gestion.isPending ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((indice) => (
                  <Skeleton key={indice} className="h-10 w-full" />
                ))}
              </div>
            ) : gestion.error ? (
              <ErrorState
                error={gestion.error}
                onRetry={() => void gestion.refetch()}
                compact
              />
            ) : (
              <GestionMatrix filas={gestion.data?.data ?? []} />
            )}
          </SectionCard>
        </>
      )}

      <ParetoDrawer fila={sku} filtros={filtros} onClose={() => setSku(null)} />
    </div>
  );
}
