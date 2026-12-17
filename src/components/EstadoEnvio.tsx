import { formatDate, formatDateTime } from '../lib/dates';
import { diasSinFirmar, estadoEnvio } from '../lib/envios';
import type { Seguimiento } from '../lib/types';

const ETIQUETAS = { rechazado: 'No está de acuerdo', caducado: 'Enlace caducado', recordar: 'Recuérdaselo', esperando: 'Sin firmar' } as const;

export function EnvioBadge({ s, enviadoAt }: { s: Seguimiento; enviadoAt: string }) {
  const e = estadoEnvio(s, enviadoAt);
  return <span className={`badge ${e === 'rechazado' || e === 'caducado' ? 'mal' : 'warn'}`}>{ETIQUETAS[e]}</span>;
}

/** Explica en una línea qué pasa con un enlace enviado. */
export function EnvioDetalle({ s, enviadoAt, nombre }: { s: Seguimiento; enviadoAt: string; nombre: string }) {
  const e = estadoEnvio(s, enviadoAt);
  if (e === 'rechazado') {
    return (
      <div className="alert warn">
        <strong>{nombre} no está de acuerdo</strong> <span className="small">({formatDateTime(s.rechazo!.at)})</span>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>«{s.rechazo!.motivo}»</p>
      </div>
    );
  }
  if (e === 'caducado') return <span className="small">El enlace caducó el {formatDate(s.caducaAt!)} sin firmar. Envíale uno nuevo.</span>;
  const dias = diasSinFirmar(s, enviadoAt);
  return (
    <span className="muted small">
      {e === 'recordar' ? `Lleva ${dias} días sin firmar. ` : ''}{s.caducaAt ? `El enlace vale hasta el ${formatDate(s.caducaAt)}.` : ''}
    </span>
  );
}
