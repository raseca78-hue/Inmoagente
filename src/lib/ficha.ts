/** Ficha comercial del piso en PDF, para enviar a compradores. */
import { jsPDF } from 'jspdf';
import { formatDate } from './dates';
import { validLogo } from './logo-pdf';
import { precioPiso } from './money';
import type { AgentSnapshot, Property } from './types';

export interface FichaPhoto {
  dataUrl: string;
}

export interface FichaOptions {
  /** Si es false, solo sale la localidad: así el comprador no puede saltarse al agente. */
  direccionExacta: boolean;
  /** Fecha de la ficha (ISO). */
  fecha: string;
  /** Logo del agente, para la cabecera. */
  logoPng?: string;
}

const M = 16;
const W = 210;
const H = 297;
const CW = W - M * 2;
const ACCENT: [number, number, number] = [11, 110, 120];
const MAX_GALLERY = 6;

/** Dibuja la imagen dentro de la caja sin deformarla (centrada, con fondo gris claro). */
function imageContain(pdf: jsPDF, dataUrl: string, x: number, y: number, w: number, h: number) {
  pdf.setFillColor(236, 240, 239);
  pdf.rect(x, y, w, h, 'F');
  const props = pdf.getImageProperties(dataUrl);
  const ratio = Math.min(w / props.width, h / props.height);
  const iw = props.width * ratio;
  const ih = props.height * ratio;
  pdf.addImage(dataUrl, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih, undefined, 'FAST');
}

export function fichaSpecs(p: Property): [string, string][] {
  const specs: [string, string][] = [['Tipo', p.tipo]];
  if (p.m2 !== undefined) specs.push(['Superficie', `${p.m2.toString().replace('.', ',')} m²`]);
  if (p.habitaciones !== undefined) specs.push(['Habitaciones', String(p.habitaciones)]);
  if (p.operacion === 'alquiler' && p.amueblado !== undefined) specs.push(['Amueblado', p.amueblado ? 'Sí' : 'No']);
  if (p.banos !== undefined) specs.push(['Baños', String(p.banos)]);
  return specs;
}

export function fichaLocation(p: Property, direccionExacta: boolean): string {
  return direccionExacta ? [p.direccion.trim(), p.localidad.trim()].filter(Boolean).join(', ') : p.localidad.trim();
}

export function buildFicha(p: Property, photos: FichaPhoto[], agente: AgentSnapshot, opts: FichaOptions): jsPDF {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setProperties({ title: p.titulo, author: agente.nombreComercial || agente.titular, creator: 'InmoAgente' });

  // Cabecera
  pdf.setFillColor(...ACCENT);
  pdf.rect(0, 0, W, 18, 'F');
  // El logo va sobre una etiqueta blanca: así se ve bien sea del color que sea
  let nameX = M;
  const logo = validLogo(opts.logoPng);
  if (logo) {
    const pr = pdf.getImageProperties(logo);
    const r = Math.min(34 / pr.width, 11 / pr.height);
    const lw = pr.width * r;
    const lh = pr.height * r;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(M, 2.5, lw + 4, 13, 1.5, 1.5, 'F');
    pdf.addImage(logo, 'PNG', M + 2, 9 - lh / 2, lw, lh, 'logo', 'FAST');
    nameX = M + lw + 8;
  }
  pdf.setTextColor(255);
  pdf.setFont('helvetica', 'bold');
  const nombre = agente.nombreComercial || agente.titular;
  const contactoTxt = [agente.telefono, agente.email].filter(Boolean).join('  ·  ');
  // Con logo queda menos sitio: el nombre se reduce lo justo para no pisar los datos de contacto
  pdf.setFontSize(9);
  const libre = W - M - pdf.getStringUnitWidth(contactoTxt) * 9 * 0.3528 - 5 - nameX;
  let size = 13;
  pdf.setFontSize(size);
  while (size > 8 && pdf.getTextWidth(nombre) > libre) pdf.setFontSize(--size);
  pdf.text((pdf.splitTextToSize(nombre, Math.max(libre, 20)) as string[])[0], nameX, 11.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  if (contactoTxt) pdf.text(contactoTxt, W - M, 11.5, { align: 'right' });

  let y = 26;
  const [cover, ...rest] = photos;
  if (cover) {
    imageContain(pdf, cover.dataUrl, M, y, CW, 100);
    y += 108;
  }

  // Título, ubicación y precio
  pdf.setTextColor(19, 35, 47);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  const titleLines: string[] = pdf.splitTextToSize(p.titulo, CW);
  pdf.text(titleLines, M, y);
  y += titleLines.length * 7.5;
  const loc = fichaLocation(p, opts.direccionExacta);
  if (loc) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.setTextColor(91, 103, 112);
    pdf.text(loc, M, y);
    y += 7;
  }
  if (p.precioCents !== undefined) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.setTextColor(...ACCENT);
    pdf.text(precioPiso(p), M, y + 4);
    y += 13;
  }

  // Características
  const specs = fichaSpecs(p);
  const gap = 4;
  const bw = (CW - gap * (specs.length - 1)) / specs.length;
  specs.forEach(([label, value], i) => {
    const x = M + i * (bw + gap);
    pdf.setFillColor(246, 247, 245);
    pdf.setDrawColor(221, 226, 224);
    pdf.roundedRect(x, y, bw, 16, 2, 2, 'FD');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(91, 103, 112);
    pdf.text(label, x + 4, y + 6);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11.5);
    pdf.setTextColor(19, 35, 47);
    // Las fuentes estándar del PDF no traen «²»: se escribe «m» y un «2» pequeño elevado.
    if (value.endsWith(' m²')) {
      const base = value.slice(0, -1);
      pdf.text(base, x + 4, y + 12.5);
      pdf.setFontSize(7.5);
      pdf.text('2', x + 4 + pdf.getStringUnitWidth(base) * 11.5 * 0.3528 + 0.3, y + 10.3);
    } else {
      pdf.text(value, x + 4, y + 12.5);
    }
  });
  y += 24;

  const footerY = H - 10;
  const ensure = (h: number) => {
    if (y + h > footerY - 6) {
      pdf.addPage();
      y = M;
    }
  };

  // Descripción
  if (p.descripcion.trim()) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10.5);
    pdf.setTextColor(40);
    for (const para of p.descripcion.trim().split(/\n+/)) {
      const lines: string[] = pdf.splitTextToSize(para, CW);
      for (const line of lines) {
        ensure(5.2);
        pdf.text(line, M, y);
        y += 5.2;
      }
      y += 2;
    }
    y += 4;
  }

  // Galería
  const gallery = rest.slice(0, MAX_GALLERY);
  if (gallery.length) {
    const gw = (CW - gap * 2) / 3;
    const gh = gw * 0.72;
    for (let i = 0; i < gallery.length; i += 3) {
      ensure(gh);
      gallery.slice(i, i + 3).forEach((ph, j) => imageContain(pdf, ph.dataUrl, M + j * (gw + gap), y, gw, gh));
      y += gh + gap;
    }
  }

  // Pie en todas las páginas
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(110);
    pdf.text(
      `Información orientativa y no vinculante, sujeta a cambios y a disponibilidad. ${p.operacion === 'alquiler' ? '' : 'Precio sin gastos ni impuestos de la compraventa. '}Ref. ${p.id.slice(0, 8).toUpperCase()} · ${formatDate(opts.fecha)}`,
      M,
      footerY,
      { maxWidth: CW - 14 },
    );
    pdf.text(`${i}/${pages}`, W - M, footerY, { align: 'right' });
  }
  return pdf;
}

export function fichaFileName(p: Property): string {
  const base = `ficha-${p.titulo}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${base}.pdf`;
}
