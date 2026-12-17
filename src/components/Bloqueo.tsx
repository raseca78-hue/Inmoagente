import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { bloqueoActivo, desbloquear } from '../lib/nativo';

/** Tiempo que la app puede estar en segundo plano sin volver a pedir Face ID (ir a WhatsApp y volver). */
const GRACIA_MS = 60_000;

/** Tapa la app hasta desbloquearla con Face ID o el código, si está activado en Ajustes. */
export function Bloqueo({ children }: { children: ReactNode }) {
  const [bloqueada, setBloqueada] = useState(bloqueoActivo);
  const salida = useRef(0);
  const pidiendo = useRef(false);

  const pedir = useCallback(() => {
    if (pidiendo.current) return;
    pidiendo.current = true;
    void desbloquear().then((ok) => {
      pidiendo.current = false;
      if (ok) setBloqueada(false);
    });
  }, []);

  useEffect(() => {
    const cambio = () => {
      if (document.visibilityState === 'hidden') salida.current = Date.now();
      else if (bloqueoActivo() && salida.current && !pidiendo.current && Date.now() - salida.current > GRACIA_MS) setBloqueada(true);
    };
    document.addEventListener('visibilitychange', cambio);
    return () => document.removeEventListener('visibilitychange', cambio);
  }, []);
  useEffect(() => {
    if (bloqueada) pedir();
  }, [bloqueada, pedir]);

  // Los datos siguen montados (no se pierde un formulario a medias), pero ni se ven ni se pueden tocar.
  return (
    <>
      <div inert={bloqueada} style={bloqueada ? { visibility: 'hidden', height: '100dvh', overflow: 'hidden' } : undefined}>{children}</div>
      {bloqueada && (
        <div className="bloqueo">
          <h1>InmoAgente</h1>
          <p className="muted">Bloqueada para proteger los datos de tus clientes.</p>
          <button type="button" className="btn primary" onClick={pedir}>Desbloquear</button>
        </div>
      )}
    </>
  );
}
