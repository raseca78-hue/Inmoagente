import { jsPDF } from 'jspdf';
import { formatDate } from './dates';
import { drawLogoRight, validLogo } from './logo-pdf';
import { formatCents } from './money';
import { AJUSTE, type ResultadoValoracion } from './valoracion';
import type { AgentSnapshot, Property, Valoracion } from './types';

const M = 18;
const PAGE_W = 210;
const W = PAGE_W - M * 2;
const ACCENT: [number, number, number] = [15, 110, 115];

const fmtM2 = (n: number) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} m2`;
const safe = (t: string) => t.replace(/²/g, '2').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');

/** Informe de valoración orientativa para enseñar al propietario. */
export function buildValoracionPdf(p: Property, v: Valoracion, r: ResultadoValoracion, agente: AgentSnapshot, logoPng?: string): jsPDF {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const alq = v.operacion === 'alquiler';
  const sufijo = alq ? '/mes' : '';
  pdf.setProperties({ title: `Valoración ${p.titulo}`, author: agente.nombreComercial || agente.titular, creator: 'InmoAgente' });
  let y = M;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(30);
  pdf.text(safe(agente.nombreComercial || agente.titular), M, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(90);
  pdf.text(safe([agente.telefono, agente.email].filter(Boolean).join(' · ')), M, y + 5);
  const logo = drawLogoRight(pdf, validLogo(logoPng), PAGE_W - M, M - 6);
  if (logo.h) {
    pdf.text(formatDate(v.updatedAt), M, y + 10);
    y += 20;
  } else {
    pdf.text(formatDate(v.updatedAt), PAGE_W - M, y, { align: 'right' });
    y += 14;
  }
  pdf.setTextColor(...ACCENT);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(alq ? 'Valoración orientativa de alquiler' : 'Valoración orientativa de venta', M, y);
  y += 8;
  pdf.setTextColor(30);
  pdf.setFontSize(11);
  pdf.text(safe(p.titulo), M, y);
  y += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(70);
  pdf.text(safe([[p.direccion, p.localidad].filter(Boolean).join(', '), fmtM2(v.m2), p.habitaciones !== undefined ? `${p.habitaciones} hab.` : ''].filter(Boolean).join(' · ')), M, y);
  y += 10;

  // Resultado
  pdf.setFillColor(232, 244, 243);
  pdf.roundedRect(M, y, W, 30, 3, 3, 'F');
  pdf.setTextColor(...ACCENT);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(alq ? 'RENTA RECOMENDADA' : 'PRECIO RECOMENDADO', M + 6, y + 8);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(22);
  pdf.text(`${formatCents(r.valorCents)}${sufijo}`, M + 6, y + 19);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(50);
  pdf.text(`Horquilla: ${formatCents(r.minCents)} - ${formatCents(r.maxCents)}${sufijo}`, M + 6, y + 26);
  pdf.text(`${formatCents(r.eurM2Cents)}/m2${sufijo}`, PAGE_W - M - 6, y + 19, { align: 'right' });
  y += 40;

  // Testigos
  pdf.setTextColor(30);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(`Inmuebles comparables (${r.testigos.length})`, M, y);
  y += 6;
  const cols = [M, M + 80, M + 104, M + 122, PAGE_W - M];
  pdf.setFontSize(8.5);
  pdf.setTextColor(90);
  ['Origen', 'Precio', 'm2', 'Frente al piso', '€/m2 ajust.'].forEach((h, i) => pdf.text(h, i === 4 ? cols[4] : cols[i], y, i === 4 ? { align: 'right' } : undefined));
  y += 2;
  pdf.setDrawColor(200);
  pdf.line(M, y, PAGE_W - M, y);
  y += 5;
  pdf.setTextColor(40);
  for (const t of r.testigos) {
    const origen = (pdf.splitTextToSize(safe(t.testigo.origen || 'Sin origen'), 76) as string[])[0];
    pdf.setFont('helvetica', t.atipico ? 'italic' : 'normal');
    pdf.text(origen, cols[0], y);
    pdf.text(formatCents(t.testigo.precioCents), cols[1], y);
    pdf.text(t.testigo.m2.toLocaleString('es-ES', { maximumFractionDigits: 1 }), cols[2], y);
    pdf.text(t.testigo.comparado === 'similar' ? 'Similar' : t.testigo.comparado === 'mejor' ? 'Mejor (-10 %)' : 'Peor (+10 %)', cols[3], y);
    pdf.text(`${formatCents(t.eurM2Cents)}${t.atipico ? ' *' : ''}`, cols[4], y, { align: 'right' });
    y += 5.5;
    if (y > 260) {
      pdf.addPage();
      y = M;
    }
  }
  y += 4;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(80);
  const metodo = [
    `Método de comparación: precio por m2 de inmuebles parecidos, ajustado según sean mejores o peores que el valorado (${Math.round(AJUSTE.mejor * 100)} % / +${Math.round(AJUSTE.peor * 100)} %)${v.descuentoPct ? ` y con una rebaja del ${v.descuentoPct} % sobre los precios de anuncio por la negociación habitual` : ''}. El valor es la mediana del €/m2 por los metros del inmueble; la horquilla, la dispersión de los comparables.`,
    ...(r.testigos.some((t) => t.atipico) ? ['* Comparable muy distinto del resto (más de un 35 % de la mediana): no se ha usado en el cálculo.'] : []),
    ...(v.notas.trim() ? [`Observaciones: ${v.notas.trim()}`] : []),
    'Esta valoración es orientativa y no es una tasación oficial (Orden ECO/805/2003). El precio final depende del mercado y de la negociación.',
  ];
  for (const par of metodo) {
    for (const l of pdf.splitTextToSize(safe(par), W) as string[]) {
      pdf.text(l, M, y);
      y += 4.2;
    }
    y += 2;
  }
  return pdf;
}

export function valoracionPdfName(p: Property): string {
  return `valoracion-${p.titulo}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '.pdf';
}
