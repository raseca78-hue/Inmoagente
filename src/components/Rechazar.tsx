import { useState } from 'react';
import { EnvioFirma } from './EnvioFirma';
import { ErrorBox, TextArea } from './Fields';
import type { Buzon } from '../lib/buzon';
import { makeRechazoLink, MAX_MOTIVO } from '../lib/envios';

interface Props {
  id: string;
  /** Qué no acepta: «la nota de encargo», «el contrato de arrendamiento»… */
  documento: string;
  nombre: string;
  agente: string;
  telefono: string;
  buzon?: Buzon;
  /** Para que la pantalla oculte el documento y la firma. */
  onRechazado: () => void;
}

/** Quien recibe el documento puede decir que no está de acuerdo y por qué. Al agente le llega como una firma. */
export function Rechazar({ id, documento, nombre, agente, telefono, buzon, onRechazado }: Props) {
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [envio, setEnvio] = useState<{ enlace: string; mensaje: string } | null>(null);

  const enviar = async () => {
    const m = motivo.trim();
    if (!m) return setError('Escriba qué habría que cambiar.');
    if (m.length > MAX_MOTIVO) return setError(`Como mucho ${MAX_MOTIVO} letras.`);
    try {
      const enlace = await makeRechazoLink({ id, at: new Date().toISOString(), motivo: m });
      setEnvio({ enlace, mensaje: `Soy ${nombre}. No estoy de acuerdo con ${documento}: ${m}\n\nAbre este enlace para anotarlo en la app:\n\n${enlace}` });
      onRechazado();
      window.scrollTo(0, 0);
    } catch {
      setError('No se ha podido preparar la respuesta. Inténtelo de nuevo.');
    }
  };

  if (envio) {
    return (
      <>
        <div className="alert warn" role="status">No ha firmado. {agente} sabrá el motivo y podrá cambiar el documento.</div>
        <div className="card"><strong className="small">Su respuesta</strong><p className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{motivo.trim()}</p></div>
        <EnvioFirma que="respuesta" buzon={buzon} enlace={envio.enlace} mensaje={envio.mensaje} agente={agente} telefono={telefono} />
      </>
    );
  }
  if (!open) return <button type="button" className="btn secondary block" onClick={() => setOpen(true)}>No estoy de acuerdo</button>;
  return (
    <section className="card" aria-label="No estoy de acuerdo">
      <h2>No estoy de acuerdo</h2>
      <TextArea label="¿Qué habría que cambiar?" value={motivo} onChange={(v) => { setMotivo(v); setError(null); }} placeholder="Por ejemplo: el precio que hablamos era otro." />
      <ErrorBox message={error} />
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={() => setOpen(false)}>Cancelar</button>
        <button type="button" className="btn primary" onClick={enviar}>Enviar sin firmar</button>
      </div>
    </section>
  );
}

/** El enlace ya no vale: se dice cuándo caducó y cómo pedir otro. */
export function Caducado({ caducaEl, agente, pedirUrl }: { caducaEl: string; agente: string; pedirUrl: string }) {
  return (
    <>
      <div className="alert warn" role="status">Este enlace caducó el {caducaEl}. Ya no se puede firmar con él.</div>
      <a className="btn primary block" href={pedirUrl} target="_blank" rel="noopener noreferrer">Pedir otro enlace a {agente}</a>
    </>
  );
}
