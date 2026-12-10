import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { leerPdf } from '../db/contratos';
import { RepoError } from '../db/repo';
import { PdfSlot } from './PdfSlot';

/** PDF guardado en el móvil: se carga y se enseña al pulsar «Ver el PDF». */
export function PdfGuardado({ sha256, paginas, open }: { sha256: string; paginas: number; open?: boolean }) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    leerPdf(db, sha256).then((b) => !off && setBytes(b), (e) => !off && setError(e instanceof RepoError ? e.message : 'No se puede abrir el PDF.'));
    return () => { off = true; };
  }, [sha256]);
  return <PdfSlot bytes={bytes} error={error} paginas={paginas} open={open} />;
}
