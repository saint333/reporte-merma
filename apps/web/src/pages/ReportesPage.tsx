import { useState } from "react";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Message } from "primereact/message";
import { Tag } from "primereact/tag";

import { PageHeader } from "../components/layout/PageHeader";
import { descargarArchivo } from "../lib/api";
import { paramsFiltros, useFiltros } from "../lib/filters";

const HOJAS = [
  {
    nombre: "Resumen",
    detalle: "Filtros aplicados, periodo e indicadores del rango.",
  },
  {
    nombre: "Periodo",
    detalle: "Costo y eventos por mes con su participación.",
  },
  {
    nombre: "Materiales",
    detalle: "Acumulado por SKU: eventos, cantidad, costo y último evento.",
  },
  {
    nombre: "Criticos",
    detalle: "Materiales clase A del Pareto con su prioridad de acción.",
  },
  { nombre: "Motivos", detalle: "Costo y eventos por motivo del catálogo." },
  {
    nombre: "Familias",
    detalle: "Costo, eventos y pallets equivalentes por familia.",
  },
  {
    nombre: "Programas",
    detalle: "Costo, eventos y pallets equivalentes por programa.",
  },
  {
    nombre: "Gestionabilidad",
    detalle: "Reparto entre merma controlable y no controlable.",
  },
  {
    nombre: "Acciones",
    detalle:
      "Acciones correctivas con responsable, estado y ahorros; registradas a la fecha, no filtradas por el periodo.",
  },
  {
    nombre: "Proyeccion",
    detalle:
      "Parámetros y escenarios de cierre; avisa cuando no hay semanas suficientes.",
  },
];

export default function ReportesPage() {
  const { filtros, hayFiltros } = useFiltros();
  const [descargando, setDescargando] = useState<"excel" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function descargar(formato: "excel" | "pdf") {
    setDescargando(formato);
    setError(null);
    setAviso(null);
    try {
      if (formato === "excel") {
        await descargarArchivo(
          paramsFiltros(filtros),
          `reporte-merma-${filtros.desde}-${filtros.hasta}.xlsx`,
          "/api/v1/reportes.xlsx",
        );
        setAviso("El libro Excel se generó con los filtros aplicados.");
      } else {
        await descargarArchivo(
          paramsFiltros(filtros),
          `reporte-gerencial-mermas-${filtros.desde}-${filtros.hasta}.pdf`,
          "/api/v1/reportes.pdf",
        );
        setAviso("El reporte PDF se generó con los filtros aplicados.");
      }
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "No se pudo generar el reporte.",
      );
    } finally {
      setDescargando(null);
    }
  }

  const dimensiones = [
    filtros.mes && `Mes: ${filtros.mes}`,
    filtros.programa && `Programa: ${filtros.programa}`,
    filtros.familia && `Familia: ${filtros.familia}`,
    filtros.gestion && `Gestionabilidad: ${filtros.gestion}`,
  ].filter((valor): valor is string => Boolean(valor));

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Reportes"
        titulo="Reporte gerencial"
        descripcion="Descarga el reporte gerencial del rango: en Excel con el detalle completo o en PDF con indicadores, gráficos, proyección y recomendaciones, bajo los filtros activos."
        acciones={
          <div className="flex flex-wrap gap-2">
            <Button
              label={descargando === "excel" ? "Generando…" : "Descargar Excel"}
              icon="pi pi-file-excel"
              size="small"
              loading={descargando === "excel"}
              disabled={descargando !== null}
              onClick={() => void descargar("excel")}
            />
            <Button
              label={descargando === "pdf" ? "Generando…" : "Descargar PDF"}
              icon="pi pi-file-pdf"
              size="small"
              severity="danger"
              loading={descargando === "pdf"}
              disabled={descargando !== null}
              onClick={() => void descargar("pdf")}
            />
          </div>
        }
      />

      {aviso && <Message severity="success" text={aviso} />}
      {error && (
        <Message severity="error" text={error} className="w-full justify-start" />
      )}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card
          title="Contenido del libro"
          subTitle="Diez hojas con el corte completo, no el detalle de cada evento"
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {HOJAS.map((hoja) => (
              <li
                key={hoja.nombre}
                className="border-border bg-page/30 rounded-md border p-3"
              >
                <p className="text-ink text-xs font-semibold">{hoja.nombre}</p>
                <p className="text-muted mt-1 text-[11px] leading-relaxed">
                  {hoja.detalle}
                </p>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Filtros aplicados" subTitle="Tomados del encabezado">
          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Periodo</dt>
              <dd className="text-ink font-medium tabular-nums">
                {filtros.desde} → {filtros.hasta}
              </dd>
            </div>
          </dl>

          {dimensiones.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {dimensiones.map((dimension) => (
                <Tag
                  key={dimension}
                  value={dimension}
                  severity="info"
                  className="tag-app"
                />
              ))}
            </div>
          ) : (
            <p className="text-muted mt-3 text-[11px]">
              Sin filtros de dimensión: el libro incluye todo el periodo.
            </p>
          )}

          <p className="text-muted border-border mt-4 border-t pt-3 text-[11px] leading-relaxed">
            {hayFiltros
              ? "Cambia cualquier filtro del encabezado y vuelve a descargar para reflejarlo."
              : "Ajusta el periodo o las dimensiones en el encabezado para acotar el reporte."}
          </p>
          <p className="text-muted mt-2 text-[11px] leading-relaxed">
            Para el detalle evento por evento usa la exportación de Registros.
          </p>
        </Card>
      </div>

      <Card
        title="Contenido del PDF"
        subTitle="Informe listo para presentar a gerencia, con gráficos y recomendaciones"
      >
        <ul className="grid gap-2 text-[11px] leading-relaxed text-muted sm:grid-cols-2">
          <li>Resumen ejecutivo con indicadores y principales hallazgos.</li>
          <li>Evolución mensual del costo con gráfico de barras.</li>
          <li>Pareto de materiales críticos y detalle de la clase A.</li>
          <li>Motivos, familias, programas y gestionabilidad.</li>
          <li>Proyección de cierre con escenarios.</li>
          <li>Acciones correctivas registradas a la fecha (sin filtro de periodo) y recomendaciones.</li>
        </ul>
      </Card>
    </div>
  );
}
