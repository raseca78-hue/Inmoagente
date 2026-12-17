import { jsPDF } from 'jspdf';
import { formatDateTime } from './dates';
import { formatHash } from './audit';
import { drawLogoRight, validLogo } from './logo-pdf';
import type { SignedDocument } from './types';

const MARGIN = 20;
const PAGE_W = 210;
const PAGE_H = 297;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 12;

/**
 * Genera el PDF de un documento firmado. Devuelve el objeto jsPDF (para .output).
 * El logo es solo presentación: no forma parte de lo firmado ni de su huella.
 */
export function buildPdf(d: SignedDocument, logoPng?: string): jsPDF {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setProperties({ title: d.titulo, author: d.agente.nombreComercial || d.agente.titular, creator: 'InmoAgente' });
  let y = MARGIN;

  const ensure = (h: number) => {
    if (y + h > FOOTER_Y - 8) {
      pdf.addPage();
      y = MARGIN;
    }
  };

  // Cabecera del agente
  const logo = drawLogoRight(pdf, validLogo(logoPng), PAGE_W - MARGIN, MARGIN - 6);
  const headW = CONTENT_W - (logo.w ? logo.w + 6 : 0);
  const logoBottom = logo.h ? MARGIN - 6 + logo.h + 3 : 0;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  const nameLines: string[] = pdf.splitTextToSize(d.agente.nombreComercial || d.agente.titular, headW);
  pdf.text(nameLines, MARGIN, y);
  y += nameLines.length * 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(80);
  const headerLines = [
    [d.agente.titular, d.agente.nif && `NIF ${d.agente.nif}`].filter(Boolean).join(' · '),
    [d.agente.direccion, d.agente.localidad].filter(Boolean).join(', '),
    [d.agente.telefono, d.agente.email].filter(Boolean).join(' · '),
  ].filter(Boolean);
  for (const line of headerLines.flatMap((l) => pdf.splitTextToSize(l, headW) as string[])) {
    pdf.text(line, MARGIN, y);
    y += 4.5;
  }
  y = Math.max(y, logoBottom);
  pdf.setDrawColor(200);
  pdf.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 10;

  // Título
  pdf.setTextColor(20);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(d.titulo, MARGIN, y);
  y += 10;

  // Cuerpo
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  const lineH = 5.2;
  for (const p of d.parrafos) {
    const lines: string[] = pdf.splitTextToSize(p, CONTENT_W);
    for (const line of lines) {
      ensure(lineH);
      pdf.text(line, MARGIN, y);
      y += lineH;
    }
    y += 3;
  }

  // Firmas: quien firma a la izquierda y, si la tiene guardada, el agente a la derecha
  const sigW = 70;
  const sigHeight = (png: string) => {
    const props = pdf.getImageProperties(png);
    return Math.min(32, (props.height / props.width) * sigW);
  };
  const hFirmante = sigHeight(d.firmaPng);
  const hAgente = d.firmaAgentePng ? sigHeight(d.firmaAgentePng) : 0;
  const blockH = Math.max(hFirmante, hAgente);
  ensure(blockH + 26);
  y += 4;
  const colR = MARGIN + CONTENT_W / 2 + 5;
  const signature = (x: number, label: string, png: string, h: number, lines: string[]) => {
    let yy = y;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(20);
    pdf.text(label, x, yy);
    yy += 3;
    pdf.addImage(png, 'PNG', x, yy + (blockH - h), sigW, h);
    yy += blockH + 2;
    pdf.setDrawColor(150);
    pdf.line(x, yy, x + sigW, yy);
    yy += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    for (const l of lines) {
      pdf.text(l, x, yy);
      yy += 4.5;
    }
    return yy;
  };
  const yLeft = signature(
    MARGIN,
    d.kind === 'encargo' ? 'Firma de EL PROPIETARIO' : 'Firma de EL VISITANTE',
    d.firmaPng,
    hFirmante,
    [d.firmante.nombre, d.firmante.dni].filter(Boolean),
  );
  const yRight = d.firmaAgentePng
    ? signature(colR, 'Firma de EL AGENTE', d.firmaAgentePng, hAgente, [d.agente.titular, d.agente.nif].filter(Boolean))
    : yLeft;
  y = Math.max(yLeft, yRight) + 4;

  // Registro de firma (como el certificado de OpenSign / DocuSeal)
  const registro = [
    d.remota
      ? `Firmado el ${formatDateTime(d.signedAt)} (hora de Madrid) a distancia, en el dispositivo del firmante, mediante enlace enviado por el agente.`
      : `Firmado el ${formatDateTime(d.signedAt)} (hora de Madrid) en el dispositivo del agente.`,
    ...(d.remota && d.enviadoAt
      ? [`Enlace para firmar enviado por WhatsApp el ${formatDateTime(d.enviadoAt)}${d.enviadoA ? ` al teléfono ${d.enviadoA}` : ''}.`]
      : []),
    'El firmante ha aceptado expresamente el tratamiento de sus datos.',
    ...(d.dispositivo ? [`Dispositivo: ${d.dispositivo}`] : []),
    `Identificador del documento: ${d.id}`,
    ...(d.huella ? [`Huella SHA-256 del contenido firmado: ${formatHash(d.huella)}`] : []),
  ];
  pdf.setFontSize(8.5);
  const regLines = registro.flatMap((r) => pdf.splitTextToSize(r, CONTENT_W - 8) as string[]);
  const regH = regLines.length * 4 + 10;
  ensure(regH);
  pdf.setDrawColor(210);
  pdf.setFillColor(246, 247, 245);
  pdf.roundedRect(MARGIN, y, CONTENT_W, regH, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(40);
  pdf.text('Registro de firma', MARGIN + 4, y + 5.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(70);
  let ry = y + 10;
  for (const l of regLines) {
    pdf.text(l, MARGIN + 4, ry);
    ry += 4;
  }
  y += regH;

  // Pie en todas las páginas
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(8);
    pdf.setTextColor(110);
    pdf.text(`Documento ${d.id.slice(0, 8)} · Página ${i} de ${pages}`, MARGIN, FOOTER_Y);
    if (d.borrador) {
      pdf.setTextColor(160, 80, 0);
      pdf.text('BORRADOR: texto pendiente de revisión por un abogado.', PAGE_W - MARGIN, FOOTER_Y, { align: 'right' });
    }
  }
  return pdf;
}

export function pdfFileName(d: SignedDocument): string {
  const base = `${d.kind === 'encargo' ? 'nota-encargo' : 'hoja-visita'}-${d.firmante.nombre}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${base}-${d.signedAt.slice(0, 10)}.pdf`;
}
