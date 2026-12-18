import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { ChartCard } from "../components/charts/ChartCard";
import { MonthlyBars } from "../components/charts/MonthlyBars";
import { ParetoCurva } from "../components/charts/ParetoCurva";
import { WeeklyLine } from "../components/charts/WeeklyLine";
import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { ParetoDrawer } from "../components/tables/ParetoDrawer";
import { ParetoTable } from "../components/tables/ParetoTable";
import { EscenariosProyeccion } from "../components/proyeccion/EscenariosProyeccion";
import { Card } from "primereact/card";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";
import { money, percent } from "../lib/formatters";
import { useFiltros } from "../lib/filters";
import {
  paretoQuery,
  proyeccionQuery,
  serieMensualQuery,
  serieSemanalQuery,
} from "../lib/queries";
import type { FilaPareto } from "../lib/types";

export default function AnalisisPage() {
  const { filtros } = useFiltros();
  const [sku, setSku] = useState<FilaPareto | null>(null);

  const proyeccion = useQuery(proyeccionQuery(filtros));
  const pareto = useQuery(paretoQuery(filtros, 500));
  const mensual = useQuery(serieMensualQuery(filtros));
  const semanal = useQuery(serieSemanalQuery(filtros));

  const parametros = proyeccion.data?.parametros;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Estudios"
        titulo="Análisis y proyección"
        descripcion="Escenarios de cierre, tendencia semanal y concentración de la merma en el corte seleccionado"
        acciones={
          <>
            {parametros && (
              <Tag
                value={`Meta de reducción ${percent(parametros.meta_reduccion, 0)}`}
                severity="info"
                className="tag-app"
              />
            )}
            <Link
              to="/proyecciones"
              className="border-border text-ink hover:border-cyan/50 focus-visible:ring-cyan focus-visible:ring-offset-page inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-semibold transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              Ajustar supuestos
            </Link>
          </>
        }
      />

      <Card
        title="Proyección de cierre"
        subTitle="Tres escenarios sobre las semanas restantes de la campaña"
      >
        {proyeccion.isPending ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[0, 1, 2].map((indice) => (
              <Skeleton key={indice} className="h-32 w-full" />
            ))}
          </div>
        ) : proyeccion.error ? (
          <ErrorState
            error={proyeccion.error}
            onRetry={() => void proyeccion.refetch()}
            compact
          />
        ) : (
          <>
            <EscenariosProyeccion
              escenarios={proyeccion.data?.escenarios ?? []}
              semanasRestantes={
                proyeccion.data?.parametros.semanas_restantes ?? 6
              }
            />

            {parametros && (
              <p className="text-muted border-border mt-4 border-t pt-3 text-[11px] leading-relaxed">
                Escenarios: tendencial usa el promedio global; base usa el promedio sin semanas atípicas; meta aplica la reducción objetivo solo a la merma controlable.
              </p>
            )}

            {parametros && (
              <p className="text-muted border-border mt-4 border-t pt-3 text-[11px] leading-relaxed">
                Acumulado {money(parametros.acumulado)} en{" "}
                {parametros.semanas_observadas} semanas · promedio ajustado{" "}
                {money(parametros.promedio_ajustado)} ·{" "}
                {parametros.semanas_restantes} semanas restantes ·{" "}
                {percent(Number(parametros.proporcion_controlable), 1)} del
                costo es controlable · meta de reducción{" "}
                {percent(parametros.meta_reduccion, 0)}
                {parametros.semanas_excluidas.length > 0
                  ? ` · semanas atípicas excluidas: ${parametros.semanas_excluidas
                      .map((semana) => `S${semana}`)
                      .join(", ")}`
                  : ""}
                {parametros.semanas_parciales.length > 0
                  ? ` · semanas parciales prorrateadas: ${parametros.semanas_parciales
                      .map((semana) => `S${semana}`)
                      .join(", ")}`
                  : ""}
                .
              </p>
            )}
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          titulo="Evolución mensual"
          subtitulo="Costo y participación por mes"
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

        <ChartCard
          titulo="Tendencia semanal"
          subtitulo="Promedio ajustado y semanas atípicas"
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
      </div>

      {!pareto.isPending && !pareto.error && (
        <div className="hidden lg:block">
          <ChartCard
            titulo="Curva ABC"
            subtitulo="Costo por SKU y acumulado; la línea roja marca el corte del 80 %"
            altura="alta"
          >
            <ParetoCurva filas={pareto.data?.data ?? []} />
          </ChartCard>
        </div>
      )}

      <Card
        header={
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-ink text-sm font-semibold">
                Pareto completo
              </h2>
              <p className="text-muted mt-1 text-xs leading-relaxed">
                Todas las SKUs con merma en el rango, incluidas las de costo $0 sin valor unitario; haz clic para ver eventos
              </p>
            </div>
            <div className="shrink-0">
              {pareto.data ? (
                <div className="flex gap-1.5">
                  <Tag
                    value={`${pareto.data.resumen.clase_a} A`}
                    severity="danger"
                    className="tag-app"
                  />
                  <Tag
                    value={`${pareto.data.resumen.clase_b} B`}
                    severity="warning"
                    className="tag-app"
                  />
                  <Tag
                    value={`${pareto.data.resumen.clase_c} C`}
                    className="tag-app tag-app-neutral"
                  />
                </div>
              ) : undefined}
            </div>
          </div>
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
        ) : (
          <ParetoTable filas={pareto.data?.data ?? []} onSeleccionar={setSku} />
        )}
      </Card>

      <ParetoDrawer fila={sku} filtros={filtros} onClose={() => setSku(null)} />
    </div>
  );
}
