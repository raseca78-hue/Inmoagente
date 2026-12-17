import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import { avisoCopia, posponerAvisoCopia } from '../db/copia';
import { hacerCopia } from '../db/copia-archivo';
import { formatDate } from '../lib/dates';
import { ErrorBox } from './Fields';

/** Aviso en Inicio cuando hay firmas o cambios que solo están en este móvil. */
export function CopiaAviso() {
  const aviso = useLiveQuery(() => avisoCopia(db));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!aviso) return null;
  const n = aviso.firmasSinCopia;
  const guardar = async () => {
    setBusy(true);
    setError(null);
    try {
      await hacerCopia();
    } catch {
      setError('No se ha podido crear la copia de seguridad. Inténtalo desde Ajustes.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="alert warn copia-aviso" aria-label="Copia de seguridad pendiente">
      <strong>{n > 0 ? (n === 1 ? 'Tienes 1 firma sin copia de seguridad' : `Tienes ${n} firmas sin copia de seguridad`) : 'Te toca hacer una copia de seguridad'}</strong>
      <span>{aviso.ultima ? `La última es del ${formatDate(aviso.ultima)}.` : 'Aún no has hecho ninguna.'} Si pierdes el móvil, perderás lo que no esté copiado.</span>
      <ErrorBox message={error} />
      <div className="btn-row">
        <button type="button" className="btn dark" onClick={guardar} disabled={busy}>{busy ? 'Preparando…' : 'Guardar copia'}</button>
        <button type="button" className="btn secondary" onClick={() => posponerAvisoCopia(db)} disabled={busy}>Mañana</button>
      </div>
    </section>
  );
}
