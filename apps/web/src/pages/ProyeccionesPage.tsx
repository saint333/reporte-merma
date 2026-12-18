import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { InputNumber } from "primereact/inputnumber";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";

import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { EscenariosProyeccion } from "../components/proyeccion/EscenariosProyeccion";
import { Dato } from "../components/ui/Dato";
import { dateLabel, money, percent } from "../lib/formatters";
import { useFiltros } from "../lib/filters";
import {
  proyeccionQuery,
  serieSemanalQuery,
  type ParametrosProyeccion,
} from "../lib/queries";

const CLASE_ETIQUETA =
  "text-muted text-[10px] font-medium tracking-[0.12em] uppercase";

export default function ProyeccionesPage() {
  const { filtros } = useFiltros();
  const [metaPct, setMetaPct] = useState<number | null>(null);
  const [semanas, setSemanas] = useState<number | null>(null);
  const [umbral, setUmbral] = useState<number | null>(null);

  const overrides = useMemo<ParametrosProyeccion>(() => {
    const parametros: ParametrosProyeccion = {};
    if (metaPct !== null) parametros.meta_reduccion = metaPct / 100;
    if (semanas !== null) parametros.semanas_restantes = semanas;
    if (umbral !== null) parametros.umbral_atipico = umbral;
    return parametros;
  }, [metaPct, semanas, umbral]);

  const proyeccion = useQuery(proyeccionQuery(filtros, overrides));
  const semanal = useQuery(serieSemanalQuery(filtros));

  const parametros = proyeccion.data?.parametros;
  const hayAjustes = Object.keys(overrides).length > 0;
  const corte =
    filtros.desde || filtros.hasta
      ? [filtros.desde, filtros.hasta]
          .filter((valor): valor is string => Boolean(valor))
          .map(dateLabel)
          .join(" – ")
      : "todo el histórico cargado";

  function restablecer() {
    setMetaPct(null);
    setSemanas(null);
    setUmbral(null);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Estudios"
        titulo="Proyecciones de cierre"
        descripcion={`Escenarios sobre ${corte} con los filtros activos.`}
        acciones={
          parametros ? (
            <Tag
              value={`Meta ${percent(parametros.meta_reduccion, 0)}`}
              severity="info"
              className="tag-app"
            />
          ) : undefined
        }
      />

      <Card
        title="Supuestos del cálculo"
        subTitle="Ajusta los parámetros para simular el cierre; los valores vacíos usan el parámetro vigente."
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Meta de reducción</span>
            <InputNumber
              value={
                metaPct ??
                (parametros ? Math.round(parametros.meta_reduccion * 100) : null)
              }
              onValueChange={(evento) => setMetaPct(evento.value ?? null)}
              suffix="%"
              min={0}
              max={99}
              step={1}
              showButtons
              aria-label="Meta de reducción en porcentaje"
            />
            <span className="text-muted text-[10px]">
              Se aplica solo a la merma controlable.
            </span>
          </label>

          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Semanas restantes</span>
            <InputNumber
              value={semanas ?? parametros?.semanas_restantes ?? null}
              onValueChange={(evento) => setSemanas(evento.value ?? null)}
              min={1}
              max={52}
              showButtons
              aria-label="Semanas restantes de la campaña"
            />
            <span className="text-muted text-[10px]">
              Entre 1 y 52 semanas.
            </span>
          </label>

          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Umbral de semana atípica</span>
            <InputNumber
              value={
                umbral ??
                (semanal.data ? Number(semanal.data.resumen.umbral) : null)
              }
              onValueChange={(evento) => setUmbral(evento.value ?? null)}
              mode="currency"
              currency="USD"
              min={0}
              aria-label="Umbral de semana atípica en dólares"
            />
            <span className="text-muted text-[10px]">
              Las semanas por encima se excluyen del promedio base.
            </span>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted text-[11px]">
            {hayAjustes
              ? "Simulación con supuestos ajustados; no modifica los datos."
              : "Parámetros vigentes del corte."}
          </p>
          <Button
            type="button"
            label="Restablecer"
            icon="pi pi-refresh"
            size="small"
            outlined
            severity="secondary"
            disabled={!hayAjustes}
            onClick={restablecer}
          />
        </div>
      </Card>

      <Card
        title="Escenarios de cierre"
        subTitle="Tendencial, base sin semanas atípicas y meta de reducción"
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
          />
        ) : (
          <>
            <EscenariosProyeccion
              escenarios={proyeccion.data?.escenarios ?? []}
              semanasRestantes={
                proyeccion.data?.parametros.semanas_restantes ?? 6
              }
            />
            <p className="text-muted border-border mt-4 border-t pt-3 text-[11px] leading-relaxed">
              Tendencial usa el promedio global; base usa el promedio sin
              semanas atípicas; meta aplica la reducción objetivo solo a la
              merma controlable.
            </p>
          </>
        )}
      </Card>

      {parametros && (
        <Card
          title="Base del cálculo"
          subTitle="Cómo se construye la tasa semanal proyectada"
        >
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Dato
              etiqueta="Acumulado"
              valor={money(parametros.acumulado)}
              detalle={`${parametros.semanas_observadas} semanas observadas`}
            />
            <Dato
              etiqueta="Promedio global"
              valor={money(parametros.promedio_global)}
              detalle="incluye semanas atípicas"
            />
            <Dato
              etiqueta="Promedio ajustado"
              valor={money(parametros.promedio_ajustado)}
              detalle="sin semanas atípicas"
            />
            <Dato
              etiqueta="Merma controlable"
              valor={percent(Number(parametros.proporcion_controlable), 1)}
              detalle="del costo acumulado"
            />
            <Dato
              etiqueta="Semanas restantes"
              valor={String(parametros.semanas_restantes)}
              detalle="hasta el cierre de campaña"
            />
            <Dato
              etiqueta="Semanas excluidas"
              valor={
                parametros.semanas_excluidas.length
                  ? parametros.semanas_excluidas
                      .map((semana) => `S${semana}`)
                      .join(", ")
                  : "Ninguna"
              }
              detalle="por superar el umbral"
            />
          </div>
          <p className="text-muted border-border mt-4 border-t pt-3 text-[11px] leading-relaxed">
            La proyección usa el rango de fechas y los filtros activos de
            programa, familia, mes y gestión.
            {parametros.semanas_parciales.length > 0 &&
              ` Las semanas parciales (${parametros.semanas_parciales
                .map((semana) => `S${semana}`)
                .join(", ")}) se prorratean a 7 días para calcular los promedios.`}
          </p>
        </Card>
      )}
    </div>
  );
}
