import { useEffect, useRef, useState } from 'react';

/**
 * Muestra todas las páginas de un PDF (pdf.js). Se usa pdf.js y no un <iframe>
 * porque Safari del iPhone solo enseña la primera página en un iframe.
 */
export function PdfViewer({ data }: { data: Uint8Array }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
        const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        // pdf.js se queda con el buffer: se le pasa una copia.
        const task = pdfjs.getDocument({ data: data.slice() });
        destroy = () => void task.destroy();
        const doc = await task.promise;
        const el = box.current;
        if (!el || cancelled) return;
        el.replaceChildren();
        const width = el.clientWidth || 340;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `Página ${i} de ${doc.numPages}`);
          canvas.dataset.testid = 'pdf-page';
          el.append(canvas);
          await page.render({ canvas, viewport: vp }).promise;
        }
        if (!cancelled) setState('ok');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [data]);

  return (
    <div className="pdf-viewer">
      {state === 'loading' && <p className="muted small" role="status">Cargando el PDF…</p>}
      {state === 'error' && <p className="alert error">No se ha podido mostrar el PDF en esta pantalla.</p>}
      <div ref={box} className="pdf-pages" />
    </div>
  );
}
