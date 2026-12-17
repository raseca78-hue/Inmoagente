import { useEffect, useState } from 'react';
import { copiarTexto } from '../lib/nativo';
import { db } from '../db/db';
import { marcarSolicitudEnviada } from '../db/repo';
import { textoCaduca } from '../lib/envios';
import { makeSignLink, waUrl } from '../lib/remote';
import type { RemoteRequest } from '../lib/types';
import { ErrorBox } from './Fields';

function signMessage(r: RemoteRequest, link: string, recordar: boolean): string {
  const nombre = r.inmueble.propietario.nombre.trim().split(/\s+/)[0];
  const firma = r.agente.nombreComercial || r.agente.titular;
  return (
    (recordar
      ? `Hola ${nombre}, te recuerdo que tienes pendiente de firmar la nota de encargo de «${r.inmueble.titulo.trim()}». Puedes leerla y firmarla desde el móvil, o decirme qué cambiarías:\n\n`
      : `Hola ${nombre}, te envío la nota de encargo de «${r.inmueble.titulo.trim()}» para que la leas y la firmes desde el móvil.\n\n`) +
    `${link}\n\nCuando firmes, me llegará sola. ${textoCaduca(r.caducaAt).replace('firmarlo', 'firmarla')}`.trimEnd() + `\n\n${firma}`
  );
}

/** Botones para mandar por WhatsApp el enlace de firma de una solicitud (o copiarlo). */
export function RemoteSend({ request, recordar = false }: { request: RemoteRequest; recordar?: boolean }) {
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

  const enviada = () => {
    if (recordar) void marcarSolicitudEnviada(db, request.id);
  };
  const copy = async () => {
    if (!link) return;
    try {
      await copiarTexto(signMessage(request, link, recordar));
      setCopied(true);
      enviada();
    } catch {
      setError('No se ha podido copiar. Mantén pulsado el enlace de abajo para copiarlo.');
    }
  };

  if (error) return <ErrorBox message={error} />;
  if (!link) return <p className="muted" role="status">Preparando enlace…</p>;
  const tel = request.telefono.trim();
  return (
    <div className="list">
      <a className="btn primary block" href={waUrl(tel, signMessage(request, link, recordar))} onClick={enviada} target="_blank" rel="noopener noreferrer">
        Abrir WhatsApp{tel ? ` (${tel})` : ''}
      </a>
      {!tel && <p className="muted small">El propietario no tiene teléfono guardado: elige su chat en WhatsApp.</p>}
      <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje con el enlace'}</button>
    </div>
  );
}
