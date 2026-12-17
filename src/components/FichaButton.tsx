import { useState } from 'react';
import { db } from '../db/db';
import { agentSnapshot, getSettings, listPhotos } from '../db/repo';
import { blobToDataUrl } from '../db/backup';
import { ErrorBox } from './Fields';
import { IconShare } from './icons';
import { downloadBlob, shareOrDownload } from '../lib/browser';
import type { Property } from '../lib/types';

/** Genera la ficha comercial en PDF (fotos, precio, características) para mandarla a compradores. */
export function FichaButton({ property }: { property: Property }) {
  const [direccionExacta, setDireccionExacta] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const make = async () => {
    const [{ buildFicha, fichaFileName }, settings, photos] = await Promise.all([
      import('../lib/ficha'),
      getSettings(db),
      listPhotos(db, property.id),
    ]);
    const fotos = await Promise.all(photos.slice(0, 7).map(async (ph) => ({ dataUrl: await blobToDataUrl(ph.blob) })));
    const pdf = buildFicha(property, fotos, agentSnapshot(settings), { direccionExacta, fecha: new Date().toISOString(), logoPng: settings.logoPng });
    return { blob: pdf.output('blob'), fileName: fichaFileName(property) };
  };

  const run = async (mode: 'share' | 'download') => {
    setBusy(true);
    setError(null);
    try {
      const { blob, fileName } = await make();
      if (mode === 'share') await shareOrDownload(blob, fileName, property.titulo);
      else downloadBlob(blob, fileName);
    } catch {
      setError('No se ha podido generar la ficha. Si el piso tiene muchas fotos muy grandes, prueba a quitar alguna.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-label="Ficha comercial">
      <h2>Ficha para compradores</h2>
      <p className="muted small">PDF con fotos, precio y características, con tus datos de contacto.</p>
      <label className="check">
        <input type="checkbox" checked={direccionExacta} onChange={(e) => setDireccionExacta(e.target.checked)} />
        <span>Incluir la dirección exacta (si no, solo sale la localidad)</span>
      </label>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => run('share')} disabled={busy}><IconShare />{busy ? 'Generando…' : 'Enviar ficha'}</button>
        <button type="button" className="btn secondary" onClick={() => run('download')} disabled={busy}>Descargar</button>
      </div>
      <ErrorBox message={error} />
    </section>
  );
}
