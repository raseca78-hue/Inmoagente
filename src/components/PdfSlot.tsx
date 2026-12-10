import { useState } from 'react';
import { PdfViewer } from './PdfViewer';

/** Hueco del PDF dentro de la vista del presupuesto: cargando, error, botón para verlo o el visor abierto. */
export function PdfSlot({ bytes, error, paginas, open: startOpen = false }: { bytes: Uint8Array | null; error: string | null; paginas: number; open?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  if (error) return <div className="alert error" role="alert">{error}</div>;
  if (!bytes) return <p className="muted small" role="status">Cargando el PDF…</p>;
  if (!open) {
    return (
      <button type="button" className="btn secondary block" onClick={() => setOpen(true)}>
        Ver el PDF ({paginas} {paginas === 1 ? 'página' : 'páginas'})
      </button>
    );
  }
  return <PdfViewer data={bytes} />;
}
