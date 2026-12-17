import { useLiveQuery } from 'dexie-react-hooks';
import { copiarTexto } from '../lib/nativo';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { agentReady, agentSnapshot, getSettings } from '../db/repo';
import { makeCaptacionLink } from '../lib/captacion';
import { ErrorBox } from './Fields';

/** Enlace para que los propietarios te manden los datos de su piso (para WhatsApp, redes o tu web). */
export function EnlaceCaptacion() {
  const settings = useLiveQuery(() => getSettings(db));
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!settings) return null;
  const ok = agentReady(settings) && settings.telefono.trim() !== '';
  const text = (l: string) => `¿Quieres vender o alquilar tu casa? Déjame los datos aquí y te llamo:\n${l}`;
  const prepare = async () => {
    try {
      setLink(await makeCaptacionLink(agentSnapshot(settings)));
    } catch {
      setError('No se ha podido preparar el enlace.');
    }
  };
  const copy = async () => {
    if (!link) return;
    try {
      await copiarTexto(text(link));
      setCopied(true);
    } catch {
      setError('No se ha podido copiar.');
    }
  };
  return (
    <details className="card">
      <summary><strong>Enlace para propietarios</strong> <span className="muted small">· que te manden su piso</span></summary>
      <p className="small">Compártelo por WhatsApp, en redes o en tu web. El propietario rellena los datos de su piso y te llegan por WhatsApp; con un toque lo das de alta.</p>
      {!ok ? (
        <div className="alert warn">Completa en <Link to="/ajustes">Ajustes</Link> tus datos y tu teléfono: a ese número te llegarán los pisos.</div>
      ) : !link ? (
        <button type="button" className="btn secondary block" onClick={prepare}>Crear enlace</button>
      ) : (
        <div className="list">
          <a className="btn primary block" href={`https://wa.me/?text=${encodeURIComponent(text(link))}`} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
          <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Copiado' : 'Copiar mensaje con el enlace'}</button>
          <input className="link-preview" readOnly value={link} aria-label="Enlace para propietarios" onFocus={(e) => e.target.select()} />
        </div>
      )}
      <ErrorBox message={error} />
    </details>
  );
}
