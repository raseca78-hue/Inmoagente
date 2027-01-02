import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { respuestaConsulta } from '../db/consultas';
import { actividadesDe, addActividad, deleteActividad, marcarHecho, posponer } from '../db/actividades';
import { RepoError } from '../db/repo';
import { addDays, diaText, formatShort, todayMadrid } from '../lib/dates';
import { waUrl } from '../lib/remote';
import { TIPOS_ACTIVIDAD, type Actividad, type TipoActividad } from '../lib/types';
import { ErrorBox, TextArea } from './Fields';

const nombreTipo = (t: TipoActividad) => TIPOS_ACTIVIDAD.find((x) => x.tipo === t)?.nombre ?? t;


/** Historial de un cliente o un piso y formulario para apuntar lo que pasa y cuándo volver a contactar. */
export function Seguimiento({ buyerId, propertyId }: { buyerId?: string; propertyId?: string }) {
  const list = useLiveQuery(() => actividadesDe(db, { buyerId, propertyId }), [buyerId, propertyId]);
  const [tipo, setTipo] = useState<TipoActividad>('llamada');
  const [texto, setTexto] = useState('');
  const [cuando, setCuando] = useState<'no' | '1' | '3' | '7' | 'otro'>('no');
  const [otro, setOtro] = useState('');
  const [siguiente, setSiguiente] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const hoy = todayMadrid();
    const recordarEl = cuando === 'no' ? undefined : cuando === 'otro' ? otro : addDays(hoy, Number(cuando));
    if (cuando === 'otro' && !otro) return setError('Elige el día del recordatorio.');
    setBusy(true);
    setError(null);
    try {
      await addActividad(db, { tipo, texto, buyerId, propertyId, recordarEl, siguiente });
      setTexto('');
      setSiguiente('');
      setCuando('no');
      setOtro('');
      setSaved(true);
    } catch (err) {
      setError(err instanceof RepoError ? err.message : 'No se ha podido guardar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="list" aria-label="Seguimiento">
      <h2>Seguimiento</h2>
      <form className="card" onSubmit={submit} noValidate>
        <div className="seg" role="group" aria-label="Tipo de contacto">
          {TIPOS_ACTIVIDAD.map((t) => (
            <label key={t.tipo}><input type="radio" name={`tipo-${buyerId ?? propertyId}`} checked={tipo === t.tipo} onChange={() => setTipo(t.tipo)} />{t.nombre}</label>
          ))}
        </div>
        <TextArea label="Qué ha pasado" rows={2} value={texto} onChange={(v) => { setTexto(v); setSaved(false); setError(null); }} placeholder="Le interesa, pero quiere ver el piso con su pareja" dictado />
        <div className="field">
          <label htmlFor="act-cuando">Volver a contactar</label>
          <select id="act-cuando" value={cuando} onChange={(e) => setCuando(e.target.value as typeof cuando)}>
            <option value="no">Sin recordatorio</option>
            <option value="1">Mañana</option>
            <option value="3">En 3 días</option>
            <option value="7">En una semana</option>
            <option value="otro">Otro día…</option>
          </select>
        </div>
        {cuando === 'otro' && (
          <div className="field">
            <label htmlFor="act-dia">Día</label>
            <input id="act-dia" type="date" value={otro} min={todayMadrid()} onChange={(e) => setOtro(e.target.value)} />
          </div>
        )}
        {cuando !== 'no' && (
          <div className="field">
            <label htmlFor="act-sig">Qué hay que hacer ese día</label>
            <input id="act-sig" value={siguiente} onChange={(e) => setSiguiente(e.target.value)} placeholder="Llamar para cerrar la segunda visita" />
          </div>
        )}
        <ErrorBox message={error} />
        {saved && <span className="small" role="status" style={{ color: 'var(--ok)' }}>Apuntado.</span>}
        <button type="submit" className="btn secondary block" disabled={busy}>Apuntar</button>
      </form>
      {list?.length === 0 && <p className="muted">Aún no has apuntado nada.</p>}
      {list?.map((a) => <ActividadItem key={a.id} a={a} />)}
    </section>
  );
}

function ActividadItem({ a }: { a: Actividad }) {
  const pend = a.recordarEl && !a.hecho;
  const remove = async () => {
    if (window.confirm('¿Borrar esta anotación?')) await deleteActividad(db, a.id);
  };
  return (
    <div className="card" data-testid="actividad">
      <div className="row">
        <strong className="small">{nombreTipo(a.tipo)} · {formatShort(a.fecha)}</strong>
        <button type="button" className="link-btn danger" onClick={remove} aria-label="Borrar anotación">Borrar</button>
      </div>
      {a.texto && <p className="small" style={{ margin: 0, whiteSpace: 'pre-line' }}>{a.texto}</p>}
      {a.recordarEl && (
        <div className="row">
          <span className={`badge ${pend ? 'warn' : 'ok'}`}>{pend ? `Recordar ${diaText(a.recordarEl)}` : 'Hecho'}{a.siguiente ? `: ${a.siguiente}` : ''}</span>
          {pend && <button type="button" className="link-btn" onClick={() => marcarHecho(db, a.id)}>Hecho</button>}
        </div>
      )}
    </div>
  );
}

/** «Para hoy» en Inicio: recordatorios de hoy y atrasados, con botones para llamar o escribir. */
export function ParaHoy() {
  const data = useLiveQuery(async () => {
    const hoy = todayMadrid();
    const items = await db.actividades.where('[hecho+recordarEl]').between([0, ''], [0, hoy], true, true).toArray();
    const buyers = await db.buyers.bulkGet(items.map((a) => a.buyerId ?? ''));
    const props = await db.properties.bulkGet(items.map((a) => a.propertyId ?? ''));
    const ag = await db.settings.get('agent');
    return { hoy, agente: ag?.titular || ag?.nombreComercial || '', items: items.map((a, i) => ({ a, b: buyers[i], p: props[i] })) };
  });
  if (!data || data.items.length === 0) return null;
  return (
    <section className="list" aria-label="Para hoy">
      <h2>Para hoy ({data.items.length})</h2>
      {data.items.map(({ a, b, p }) => {
        const nombre = b?.nombre ?? p?.propietario.nombre ?? p?.titulo ?? '—';
        const tel = b?.telefono || p?.propietario.telefono || '';
        const link = b ? `/compradores/${b.id}` : p ? `/pisos/${p.id}` : '/';
        const atrasado = a.recordarEl! < data.hoy;
        return (
          <div key={a.id} className="card" data-testid="para-hoy">
            <div className="row">
              <Link to={link}><strong>{nombre}</strong></Link>
              <span className={`badge ${atrasado ? 'warn' : ''}`}>{atrasado ? `Desde ${diaText(a.recordarEl!, data.hoy)}` : 'Hoy'}</span>
            </div>
            <span className="small">{a.siguiente || a.texto || nombreTipo(a.tipo)}</span>
            {p && b && <span className="muted small">{p.titulo}</span>}
            <div className="btn-row">
              {tel ? <a className="btn secondary" href={`tel:${tel.replace(/\s/g, '')}`}>Llamar</a> : <span />}
              {tel ? <a className="btn secondary" href={waUrl(tel, respuestaConsulta(a, nombre, data.agente, p?.titulo))} target="_blank" rel="noopener noreferrer">WhatsApp</a> : <span />}
            </div>
            {b && <Link to={`/compradores/${b.id}/responder?aviso=${a.id}`} className="btn secondary block">Preparar respuesta</Link>}
            <div className="btn-row">
              <button type="button" className="btn primary" onClick={() => marcarHecho(db, a.id)}>Hecho</button>
              <button type="button" className="btn secondary" onClick={() => posponer(db, a.id, 1)}>Mañana</button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
