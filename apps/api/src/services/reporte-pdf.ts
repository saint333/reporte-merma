import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Decimal } from "decimal.js";
import PDFDocument from "pdfkit";
import type { Pool } from "pg";

import { filtrosMeta, type Filtros } from "../http/filtros.js";
import {
  NOTA_ACCIONES,
  recolectarReporte,
  type DatosReporte,
} from "./reportes.js";

const MARGEN = 42;
const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const ANCHO = ANCHO_PAGINA - MARGEN * 2;
const LIMITE_INFERIOR = ALTO_PAGINA - 64;
const Y_INICIO = 66;

const COLOR = {
  tinta: "#0F172A",
  gris: "#64748B",
  linea: "#CBD5E1",
  fondo: "#F1F5F9",
  fondoAlt: "#F8FAFC",
  azul: "#1D4ED8",
  azulClaro: "#DBEAFE",
  rojo: "#D90429",
  verde: "#15803D",
  ambar: "#B45309",
  blanco: "#FFFFFF",
} as const;

const DINERO = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const DINERO_EXACTO = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});
const ENTERO = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const DECIMAL = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const MESES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "set",
  "oct",
  "nov",
  "dic",
];

function n(valor: string | number | null | undefined): number {
  if (valor === null || valor === undefined || valor === "") return 0;
  const convertido = Number(valor);
  return Number.isFinite(convertido) ? convertido : 0;
}

function dinero(valor: string | number | null | undefined): string {
  return DINERO.format(n(valor));
}

function dineroCompacto(valor: number): string {
  const abs = Math.abs(valor);
  if (abs >= 1_000_000) return `$${(valor / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) {
    return `$${(valor / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  }
  return `$${valor.toFixed(0)}`;
}

function entero(valor: number): string {
  return ENTERO.format(valor);
}

function decimal(valor: string | number | null | undefined): string {
  return DECIMAL.format(n(valor));
}

function porcentaje(valor: number): string {
  return `${(valor * 100).toFixed(1)}%`;
}

function porcentajeExacto(valor: number): string {
  return `${(valor * 100).toFixed(2)}%`;
}

export function textoResumenPareto(
  resumen: DatosReporte["pareto"]["resumen"],
): string {
  return `El análisis Pareto identifica ${entero(resumen.skus)} materiales con merma en el periodo. La clase A agrupa ${entero(resumen.clase_a)} materiales críticos que concentran ${porcentajeExacto(n(resumen.participacion_clase_a))} del costo total (${DINERO_EXACTO.format(n(resumen.costo_clase_a))}).`;
}

function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [anio, mes, dia] = iso.split("-");
  return dia && mes && anio ? `${dia}/${mes}/${anio}` : iso;
}

function mesCorto(mes: string): string {
  const [anio, numero] = mes.split("-");
  const indice = Number(numero) - 1;
  if (!anio || indice < 0 || indice > 11) return mes;
  return `${MESES[indice]}-${anio.slice(2)}`;
}

function fechaHoraLima(fecha: Date): string {
  return new Intl.DateTimeFormat("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Lima",
  }).format(fecha);
}

function hoyLima(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
  }).format(new Date());
}

function cargarLogo(): Buffer | null {
  try {
    return readFileSync(
      fileURLToPath(new URL("../../assets/logo.jpg", import.meta.url)),
    );
  } catch {
    return null;
  }
}

type Ctx = {
  doc: PDFKit.PDFDocument;
  y: number;
  logo: Buffer | null;
  filtros: Filtros;
  generado: Date;
};

function cabecera(ctx: Ctx): void {
  const { doc } = ctx;
  const xTexto = MARGEN + (ctx.logo ? 30 : 0);
  if (ctx.logo) doc.image(ctx.logo, MARGEN, 21, { height: 22 });
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLOR.tinta)
    .text("UNIFRUTTI · CONTROL DE MERMAS", xTexto, 28, { lineBreak: false });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(COLOR.gris)
    .text(
      `Reporte gerencial · ${fechaCorta(ctx.filtros.desde)} al ${fechaCorta(ctx.filtros.hasta)}`,
      MARGEN,
      28,
      { width: ANCHO, align: "right", lineBreak: false },
    );
  doc
    .moveTo(MARGEN, 48)
    .lineTo(MARGEN + ANCHO, 48)
    .strokeColor(COLOR.linea)
    .lineWidth(0.6)
    .stroke();
}

function nuevaPagina(ctx: Ctx): void {
  ctx.doc.addPage();
  cabecera(ctx);
  ctx.y = Y_INICIO;
}

function espacio(ctx: Ctx, alto: number): void {
  if (ctx.y + alto > LIMITE_INFERIOR) nuevaPagina(ctx);
}

function tituloSeccion(ctx: Ctx, numero: number, titulo: string): void {
  espacio(ctx, 70);
  ctx.y += 6;
  ctx.doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor(COLOR.tinta)
    .text(`${numero}. ${titulo}`, MARGEN, ctx.y, { width: ANCHO });
  ctx.y += 17;
  ctx.doc
    .moveTo(MARGEN, ctx.y)
    .lineTo(MARGEN + ANCHO, ctx.y)
    .strokeColor(COLOR.rojo)
    .lineWidth(1.2)
    .stroke();
  ctx.y += 9;
}

function subtitulo(ctx: Ctx, texto: string): void {
  espacio(ctx, 64);
  ctx.doc
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .fillColor(COLOR.tinta)
    .text(texto, MARGEN, ctx.y, { width: ANCHO });
  ctx.y += 15;
}

function parrafo(ctx: Ctx, texto: string): void {
  const doc = ctx.doc;
  doc.font("Helvetica").fontSize(9);
  const alto = doc.heightOfString(texto, { width: ANCHO, lineGap: 2 });
  espacio(ctx, alto + 6);
  doc.fillColor(COLOR.tinta).text(texto, MARGEN, ctx.y, {
    width: ANCHO,
    lineGap: 2,
  });
  ctx.y += alto + 7;
}

function vineta(ctx: Ctx, texto: string, titulo?: string): void {
  const doc = ctx.doc;
  const anchoTexto = ANCHO - 12;
  const completo = titulo ? `${titulo} ${texto}` : texto;
  doc.font("Helvetica").fontSize(9);
  const alto = doc.heightOfString(completo, { width: anchoTexto, lineGap: 2 });
  espacio(ctx, alto + 5);
  doc.circle(MARGEN + 3, ctx.y + 4.5, 1.6).fill(COLOR.rojo);
  if (titulo) {
    doc
      .font("Helvetica-Bold")
      .fillColor(COLOR.tinta)
      .text(titulo, MARGEN + 12, ctx.y, {
        width: anchoTexto,
        lineGap: 2,
        continued: true,
      });
    doc.font("Helvetica").text(` ${texto}`, { width: anchoTexto, lineGap: 2 });
  } else {
    doc
      .font("Helvetica")
      .fillColor(COLOR.tinta)
      .text(texto, MARGEN + 12, ctx.y, { width: anchoTexto, lineGap: 2 });
  }
  ctx.y += alto + 5;
}

function nota(ctx: Ctx, texto: string): void {
  const doc = ctx.doc;
  doc.font("Helvetica-Oblique").fontSize(7.5);
  const alto = doc.heightOfString(texto, { width: ANCHO, lineGap: 1.5 });
  espacio(ctx, alto + 4);
  doc.fillColor(COLOR.gris).text(texto, MARGEN, ctx.y, {
    width: ANCHO,
    lineGap: 1.5,
  });
  ctx.y += alto + 5;
}

type Tarjeta = { etiqueta: string; valor: string; detalle?: string };

function tarjetas(ctx: Ctx, items: Tarjeta[]): void {
  const doc = ctx.doc;
  const gap = 8;
  const columnas = 4;
  const ancho = (ANCHO - gap * (columnas - 1)) / columnas;
  const alto = 50;

  for (let i = 0; i < items.length; i += columnas) {
    espacio(ctx, alto + gap);
    const fila = items.slice(i, i + columnas);
    fila.forEach((item, indice) => {
      const x = MARGEN + indice * (ancho + gap);
      doc.roundedRect(x, ctx.y, ancho, alto, 5).fill(COLOR.fondo);
      doc.rect(x, ctx.y, 2.5, alto).fill(COLOR.rojo);
      doc
        .font("Helvetica")
        .fontSize(6.5)
        .fillColor(COLOR.gris)
        .text(item.etiqueta.toUpperCase(), x + 9, ctx.y + 7, {
          width: ancho - 14,
          lineBreak: false,
        });
      doc
        .font("Helvetica-Bold")
        .fontSize(11.5)
        .fillColor(COLOR.tinta)
        .text(item.valor, x + 9, ctx.y + 18, {
          width: ancho - 14,
          lineBreak: false,
        });
      if (item.detalle) {
        doc
          .font("Helvetica")
          .fontSize(6.5)
          .fillColor(COLOR.gris)
          .text(item.detalle, x + 9, ctx.y + 35, {
            width: ancho - 14,
            lineBreak: false,
          });
      }
    });
    ctx.y += alto + gap;
  }
  ctx.y += 2;
}

type Celda = string | { texto: string; color?: string; bold?: boolean };
type ColumnaTabla = {
  titulo: string;
  ancho: number;
  alinear?: "left" | "right" | "center";
};

function textoCelda(celda: Celda): {
  texto: string;
  color?: string;
  bold?: boolean;
} {
  return typeof celda === "string" ? { texto: celda } : celda;
}

function tabla(
  ctx: Ctx,
  columnas: ColumnaTabla[],
  filas: Celda[][],
  opciones?: { total?: Celda[]; tamano?: number },
): void {
  const doc = ctx.doc;
  const tamano = opciones?.tamano ?? 7.5;
  const pad = 4;
  const suma = columnas.reduce((acumulado, columna) => acumulado + columna.ancho, 0);
  const factor = ANCHO / suma;
  const anchos = columnas.map((columna) => columna.ancho * factor);
  const altoCabecera = 18;

  function dibujarCabecera(): void {
    doc.rect(MARGEN, ctx.y, ANCHO, altoCabecera).fill(COLOR.tinta);
    let x = MARGEN;
    columnas.forEach((columna, indice) => {
      const ancho = anchos[indice] ?? 0;
      doc
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .fillColor(COLOR.blanco)
        .text(columna.titulo, x + pad, ctx.y + 5.5, {
          width: ancho - pad * 2,
          align: columna.alinear ?? "left",
          lineBreak: false,
        });
      x += ancho;
    });
    ctx.y += altoCabecera;
  }

  function dibujarFila(
    celdas: Celda[],
    estilo: { fondo?: string; negrita?: boolean; bordeSuperior?: boolean },
  ): void {
    doc.font(estilo.negrita ? "Helvetica-Bold" : "Helvetica").fontSize(tamano);
    let alto = 14;
    celdas.forEach((celda, indice) => {
      const ancho = anchos[indice] ?? 0;
      const { texto } = textoCelda(celda);
      const altoCelda = doc.heightOfString(texto, {
        width: ancho - pad * 2,
        lineGap: 1,
      });
      alto = Math.max(alto, altoCelda + pad * 2);
    });

    if (ctx.y + alto > LIMITE_INFERIOR) {
      nuevaPagina(ctx);
      dibujarCabecera();
    }

    if (estilo.fondo) {
      doc.rect(MARGEN, ctx.y, ANCHO, alto).fill(estilo.fondo);
    }
    if (estilo.bordeSuperior) {
      doc
        .moveTo(MARGEN, ctx.y)
        .lineTo(MARGEN + ANCHO, ctx.y)
        .strokeColor(COLOR.linea)
        .lineWidth(0.6)
        .stroke();
    }

    let x = MARGEN;
    celdas.forEach((celda, indice) => {
      const ancho = anchos[indice] ?? 0;
      const columna = columnas[indice];
      const { texto, color, bold } = textoCelda(celda);
      doc
        .font(bold || estilo.negrita ? "Helvetica-Bold" : "Helvetica")
        .fontSize(tamano)
        .fillColor(color ?? COLOR.tinta)
        .text(texto, x + pad, ctx.y + pad, {
          width: ancho - pad * 2,
          align: columna?.alinear ?? "left",
          lineGap: 1,
        });
      x += ancho;
    });
    ctx.y += alto;
  }

  espacio(ctx, altoCabecera + 20);
  dibujarCabecera();
  filas.forEach((fila, indice) => {
    dibujarFila(fila, {
      fondo: indice % 2 === 1 ? COLOR.fondoAlt : undefined,
    });
  });
  if (opciones?.total) {
    dibujarFila(opciones.total, { negrita: true, bordeSuperior: true });
  }
  ctx.y += 8;
}

function graficoBarrasVerticales(
  ctx: Ctx,
  datos: { etiqueta: string; valor: number }[],
  opciones?: { alto?: number; color?: string },
): void {
  if (datos.length === 0) return;
  const doc = ctx.doc;
  const alto = opciones?.alto ?? 150;
  const color = opciones?.color ?? COLOR.azul;
  espacio(ctx, alto + 12);

  const margenIzq = 46;
  const margenDer = 6;
  const margenSup = 14;
  const margenInf = 18;
  const anchoGrafico = ANCHO - margenIzq - margenDer;
  const altoGrafico = alto - margenSup - margenInf;
  const yBase = ctx.y + margenSup + altoGrafico;
  const maximo = Math.max(...datos.map((dato) => dato.valor), 1);

  doc.font("Helvetica").fontSize(6.5);
  for (let paso = 0; paso <= 4; paso += 1) {
    const y = yBase - (altoGrafico * paso) / 4;
    doc
      .moveTo(MARGEN + margenIzq, y)
      .lineTo(MARGEN + ANCHO - margenDer, y)
      .strokeColor(paso === 0 ? COLOR.linea : COLOR.fondo)
      .lineWidth(0.6)
      .stroke();
    doc
      .fillColor(COLOR.gris)
      .text(dineroCompacto((maximo * paso) / 4), MARGEN, y - 3.5, {
        width: margenIzq - 6,
        align: "right",
        lineBreak: false,
      });
  }

  const slot = anchoGrafico / datos.length;
  const anchoBarra = Math.min(36, slot * 0.62);
  datos.forEach((dato, indice) => {
    const x = MARGEN + margenIzq + slot * indice + (slot - anchoBarra) / 2;
    const altura = (dato.valor / maximo) * altoGrafico;
    if (altura > 0) {
      doc.rect(x, yBase - altura, anchoBarra, altura).fill(color);
    }
    if (slot >= 24) {
      doc
        .font("Helvetica")
        .fontSize(5.8)
        .fillColor(COLOR.gris)
        .text(dineroCompacto(dato.valor), x - 8, yBase - altura - 8, {
          width: anchoBarra + 16,
          align: "center",
          lineBreak: false,
        });
    }
    doc
      .font("Helvetica")
      .fontSize(6.5)
      .fillColor(COLOR.tinta)
      .text(dato.etiqueta, x - 10, yBase + 4, {
        width: anchoBarra + 20,
        align: "center",
        lineBreak: false,
      });
  });

  ctx.y += alto + 6;
}

function recortar(
  doc: PDFKit.PDFDocument,
  texto: string,
  ancho: number,
): string {
  if (doc.widthOfString(texto) <= ancho) return texto;
  let corte = texto;
  while (corte.length > 1 && doc.widthOfString(`${corte}...`) > ancho) {
    corte = corte.slice(0, -1);
  }
  return `${corte}...`;
}

function graficoBarrasHorizontales(
  ctx: Ctx,
  datos: { etiqueta: string; valor: number }[],
  opciones?: { color?: string },
): void {
  if (datos.length === 0) return;
  const doc = ctx.doc;
  const color = opciones?.color ?? COLOR.rojo;
  const altoFila = 15;
  const anchoEtiqueta = 150;
  const anchoValor = 78;
  const anchoBarra = ANCHO - anchoEtiqueta - anchoValor - 10;
  const altoTotal = datos.length * altoFila + 4;
  espacio(ctx, altoTotal);

  const maximo = Math.max(...datos.map((dato) => dato.valor), 1);
  datos.forEach((dato, indice) => {
    const y = ctx.y + indice * altoFila;
    doc.font("Helvetica").fontSize(7);
    doc
      .fillColor(COLOR.tinta)
      .text(recortar(doc, dato.etiqueta, anchoEtiqueta - 6), MARGEN, y + 3, {
        width: anchoEtiqueta - 6,
        align: "right",
        lineBreak: false,
      });
    const xBarra = MARGEN + anchoEtiqueta;
    doc.rect(xBarra, y + 3, anchoBarra, 8).fill(COLOR.fondo);
    const ancho = (dato.valor / maximo) * anchoBarra;
    if (ancho > 0) doc.rect(xBarra, y + 3, ancho, 8).fill(color);
    doc
      .font("Helvetica-Bold")
      .fontSize(7)
      .fillColor(COLOR.tinta)
      .text(dinero(dato.valor), xBarra + anchoBarra + 6, y + 3, {
        width: anchoValor - 6,
        align: "right",
        lineBreak: false,
      });
  });
  ctx.y += altoTotal + 6;
}

function graficoPareto(
  ctx: Ctx,
  datos: { etiqueta: string; valor: number; acumulado: number }[],
): void {
  if (datos.length === 0) return;
  const doc = ctx.doc;
  const alto = 165;
  espacio(ctx, alto + 12);

  const margenIzq = 46;
  const margenDer = 34;
  const margenSup = 14;
  const margenInf = 18;
  const anchoGrafico = ANCHO - margenIzq - margenDer;
  const altoGrafico = alto - margenSup - margenInf;
  const yBase = ctx.y + margenSup + altoGrafico;
  const maximo = Math.max(...datos.map((dato) => dato.valor), 1);

  doc.font("Helvetica").fontSize(6.5);
  for (let paso = 0; paso <= 4; paso += 1) {
    const y = yBase - (altoGrafico * paso) / 4;
    doc
      .moveTo(MARGEN + margenIzq, y)
      .lineTo(MARGEN + ANCHO - margenDer, y)
      .strokeColor(paso === 0 ? COLOR.linea : COLOR.fondo)
      .lineWidth(0.6)
      .stroke();
    doc
      .fillColor(COLOR.gris)
      .text(dineroCompacto((maximo * paso) / 4), MARGEN, y - 3.5, {
        width: margenIzq - 6,
        align: "right",
        lineBreak: false,
      });
    doc
      .fillColor(COLOR.rojo)
      .text(`${paso * 25}%`, MARGEN + ANCHO - margenDer + 4, y - 3.5, {
        width: margenDer - 6,
        align: "left",
        lineBreak: false,
      });
  }

  const slot = anchoGrafico / datos.length;
  const anchoBarra = Math.min(30, slot * 0.6);
  const puntos: { x: number; y: number }[] = [];

  datos.forEach((dato, indice) => {
    const centro = MARGEN + margenIzq + slot * indice + slot / 2;
    const x = centro - anchoBarra / 2;
    const altura = (dato.valor / maximo) * altoGrafico;
    if (altura > 0) doc.rect(x, yBase - altura, anchoBarra, altura).fill(COLOR.azul);
    doc
      .font("Helvetica")
      .fontSize(6)
      .fillColor(COLOR.tinta)
      .text(dato.etiqueta, centro - 18, yBase + 4, {
        width: 36,
        align: "center",
        lineBreak: false,
      });
    puntos.push({
      x: centro,
      y: yBase - Math.min(1, dato.acumulado) * altoGrafico,
    });
  });

  doc.strokeColor(COLOR.rojo).lineWidth(1.2);
  puntos.forEach((punto, indice) => {
    if (indice === 0) doc.moveTo(punto.x, punto.y);
    else doc.lineTo(punto.x, punto.y);
  });
  doc.stroke();
  puntos.forEach((punto) => {
    doc.circle(punto.x, punto.y, 2).fill(COLOR.rojo);
  });

  ctx.y += alto + 6;
}

function barraApilada(
  ctx: Ctx,
  segmentos: { etiqueta: string; valor: number; color: string }[],
): void {
  const doc = ctx.doc;
  const total = segmentos.reduce((acumulado, segmento) => acumulado + segmento.valor, 0);
  espacio(ctx, 44);
  const alto = 18;
  let x = MARGEN;
  if (total > 0) {
    segmentos.forEach((segmento) => {
      const ancho = (segmento.valor / total) * ANCHO;
      if (ancho <= 0) return;
      doc.rect(x, ctx.y, ancho, alto).fill(segmento.color);
      const texto = `${porcentaje(segmento.valor / total)}`;
      doc.font("Helvetica-Bold").fontSize(7.5);
      if (doc.widthOfString(texto) + 8 < ancho) {
        doc.fillColor(COLOR.blanco).text(texto, x, ctx.y + 5.5, {
          width: ancho,
          align: "center",
          lineBreak: false,
        });
      }
      x += ancho;
    });
  } else {
    doc.rect(x, ctx.y, ANCHO, alto).fill(COLOR.fondo);
  }
  ctx.y += alto + 8;

  let xLeyenda = MARGEN;
  segmentos.forEach((segmento) => {
    doc.rect(xLeyenda, ctx.y + 1, 8, 8).fill(segmento.color);
    const texto = `${segmento.etiqueta} · ${dinero(segmento.valor)}`;
    doc.font("Helvetica").fontSize(7.5).fillColor(COLOR.tinta);
    const ancho = doc.widthOfString(texto);
    doc.text(texto, xLeyenda + 12, ctx.y, { lineBreak: false });
    xLeyenda += 12 + ancho + 16;
  });
  ctx.y += 18;
}

function construirNarrativa(
  datos: DatosReporte,
  filtros: Filtros,
): { parrafos: string[]; hallazgos: { titulo: string; texto: string }[] } {
  const k = datos.kpis.kpis;
  const total = n(k.merma_total);
  const controlable = n(k.merma_controlable);
  const noControlable = Math.max(0, total - controlable);
  const topMotivo = datos.motivos.filas[0];
  const topFamilia = datos.familias.filas[0];
  const topPrograma = datos.programas.filas[0];
  const topMaterial = datos.pareto.filas[0];
  const top5 = datos.pareto.filas.slice(0, 5);
  const top5Part = top5.reduce(
    (acumulado, fila) => acumulado.plus(fila.participacion),
    new Decimal(0),
  );

  const parrafos: string[] = [];
  if (k.eventos === 0) {
    parrafos.push(
      `En el periodo del ${fechaCorta(filtros.desde)} al ${fechaCorta(filtros.hasta)} no se registraron eventos de merma con los filtros aplicados.`,
    );
    return { parrafos, hallazgos: [] };
  }
  if (total <= 0) {
    parrafos.push(
      `En el periodo del ${fechaCorta(filtros.desde)} al ${fechaCorta(filtros.hasta)} se registraron ${entero(k.eventos)} eventos de merma, pero el costo total es $0.00 porque los materiales no tienen valor unitario en el maestro.`,
    );
    return { parrafos, hallazgos: [] };
  }

  parrafos.push(
    `En el periodo del ${fechaCorta(filtros.desde)} al ${fechaCorta(filtros.hasta)} se registraron ${entero(k.eventos)} eventos de merma por un costo total de ${dinero(total)}, con un ticket promedio de ${dinero(k.ticket_promedio)} y ${decimal(k.pallets_equiv)} pallets equivalentes.`,
  );
  parrafos.push(
    `La merma controlable suma ${dinero(controlable)} (${porcentaje(k.controlable_pct)} del total) y la no controlable ${dinero(noControlable)}. Cada punto porcentual de reducción sobre lo controlable equivale a ${dinero(controlable / 100)}.`,
  );
  const sinPrecio = datos.materiales.filas.filter((fila) => n(fila.costo) === 0);
  if (sinPrecio.length > 0) {
    parrafos.push(
      `El conteo de SKUs con merma incluye ${entero(sinPrecio.length)} ${sinPrecio.length === 1 ? "material" : "materiales"} con eventos de costo $0.00 porque no tienen valor unitario en el maestro. Esos eventos cuentan como SKU con merma, pero no suman al costo total.`,
    );
  }

  const hallazgos: { titulo: string; texto: string }[] = [];

  if (topMotivo) {
    hallazgos.push({
      titulo: "Motivo principal:",
      texto: `"${topMotivo.clave}" concentra ${dinero(topMotivo.costo)} (${porcentaje(n(topMotivo.participacion))} del costo) en ${entero(topMotivo.eventos)} eventos.`,
    });
  }
  if (topFamilia) {
    hallazgos.push({
      titulo: "Familia principal:",
      texto: `"${topFamilia.clave}" representa ${dinero(topFamilia.costo)} (${porcentaje(n(topFamilia.participacion))} del costo).`,
    });
  }
  if (topPrograma) {
    hallazgos.push({
      titulo: "Programa principal:",
      texto: `"${topPrograma.clave}" representa ${dinero(topPrograma.costo)} (${porcentaje(n(topPrograma.participacion))} del costo).`,
    });
  }
  if (topMaterial) {
    hallazgos.push({
      titulo: "Mayor impacto por material:",
      texto: `${topMaterial.descripcion} (código ${topMaterial.codigo}, ${topMaterial.familia}) suma ${dinero(topMaterial.costo)} (${porcentaje(n(topMaterial.participacion))} del costo). Los 5 materiales de mayor costo concentran ${porcentaje(top5Part.toNumber())} del total.`,
    });
  }
  if (sinPrecio.length > 0) {
    hallazgos.push({
      titulo: "Materiales sin precio:",
      texto: `hay ${entero(sinPrecio.length)} SKUs con eventos de costo $0.00; completa su valor unitario en el maestro.`,
    });
  }
  if (k.semana_pico) {
    hallazgos.push({
      titulo: "Semana pico:",
      texto: `la semana ISO ${k.semana_pico.semana_iso} registró ${dinero(k.semana_pico.costo)}.`,
    });
  }
  if (k.variacion_ultima_semana !== null) {
    const variacion = k.variacion_ultima_semana;
    hallazgos.push({
      titulo: "Tendencia reciente:",
      texto: `la última semana varió ${porcentaje(variacion)} frente a la anterior.`,
    });
  }
  if (datos.proyeccion) {
    const base = datos.proyeccion.escenarios.find((e) => e.id === "base");
    const meta = datos.proyeccion.escenarios.find((e) => e.id === "meta");
    if (base && meta) {
      hallazgos.push({
        titulo: "Proyección de cierre:",
        texto: `el escenario base proyecta ${dinero(base.cierre)} al cierre del periodo y la meta optimizada ${dinero(meta.cierre)}, con un ahorro potencial de ${dinero(meta.ahorro)} frente al escenario tendencial.`,
      });
    }
  }

  const abiertas = datos.acciones.filas.filter(
    (accion) => accion.estado !== "Completada" && accion.estado !== "Cancelada",
  );
  if (datos.acciones.total > 0) {
    const completadas = datos.acciones.filas.filter(
      (accion) => accion.estado === "Completada",
    ).length;
    hallazgos.push({
      titulo: "Acciones correctivas:",
      texto: `hay ${entero(datos.acciones.total)} acciones registradas a la fecha (sin filtrar por el periodo), ${entero(abiertas.length)} abiertas y ${entero(completadas)} completadas.`,
    });
  }

  return { parrafos, hallazgos };
}

function recomendaciones(
  datos: DatosReporte,
  filtros: Filtros,
): { titulo: string; texto: string }[] {
  const k = datos.kpis.kpis;
  const total = n(k.merma_total);
  if (total <= 0) {
    return [
      {
        titulo: "Sin datos en el periodo:",
        texto:
          "amplía el rango de fechas o retira filtros de dimensión para obtener un informe con indicadores.",
      },
    ];
  }

  const lista: { titulo: string; texto: string }[] = [];
  const topMotivo = datos.motivos.filas[0];
  const topFamilia = datos.familias.filas[0];
  const top3 = datos.pareto.filas.slice(0, 3);
  const controlable = n(k.merma_controlable);

  if (topMotivo) {
    lista.push({
      titulo: "Atacar el motivo de mayor peso:",
      texto: `"${topMotivo.clave}" explica ${porcentaje(n(topMotivo.participacion))} del costo (${dinero(topMotivo.costo)}). Asignar un responsable y una fecha de cierre a un plan específico para este motivo.`,
    });
  }
  if (topFamilia) {
    lista.push({
      titulo: "Enfocar el control por familia:",
      texto: `"${topFamilia.clave}" concentra ${porcentaje(n(topFamilia.participacion))} del costo. Revisar condiciones de almacenamiento, manipulación y rotación en esta familia.`,
    });
  }
  if (top3.length > 0) {
    lista.push({
      titulo: "Priorizar los materiales críticos:",
      texto: `los SKU ${top3.map((fila) => `${fila.codigo} (${fila.descripcion})`).join(", ")} lideran el Pareto. Validar con el área responsable las causas raíz y las acciones ya registradas.`,
    });
  }
  if (controlable > 0) {
    lista.push({
      titulo: "Fijar una meta sobre lo controlable:",
      texto: `${porcentaje(k.controlable_pct)} del costo es controlable (${dinero(controlable)}). Una reducción de 10% en esta porción libera ${dinero(controlable * 0.1)}.`,
    });
  }

  const hoy = hoyLima();
  const abiertas = datos.acciones.filas.filter(
    (accion) => accion.estado !== "Completada" && accion.estado !== "Cancelada",
  );
  const vencidas = abiertas.filter(
    (accion) => accion.fecha_objetivo !== null && accion.fecha_objetivo < hoy,
  );
  const sinResponsable = abiertas.filter((accion) => !accion.responsable);
  if (datos.acciones.total > 0) {
    const partes: string[] = [];
    if (vencidas.length > 0) partes.push(`${vencidas.length} vencidas`);
    if (sinResponsable.length > 0) {
      partes.push(`${sinResponsable.length} sin responsable asignado`);
    }
    lista.push({
      titulo: "Cerrar brechas de seguimiento:",
      texto:
        partes.length > 0
          ? `de las ${abiertas.length} acciones abiertas hay ${partes.join(" y ")}. Regularizar su estado antes del próximo corte.`
          : `las ${abiertas.length} acciones abiertas tienen responsable y fecha objetivo. Mantener el seguimiento en el próximo corte.`,
    });
  } else {
    lista.push({
      titulo: "Registrar acciones correctivas:",
      texto:
        "no hay acciones correctivas registradas. Documentar al menos una acción para el motivo y los materiales de mayor impacto.",
    });
  }

  if (datos.proyeccion) {
    const base = datos.proyeccion.escenarios.find((e) => e.id === "base");
    const meta = datos.proyeccion.escenarios.find((e) => e.id === "meta");
    if (base && meta) {
      lista.push({
        titulo: "Cerrar el periodo con meta:",
        texto: `el escenario base proyecta ${dinero(base.cierre)} y la meta optimizada ${dinero(meta.cierre)}. La diferencia (${dinero(meta.ahorro)}) depende de ejecutar las acciones sobre la merma controlable.`,
      });
    }
  } else if (datos.proyeccionError) {
    lista.push({
      titulo: "Ampliar la base para proyectar:",
      texto: `${datos.proyeccionError}. Se requieren al menos 4 semanas válidas dentro del rango para estimar el cierre.`,
    });
  }

  void filtros;
  return lista;
}

export async function construirReportePdf(
  pool: Pool,
  filtros: Filtros,
): Promise<{ buffer: Buffer; nombre: string }> {
  const datos = await recolectarReporte(pool, filtros);
  const logo = cargarLogo();
  const generado = new Date();

  const doc = new PDFDocument({
    size: "A4",
    margin: MARGEN,
    bufferPages: true,
    info: {
      Title: `Reporte gerencial de mermas ${filtros.desde} a ${filtros.hasta}`,
      Author: "Control de Mermas",
      Subject: "Reporte gerencial de mermas de materiales",
      Creator: "Control de Mermas",
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const terminado = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const ctx: Ctx = { doc, y: Y_INICIO, logo, filtros, generado };
  cabecera(ctx);

  const meta = filtrosMeta(filtros);
  const k = datos.kpis.kpis;
  const total = n(k.merma_total);
  const narrativa = construirNarrativa(datos, filtros);

  // Portada / encabezado del informe
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLOR.rojo)
    .text("REPORTE GERENCIAL", MARGEN, ctx.y, {
      width: ANCHO,
      characterSpacing: 1.2,
    });
  ctx.y += 16;
  doc
    .font("Helvetica-Bold")
    .fontSize(22)
    .fillColor(COLOR.tinta)
    .text("Mermas de materiales", MARGEN, ctx.y, { width: ANCHO });
  ctx.y += 28;
  doc
    .font("Helvetica")
    .fontSize(10.5)
    .fillColor(COLOR.gris)
    .text(
      "Informe de gestión del periodo: indicadores, evolución, concentración, proyección y acciones.",
      MARGEN,
      ctx.y,
      { width: ANCHO },
    );
  ctx.y += 24;

  const filtrosTexto = [
    meta.mes?.length ? `Mes: ${meta.mes.join(", ")}` : null,
    meta.programa?.length ? `Programa: ${meta.programa.join(", ")}` : null,
    meta.familia?.length ? `Familia: ${meta.familia.join(", ")}` : null,
    meta.gestion?.length ? `Gestionabilidad: ${meta.gestion.join(", ")}` : null,
  ].filter((valor): valor is string => Boolean(valor));

  const cajaAlto = 54;
  doc.roundedRect(MARGEN, ctx.y, ANCHO, cajaAlto, 5).fill(COLOR.fondo);
  const columnasInfo: { etiqueta: string; valor: string }[] = [
    {
      etiqueta: "PERIODO",
      valor: `${fechaCorta(filtros.desde)} al ${fechaCorta(filtros.hasta)}`,
    },
    {
      etiqueta: "FILTROS",
      valor: filtrosTexto.length > 0 ? filtrosTexto.join(" · ") : "Sin filtros de dimensión",
    },
    {
      etiqueta: "GENERADO",
      valor: `${fechaHoraLima(generado)} (hora Lima)`,
    },
  ];
  const anchoInfo = (ANCHO - 24) / 3;
  columnasInfo.forEach((item, indice) => {
    const x = MARGEN + 12 + indice * anchoInfo;
    doc
      .font("Helvetica-Bold")
      .fontSize(6.5)
      .fillColor(COLOR.gris)
      .text(item.etiqueta, x, ctx.y + 10, {
        width: anchoInfo - 12,
        lineBreak: false,
      });
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(COLOR.tinta)
      .text(item.valor, x, ctx.y + 22, {
        width: anchoInfo - 12,
        height: 26,
        ellipsis: true,
        lineGap: 1,
      });
  });
  ctx.y += cajaAlto + 14;

  // 1. Resumen ejecutivo
  tituloSeccion(ctx, 1, "Resumen ejecutivo");
  narrativa.parrafos.forEach((texto) => parrafo(ctx, texto));

  tarjetas(ctx, [
    {
      etiqueta: "Costo total",
      valor: dinero(k.merma_total),
      detalle: `${entero(k.eventos)} eventos`,
    },
    {
      etiqueta: "Ticket promedio",
      valor: dinero(k.ticket_promedio),
      detalle: "Costo por evento",
    },
    {
      etiqueta: "Merma controlable",
      valor: dinero(k.merma_controlable),
      detalle: `${porcentaje(k.controlable_pct)} del costo total`,
    },
    {
      etiqueta: "Pallets equivalentes",
      valor: decimal(k.pallets_equiv),
      detalle: "Unidades convertidas a pallet",
    },
    {
      etiqueta: "SKUs con merma",
      valor: entero(k.skus_con_merma),
      detalle: `de ${entero(k.skus_total)} en el maestro`,
    },
    {
      etiqueta: "Semana pico",
      valor: k.semana_pico ? `S${k.semana_pico.semana_iso}` : "—",
      detalle: k.semana_pico ? dinero(k.semana_pico.costo) : "Sin datos",
    },
    {
      etiqueta: "Variación última semana",
      valor:
        k.variacion_ultima_semana === null
          ? "—"
          : porcentaje(k.variacion_ultima_semana),
      detalle: "Frente a la semana anterior",
    },
    {
      etiqueta: "Acciones registradas",
      valor: entero(datos.acciones.total),
      detalle: "Acciones correctivas",
    },
  ]);

  if (narrativa.hallazgos.length > 0) {
    subtitulo(ctx, "Principales hallazgos");
    narrativa.hallazgos.forEach((hallazgo) =>
      vineta(ctx, hallazgo.texto, hallazgo.titulo),
    );
  }

  // 2. Evolución mensual
  tituloSeccion(ctx, 2, "Evolución mensual del costo");
  if (datos.serie.filas.length > 0) {
    graficoBarrasVerticales(
      ctx,
      datos.serie.filas.map((fila) => ({
        etiqueta: mesCorto(fila.mes),
        valor: n(fila.costo),
      })),
    );
    tabla(
      ctx,
      [
        { titulo: "Mes", ancho: 120 },
        { titulo: "Eventos", ancho: 100, alinear: "right" },
        { titulo: "Costo", ancho: 150, alinear: "right" },
        { titulo: "Participación", ancho: 141, alinear: "right" },
      ],
      datos.serie.filas.map((fila) => [
        mesCorto(fila.mes),
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
      ]),
      {
        total: [
          "TOTAL",
          entero(datos.serie.total.eventos),
          dinero(datos.serie.total.costo),
          "100.0%",
        ],
      },
    );
  } else {
    parrafo(ctx, "No hay datos mensuales para el rango seleccionado.");
  }

  // 3. Pareto de materiales críticos
  tituloSeccion(ctx, 3, "Materiales críticos (Pareto)");
  const claseA = datos.pareto.filas.filter((fila) =>
    fila.clase_abc.startsWith("A"),
  );
  if (datos.pareto.filas.length > 0) {
    parrafo(ctx, textoResumenPareto(datos.pareto.resumen));
    const topPareto = datos.pareto.filas.slice(0, 10);
    graficoPareto(
      ctx,
      topPareto.map((fila) => ({
        etiqueta: String(fila.codigo),
        valor: n(fila.costo),
        acumulado: n(fila.acumulado),
      })),
    );
    nota(
      ctx,
      "Barras azules: costo por material (eje izquierdo). Línea roja: participación acumulada (eje derecho).",
    );
    subtitulo(ctx, "Detalle de materiales clase A (críticos)");
    tabla(
      ctx,
      [
        { titulo: "Rank", ancho: 26, alinear: "right" },
        { titulo: "Código", ancho: 42, alinear: "right" },
        { titulo: "Descripción", ancho: 165 },
        { titulo: "Familia", ancho: 85 },
        { titulo: "Eventos", ancho: 38, alinear: "right" },
        { titulo: "Costo", ancho: 72, alinear: "right" },
        { titulo: "Part.", ancho: 42, alinear: "right" },
        { titulo: "Acum.", ancho: 41, alinear: "right" },
      ],
      claseA.slice(0, 12).map((fila) => [
        entero(fila.rank),
        String(fila.codigo),
        fila.descripcion,
        fila.familia,
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
        porcentaje(n(fila.acumulado)),
      ]),
    );
    if (claseA.length > 12) {
      nota(
        ctx,
        `Se muestran los 12 materiales clase A de mayor costo de un total de ${entero(claseA.length)}. El listado completo está en la hoja Criticos del Excel.`,
      );
    }
  } else {
    parrafo(ctx, "No hay materiales con merma en el rango seleccionado.");
  }

  // 4. Motivos de merma
  tituloSeccion(ctx, 4, "Motivos de merma");
  if (datos.motivos.filas.length > 0) {
    graficoBarrasHorizontales(
      ctx,
      datos.motivos.filas.slice(0, 8).map((fila) => ({
        etiqueta: fila.clave,
        valor: n(fila.costo),
      })),
    );
    tabla(
      ctx,
      [
        { titulo: "Motivo", ancho: 231 },
        { titulo: "Eventos", ancho: 60, alinear: "right" },
        { titulo: "Costo", ancho: 110, alinear: "right" },
        { titulo: "Participación", ancho: 110, alinear: "right" },
      ],
      datos.motivos.filas.slice(0, 12).map((fila) => [
        fila.clave,
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
      ]),
      {
        total: [
          "TOTAL",
          entero(datos.motivos.total.eventos),
          dinero(datos.motivos.total.costo),
          "100.0%",
        ],
      },
    );
    if (datos.motivos.filas.length > 12) {
      nota(
        ctx,
        `Se muestran los 12 motivos de mayor costo de un total de ${entero(datos.motivos.filas.length)}.`,
      );
    }
  } else {
    parrafo(ctx, "No hay motivos registrados en el rango seleccionado.");
  }

  // 5. Familias y programas
  tituloSeccion(ctx, 5, "Familias y programas");
  subtitulo(ctx, "Costo por familia de material");
  if (datos.familias.filas.length > 0) {
    tabla(
      ctx,
      [
        { titulo: "Familia", ancho: 180 },
        { titulo: "Eventos", ancho: 55, alinear: "right" },
        { titulo: "Costo", ancho: 100, alinear: "right" },
        { titulo: "Participación", ancho: 80, alinear: "right" },
        { titulo: "Pallets equiv.", ancho: 96, alinear: "right" },
      ],
      datos.familias.filas.slice(0, 10).map((fila) => [
        fila.clave,
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
        decimal(fila.pallets_equiv),
      ]),
      {
        total: [
          "TOTAL",
          entero(datos.familias.total.eventos),
          dinero(datos.familias.total.costo),
          "100.0%",
          decimal(
            datos.familias.filas.reduce(
              (acumulado, fila) => acumulado + n(fila.pallets_equiv),
              0,
            ),
          ),
        ],
      },
    );
  } else {
    parrafo(ctx, "Sin datos por familia.");
  }

  subtitulo(ctx, "Costo por programa");
  if (datos.programas.filas.length > 0) {
    tabla(
      ctx,
      [
        { titulo: "Programa", ancho: 180 },
        { titulo: "Eventos", ancho: 55, alinear: "right" },
        { titulo: "Costo", ancho: 100, alinear: "right" },
        { titulo: "Participación", ancho: 80, alinear: "right" },
        { titulo: "Pallets equiv.", ancho: 96, alinear: "right" },
      ],
      datos.programas.filas.slice(0, 10).map((fila) => [
        fila.clave,
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
        decimal(fila.pallets_equiv),
      ]),
      {
        total: [
          "TOTAL",
          entero(datos.programas.total.eventos),
          dinero(datos.programas.total.costo),
          "100.0%",
          decimal(
            datos.programas.filas.reduce(
              (acumulado, fila) => acumulado + n(fila.pallets_equiv),
              0,
            ),
          ),
        ],
      },
    );
  } else {
    parrafo(ctx, "Sin datos por programa.");
  }

  // 6. Gestionabilidad
  tituloSeccion(ctx, 6, "Gestionabilidad de la merma");
  if (datos.gestion.filas.length > 0) {
    const colores = [COLOR.rojo, COLOR.azul, COLOR.ambar, COLOR.gris];
    barraApilada(
      ctx,
      datos.gestion.filas.map((fila, indice) => ({
        etiqueta: fila.clave,
        valor: n(fila.costo),
        color: colores[indice % colores.length] ?? COLOR.gris,
      })),
    );
    tabla(
      ctx,
      [
        { titulo: "Gestionabilidad", ancho: 200 },
        { titulo: "Eventos", ancho: 60, alinear: "right" },
        { titulo: "Costo", ancho: 120, alinear: "right" },
        { titulo: "Participación", ancho: 131, alinear: "right" },
      ],
      datos.gestion.filas.map((fila) => [
        fila.clave,
        entero(fila.eventos),
        dinero(fila.costo),
        porcentaje(n(fila.participacion)),
      ]),
      {
        total: [
          "TOTAL",
          entero(datos.gestion.total.eventos),
          dinero(datos.gestion.total.costo),
          "100.0%",
        ],
      },
    );
  } else {
    parrafo(ctx, "Sin datos de gestionabilidad.");
  }

  // 7. Proyección de cierre
  tituloSeccion(ctx, 7, "Proyección de cierre");
  if (datos.proyeccion) {
    const p = datos.proyeccion.parametros;
    parrafo(
      ctx,
      `La proyección usa ${entero(p.semanas_observadas)} semanas observadas, con un promedio semanal global de ${dinero(p.promedio_global)} y un promedio ajustado de ${dinero(p.promedio_ajustado)} (excluye ${p.semanas_excluidas.length > 0 ? `las semanas ${p.semanas_excluidas.map((semana) => `S${semana}`).join(", ")}` : "ninguna semana atípica"}).${p.semanas_parciales.length > 0 ? ` Las semanas parciales ${p.semanas_parciales.map((semana) => `S${semana}`).join(", ")} se prorratean a 7 días.` : ""} Quedan ${entero(p.semanas_restantes)} semanas por cerrar y la meta de reducción sobre lo controlable es ${porcentaje(p.meta_reduccion)}.`,
    );
    tabla(
      ctx,
      [
        { titulo: "Escenario", ancho: 150 },
        { titulo: "Tasa semanal", ancho: 85, alinear: "right" },
        { titulo: "Próx. semanas", ancho: 85, alinear: "right" },
        { titulo: "Cierre proyectado", ancho: 95, alinear: "right" },
        { titulo: "Ahorro vs. tendencial", ancho: 96, alinear: "right" },
      ],
      datos.proyeccion.escenarios.map((escenario) => [
        escenario.nombre,
        dinero(escenario.tasa),
        dinero(escenario.proyeccion_6s),
        dinero(escenario.cierre),
        dinero(escenario.ahorro),
      ]),
    );
    nota(
      ctx,
      "Escenario A: mantiene el promedio histórico. Escenario B: usa el promedio sin semanas atípicas. Escenario C: aplica la meta de reducción sobre la porción controlable.",
    );
  } else {
    parrafo(
      ctx,
      `No se pudo calcular la proyección: ${datos.proyeccionError ?? "sin datos suficientes"}.`,
    );
  }

  // 8. Acciones correctivas
  tituloSeccion(ctx, 8, "Acciones correctivas");
  nota(ctx, NOTA_ACCIONES);
  if (datos.acciones.total > 0) {
    const porEstado = new Map<string, number>();
    const porPrioridad = new Map<string, number>();
    for (const accion of datos.acciones.filas) {
      porEstado.set(accion.estado, (porEstado.get(accion.estado) ?? 0) + 1);
      porPrioridad.set(
        accion.prioridad,
        (porPrioridad.get(accion.prioridad) ?? 0) + 1,
      );
    }
    parrafo(
      ctx,
      `Hay ${entero(datos.acciones.total)} acciones correctivas registradas. Por estado: ${[...porEstado.entries()].map(([estado, cantidad]) => `${estado} ${cantidad}`).join(", ")}. Por prioridad: ${[...porPrioridad.entries()].map(([prioridad, cantidad]) => `${prioridad} ${cantidad}`).join(", ")}.`,
    );
    tabla(
      ctx,
      [
        { titulo: "Título", ancho: 140 },
        { titulo: "Área responsable", ancho: 80 },
        { titulo: "Responsable", ancho: 70 },
        { titulo: "Prioridad", ancho: 40 },
        { titulo: "Estado", ancho: 55 },
        { titulo: "Objetivo", ancho: 50 },
        { titulo: "Ahorro est.", ancho: 76, alinear: "right" },
      ],
      datos.acciones.filas.slice(0, 12).map((accion) => [
        accion.titulo,
        accion.area_responsable,
        accion.responsable ?? "Sin asignar",
        accion.prioridad,
        accion.estado,
        fechaCorta(accion.fecha_objetivo),
        dinero(accion.ahorro_estimado),
      ]),
    );
    if (datos.acciones.total > 12) {
      nota(
        ctx,
        `Se muestran las 12 acciones de mayor prioridad de un total de ${entero(datos.acciones.total)}. El listado completo está en la hoja Acciones del Excel.`,
      );
    }
  } else {
    parrafo(ctx, "No hay acciones correctivas registradas.");
  }

  // 9. Recomendaciones
  tituloSeccion(ctx, 9, "Recomendaciones");
  recomendaciones(datos, filtros).forEach((item) =>
    vineta(ctx, item.texto, item.titulo),
  );

  // 10. Nota metodológica
  tituloSeccion(ctx, 10, "Nota metodológica");
  parrafo(
    ctx,
    "Fuente: registro diario de mermas consolidado en la base de datos de la aplicación. El costo total corresponde a la suma de cantidad por valor unitario de cada evento. Los pallets equivalentes convierten la cantidad a pallets según las unidades por pallet del maestro de materiales. La clasificación Pareto ordena los materiales por costo: clase A hasta el 80% acumulado, clase B hasta el 95% y clase C el resto. La merma controlable es la asociada a motivos con gestionabilidad controlable. La proyección de cierre se calcula con las semanas del rango seleccionado y los parámetros vigentes de la aplicación.",
  );
  nota(
    ctx,
    `Documento generado automáticamente el ${fechaHoraLima(generado)} (hora Lima). El detalle evento por evento y las hojas de trabajo completas están disponibles en la descarga Excel del reporte gerencial.`,
  );

  // Pie de página en todas las páginas
  const rango = doc.bufferedPageRange();
  for (let indice = 0; indice < rango.count; indice += 1) {
    doc.switchToPage(rango.start + indice);
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .moveTo(MARGEN, ALTO_PAGINA - 46)
      .lineTo(MARGEN + ANCHO, ALTO_PAGINA - 46)
      .strokeColor(COLOR.linea)
      .lineWidth(0.6)
      .stroke();
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor(COLOR.gris)
      .text(
        `Generado el ${fechaHoraLima(generado)} · Uso interno`,
        MARGEN,
        ALTO_PAGINA - 38,
        { lineBreak: false },
      );
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor(COLOR.gris)
      .text(
        `Página ${indice + 1} de ${rango.count}`,
        MARGEN,
        ALTO_PAGINA - 38,
        { width: ANCHO, align: "right", lineBreak: false },
      );
    doc.page.margins.bottom = margenInferior;
  }

  doc.end();
  const buffer = await terminado;

  return {
    buffer,
    nombre: `reporte-gerencial-mermas-${filtros.desde}-${filtros.hasta}.pdf`,
  };
}
