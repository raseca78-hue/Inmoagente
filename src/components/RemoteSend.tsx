import { useEffect, useState } from 'react';
import { copiarTexto } from '../lib/nativo';
import { makeSignLink, waUrl } from '../lib/remote';
import type { RemoteRequest } from '../lib/types';
import { ErrorBox } from './Fields';

function signMessage(r: RemoteRequest, link: string): string {
  const nombre = r.inmueble.propietario.nombre.trim().split(/\s+/)[0];
  const firma = r.agente.nombreComercial || r.agente.titular;
  return (
    `Hola ${nombre}, te envío la nota de encargo de venta de «${r.inmueble.titulo.trim()}» para que la leas y la firmes desde el móvil.\n\n` +
    `${link}\n\nCuando firmes, me llegará sola.\n\n${firma}`
  );
}

/** Botones para mandar por WhatsApp el enlace de firma de una solicitud (o copiarlo). */
export function RemoteSend({ request }: { request: RemoteRequest }) {
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    makeSignLink(request)
      .then((l) => alive && setLink(l))
      .catch(() => alive && setError('No se ha podido preparar el enlace. Este navegador es demasiado antiguo.'));
    return () => {
      alive = false;
    };
  }, [request]);

  const copy = async () => {
    if (!link) return;
    try {
      await copiarTexto(signMessage(request, link));
      setCopied(true);
    } catch {
      setError('No se ha podido copiar. Mantén pulsado el enlace de abajo para copiarlo.');
    }
  };

  if (error) return <ErrorBox message={error} />;
  if (!link) return <p className="muted" role="status">Preparando enlace…</p>;
  const tel = request.telefono.trim();
  return (
    <div className="list">
      <a className="btn primary block" href={waUrl(tel, signMessage(request, link))} target="_blank" rel="noopener noreferrer">
        Abrir WhatsApp{tel ? ` (${tel})` : ''}
      </a>
      {!tel && <p className="muted small">El propietario no tiene teléfono guardado: elige su chat en WhatsApp.</p>}
      <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje con el enlace'}</button>
    </div>
  );
}
