import { jsPDF } from 'jspdf';
import { formatHash } from './audit';
import { formatDate, formatDateTime } from './dates';
import { drawLogoRight, validLogo } from './logo-pdf';
import type { Contrato, ContratoFinal } from './types';

const M = 20;
const PAGE_W = 210;
const PAGE_H = 297;
const W = PAGE_W - M * 2;
const FOOTER_Y = PAGE_H - 12;
const HEADINGS = new Set(['REUNIDOS', 'EXPONEN', 'CLÁUSULAS']);

/** Las fuentes básicas del PDF no tienen algunos símbolos tipográficos. */
function safe(t: string): string {
  return t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[–—]/g, '-').replace(/[  ]/g, ' ').replace(/²/g, '2');
}

/**
 * PDF de un contrato. Si está preparado para firmar, usa el texto congelado y añade las firmas que haya
 * (con huecos para las que faltan) y el registro de firma. Si es un borrador, lo indica en cada página.
 */
export function buildContratoPdf(c: Contrato, logoPng?: string): jsPDF {
  const f: Pick<ContratoFinal, 'titulo' | 'parrafos' | 'agente' | 'borrador'> & { partes: { id: string; rol: string; nombre: string; dni: string }[] } =
    c.final ?? { titulo: c.titulo, parrafos: c.parrafos, agente: { nombreComercial: '', titular: '', nif: '', direccion: '', localidad: '', telefono: '', email: '' }, borrador: true, partes: c.partes.map((p) => ({ id: p.id, rol: '', nombre: p.nombre, dni: p.dni })) };
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setProperties({ title: f.titulo, author: f.agente.nombreComercial || f.agente.titular, creator: 'InmoAgente' });
  let y = M;
  const ensure = (h: number) => {
    if (y + h > FOOTER_Y - 8) {
      pdf.addPage();
      y = M;
    }
  };

  if (f.agente.titular) {
    const logo = drawLogoRight(pdf, validLogo(logoPng), PAGE_W - M, M - 6, 38, 15);
    const headW = W - (logo.w ? logo.w + 6 : 0);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(30);
    const nameLines: string[] = pdf.splitTextToSize(safe(f.agente.nombreComercial || f.agente.titular), headW);
    pdf.text(nameLines, M, y);
    y += nameLines.length * 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(90);
    const head = [[f.agente.titular, f.agente.nif && `NIF ${f.agente.nif}`].filter(Boolean).join(' · '), [f.agente.telefono, f.agente.email].filter(Boolean).join(' · ')].filter(Boolean);
    for (const l of head.flatMap((t) => pdf.splitTextToSize(safe(t), headW) as string[])) {
      pdf.text(l, M, y);
      y += 4;
    }
    if (logo.h) y = Math.max(y, M - 6 + logo.h + 3);
    pdf.setDrawColor(200);
    pdf.line(M, y, PAGE_W - M, y);
    y += 9;
  }

  pdf.setTextColor(20);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  // Contrato en PDF: esto es la hoja de firmas que va detrás de sus páginas.
  const hoja = !!c.final?.pdf;
  if (hoja) {
    pdf.text('HOJA DE FIRMAS', PAGE_W / 2, y, { align: 'center' });
    y += 7;
    pdf.setFontSize(11);
  }
  for (const l of pdf.splitTextToSize(safe(hoja ? f.titulo : f.titulo.toUpperCase()), W) as string[]) {
    pdf.text(l, PAGE_W / 2, y, { align: 'center' });
    y += 7;
  }
  y += 3;

  const lineH = 4.9;
  for (const par of f.parrafos) {
    if (HEADINGS.has(par.trim())) {
      ensure(12);
      y += 2;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text(par.trim(), PAGE_W / 2, y, { align: 'center' });
      y += 7;
      continue;
    }
    pdf.setFontSize(10);
    // Título de cláusula en negrita («PRIMERA. Objeto.»)
    const m = /^([A-ZÁÉÍÓÚÑ]+(?: [A-ZÁÉÍÓÚÑ]+)?\. [^.]{1,60}\.|[IVX]+\.)\s/.exec(par);
    const lines: string[] = pdf.splitTextToSize(safe(par), W);
    lines.forEach((line, i) => {
      ensure(lineH);
      if (i === 0 && m && line.startsWith(safe(m[1]))) {
        pdf.setFont('helvetica', 'bold');
        const head = safe(m[1]);
        pdf.text(head, M, y);
        const gap = pdf.getTextWidth(head) + 1.3;
        pdf.setFont('helvetica', 'normal');
        pdf.text(line.slice(head.length).trimStart(), M + gap, y);
      } else {
        pdf.setFont('helvetica', 'normal');
        pdf.text(line, M, y);
      }
      y += lineH;
    });
    y += 2.4;
  }

  // ---------- firmas: dos por fila ----------
  const sigW = 68;
  const boxH = 26;
  y += 4;
  ensure(12);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('FIRMAS', PAGE_W / 2, y, { align: 'center' });
  y += 6;
  for (let i = 0; i < f.partes.length; i += 2) {
    ensure(boxH + 22);
    let rowEnd = y;
    for (let j = 0; j < 2 && i + j < f.partes.length; j++) {
      const p = f.partes[i + j];
      const x = j === 0 ? M : M + W / 2 + 5;
      const firma = c.firmas.find((s) => s.parteId === p.id);
      let yy = y;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(120, 60, 20);
      pdf.text(safe((p.rol || 'Parte').toUpperCase()), x, yy);
      yy += 2;
      if (firma) {
        const pr = pdf.getImageProperties(firma.firmaPng);
        const h = Math.min(boxH, (pr.height / pr.width) * sigW);
        pdf.addImage(firma.firmaPng, 'PNG', x, yy + (boxH - h), sigW, h);
      }
      yy += boxH + 1;
      pdf.setDrawColor(150);
      pdf.line(x, yy, x + sigW, yy);
      yy += 4.5;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.8);
      pdf.setTextColor(40);
      for (const l of [p.nombre, p.dni && `DNI/NIE/CIF ${p.dni}`, firma ? `Firmado el ${formatDate(firma.signedAt)}` : 'Pendiente de firma'].filter(Boolean) as string[]) {
        pdf.text(safe(l), x, yy);
        yy += 4;
      }
      rowEnd = Math.max(rowEnd, yy);
    }
    y = rowEnd + 5;
  }

  // ---------- registro de firma ----------
  if (c.final) {
    const reg: string[] = [
      `Contrato preparado para firmar el ${formatDateTime(c.final.preparadoAt)} (hora de Madrid). Huella SHA-256 del contenido: ${formatHash(c.final.huella)}`,
    ];
    for (const s of c.firmas) {
      reg.push(s.remota
        ? `${s.nombre} (${s.rol}): firmado el ${formatDateTime(s.signedAt)} a distancia, en su propio dispositivo, con un enlace enviado por el agente${s.enviadoAt ? ` el ${formatDateTime(s.enviadoAt)}` : ''}${s.enviadoA ? ` al teléfono ${s.enviadoA}` : ''}. Ha aceptado el contrato y el tratamiento de sus datos.`
        : `${s.nombre} (${s.rol}): firmado el ${formatDateTime(s.signedAt)} en persona, en el dispositivo del agente. Ha aceptado el contrato y el tratamiento de sus datos.`);
      if (s.dispositivo) reg.push(`Dispositivo: ${s.dispositivo}`);
      if (s.huella) reg.push(`Huella SHA-256 de esta firma: ${formatHash(s.huella)}`);
    }
    for (const p of c.final.partes.filter((x) => !c.firmas.some((s) => s.parteId === x.id))) reg.push(`Pendiente de la firma de ${p.nombre} (${p.rol}).`);
    pdf.setFontSize(7.6);
    const lines = reg.flatMap((r) => pdf.splitTextToSize(safe(r), W - 8) as string[]);
    const h = lines.length * 3.6 + 10;
    ensure(Math.min(h, FOOTER_Y - M - 10));
    pdf.setDrawColor(210);
    pdf.setFillColor(246, 247, 245);
    pdf.roundedRect(M, y, W, Math.min(h, FOOTER_Y - 8 - y), 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(40);
    pdf.text('Registro de firma electrónica', M + 4, y + 5.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(70);
    let ry = y + 10;
    for (const l of lines) {
      if (ry > FOOTER_Y - 10) {
        pdf.addPage();
        ry = M;
      }
      pdf.text(l, M + 4, ry);
      ry += 3.6;
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(7.8);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(110);
    pdf.text(`${hoja ? 'Hoja de firmas · ' : ''}${safe(f.titulo)} · Página ${i} de ${pages}`.slice(0, 110), M, FOOTER_Y);
    if (!c.final) {
      pdf.setTextColor(160, 80, 0);
      pdf.text('BORRADOR SIN PREPARAR PARA FIRMAR', PAGE_W - M, FOOTER_Y, { align: 'right' });
    } else if (f.borrador) {
      pdf.setTextColor(160, 80, 0);
      pdf.text('Texto pendiente de revisión por un abogado.', PAGE_W - M, FOOTER_Y, { align: 'right' });
    }
  }
  return pdf;
}

export function contratoPdfName(c: Contrato): string {
  const t = c.final?.titulo ?? c.titulo;
  const quien = c.partes.find((p) => p.lado === 1)?.nombre ?? '';
  const base = `${t}-${quien}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `${base}${c.estado === 'firmado' ? '-firmado' : ''}.pdf`;
}
