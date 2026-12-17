/** Saca el texto de un PDF, línea a línea (pdf.js). Un PDF escaneado no tiene texto: devuelve una lista vacía. */
const MAX_PAGINAS = 40;

export async function cargarPdfjs() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  return pdfjs;
}

export interface Trozo {
  str: string;
  hasEOL: boolean;
  transform: number[];
}

/** Junta los trozos que están a la misma altura. */
export function enLineas(items: Trozo[]): string[] {
  const out: string[] = [];
  let y: number | null = null;
  let abierta = false;
  for (const it of items) {
    if (it.str.trim()) {
      const yy = it.transform[5];
      const misma = abierta && y !== null && Math.abs(yy - y) < 2;
      if (misma) out[out.length - 1] += ` ${it.str}`;
      else out.push(it.str);
      y = yy;
      abierta = true;
    }
    if (it.hasEOL) abierta = false;
  }
  return out.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export async function textoDePdf(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await cargarPdfjs();
  const task = pdfjs.getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    const out: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGINAS); i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      out.push(...enLineas(items.filter((x): x is typeof x & Trozo => 'str' in x)));
    }
    return out;
  } finally {
    void task.destroy();
  }
}
