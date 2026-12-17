import { useCallback, useEffect, useRef, useState } from 'react';
import { dejarEnBuzon, type Buzon } from '../lib/buzon';
import { copiarTexto } from '../lib/nativo';
import { waUrl } from '../lib/remote';
import { ErrorBox } from './Fields';

/**
 * Último paso de quien firma: la firma se manda sola al agente. Si no se puede (sin conexión, enlace antiguo),
 * queda el envío por WhatsApp.
 */
export function EnvioFirma({ buzon, enlace, mensaje, agente, telefono }: { buzon?: Buzon; enlace: string; mensaje: string; agente: string; telefono: string }) {
  const [estado, setEstado] = useState<'enviando' | 'ok' | 'manual'>(buzon ? 'enviando' : 'manual');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviado = useRef(false);

  const enviar = useCallback(async () => {
    if (!buzon) return;
    setEstado('enviando');
    const d = /[?&]d=([A-Za-z0-9_-]+)$/.exec(enlace)?.[1] ?? '';
    setEstado((await dejarEnBuzon(buzon, d)) ? 'ok' : 'manual');
  }, [buzon, enlace]);
  useEffect(() => {
    if (enviado.current) return;
    enviado.current = true;
    void enviar();
  }, [enviar]);

  const copy = async () => {
    try {
      await copiarTexto(mensaje);
      setCopied(true);
    } catch {
      setError('No se ha podido copiar.');
    }
  };

  if (estado === 'enviando') return <div className="card" role="status"><strong>Enviando su firma a {agente}…</strong><span className="muted small">No cierre esta página todavía.</span></div>;
  if (estado === 'ok') {
    return (
      <div className="card" role="status">
        <strong>Su firma ya le ha llegado a {agente}</strong>
        <p className="small">No tiene que hacer nada más. Puede descargar su copia y cerrar esta página.</p>
      </div>
    );
  }
  return (
    <>
      <div className="card">
        <strong>Último paso: envíe su firma a {agente}</strong>
        <p className="small">{buzon ? 'No se ha podido enviar sola. ' : ''}Se abrirá WhatsApp con el mensaje preparado. Solo tiene que pulsar enviar.</p>
      </div>
      <a className="btn primary block" href={waUrl(telefono, mensaje)} target="_blank" rel="noopener noreferrer">Enviar firma por WhatsApp</a>
      <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</button>
      {buzon && <button type="button" className="btn secondary block" onClick={enviar}>Volver a intentarlo sin WhatsApp</button>}
      <ErrorBox message={error} />
    </>
  );
}
