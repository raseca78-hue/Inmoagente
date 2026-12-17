import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { db } from '../db/db';
import { recogerFirmas, type FirmaGuardada } from '../db/recibir';
import { strokesToPng } from '../lib/signature-png';

const CADA_MS = 60_000;

/** Mira si han llegado firmas al abrir la app, al volver a ella y cada minuto, y avisa. */
export function FirmasRecibidas() {
  const { pathname } = useLocation();
  // Quien firma o manda su piso usa la misma web: ahí no hay nada que recoger.
  const agente = !/^\/(firmar|firmar-contrato|captar)$/.test(pathname);
  const [firma, setFirma] = useState<FirmaGuardada | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agente) return;
    let ocupado = false;
    const vistos = new Set<string>();
    const mirar = async () => {
      if (ocupado || document.visibilityState !== 'visible' || !navigator.onLine) return;
      ocupado = true;
      try {
        const r = await recogerFirmas(db, strokesToPng);
        if (r.firmas.length) setFirma(r.firmas[r.firmas.length - 1]);
        const nuevo = r.errores.find((e) => !vistos.has(e));
        if (nuevo) {
          vistos.add(nuevo);
          setError(nuevo);
        }
      } catch {
        // Se vuelve a intentar en la próxima vuelta.
      } finally {
        ocupado = false;
      }
    };
    void mirar();
    const t = window.setInterval(mirar, CADA_MS);
    document.addEventListener('visibilitychange', mirar);
    window.addEventListener('online', mirar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', mirar);
      window.removeEventListener('online', mirar);
    };
  }, [agente]);

  if (!agente || (!firma && !error)) return null;
  const cerrar = () => {
    setFirma(null);
    setError(null);
  };
  return (
    <div className="update-bar" role="status">
      <span>{!firma ? error : firma.motivo ? `${firma.nombre} no está de acuerdo y no ha firmado.` : `Ha llegado la firma de ${firma.nombre}.`}</span>
      <span style={{ display: 'flex', gap: 8 }}>
        {firma && <Link to={firma.ruta} onClick={cerrar} className="bar-btn">Ver</Link>}
        <button type="button" onClick={cerrar}>Cerrar</button>
      </span>
    </div>
  );
}
