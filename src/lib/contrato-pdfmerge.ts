/**
 * PDF de un contrato redactado fuera: sus páginas tal cual y, detrás, la hoja de firmas
 * (quién firma, la huella del PDF original, las firmas y el registro).
 */
import { PDFDocument } from 'pdf-lib';
import { buildContratoPdf } from './contrato-pdf';
import type { Contrato } from './types';

export async function buildContratoPdfConOriginal(c: Contrato, original: Uint8Array<ArrayBuffer>, logoPng?: string): Promise<Blob> {
  if (!c.final) return new Blob([original], { type: 'application/pdf' });
  const out = await PDFDocument.load(original, { updateMetadata: false });
  const hoja = await PDFDocument.load(buildContratoPdf(c, logoPng).output('arraybuffer'));
  const pages = await out.copyPages(hoja, hoja.getPageIndices());
  for (const p of pages) out.addPage(p);
  out.setTitle(c.final.titulo);
  out.setCreator('InmoAgente');
  out.setProducer('InmoAgente');
  out.setSubject(`Firmado electrónicamente por ${c.firmas.map((f) => f.nombre).join(', ') || 'nadie todavía'}. Huella del PDF original: ${c.final.pdf?.sha256 ?? ''}`);
  return new Blob([(await out.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}
