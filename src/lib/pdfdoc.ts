/** Lectura de un PDF adjunto: comprueba que se puede abrir y cuenta sus páginas. */

export class PdfError extends Error {}

export async function inspectPdf(bytes: Uint8Array): Promise<{ paginas: number }> {
  if (bytes.length < 5 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new PdfError('El archivo no es un PDF.');
  const { PDFDocument } = await import('pdf-lib');
  let paginas: number;
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    paginas = doc.getPageCount();
    doc.getPage(0);
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.message)) throw new PdfError('El PDF está protegido con contraseña. Expórtalo sin protección y vuelve a adjuntarlo.');
    throw new PdfError('No se puede leer el PDF. Puede estar dañado.');
  }
  if (paginas < 1) throw new PdfError('El PDF no tiene páginas.');
  return { paginas };
}
