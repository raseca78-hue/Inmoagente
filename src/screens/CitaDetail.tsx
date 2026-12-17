import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { deleteCita, marcarCita } from '../db/citas';
import { getSettings, RepoError } from '../db/repo';
import { ErrorBox } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconCalendar, IconPen } from '../components/icons';
import { citaIcs, diaDe, diaLargo, finCita, horaDe, mensajeCita, nombreTipoCita, tituloCita } from '../lib/agenda';
import { shareOrDownload } from '../lib/browser';
import { esNativa } from '../lib/nativo';
import { waUrl } from '../lib/remote';

export default function CitaDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [conLugar, setConLugar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const c = await db.citas.get(id);
    if (!c) return null;
    const [p, b, settings] = await Promise.all([c.propertyId ? db.properties.get(c.propertyId) : undefined, c.buyerId ? db.buyers.get(c.buyerId) : undefined, getSettings(db)]);
    return { c, p, b, settings };
  }, [id]);
  if (data === undefined) return <Screen title="Cita" back="/agenda"><Loading /></Screen>;
  if (data === null) return <NotFound what="La cita" back="/agenda" />;
  const { c, p, b, settings } = data;
  const titulo = tituloCita(c, p, b);
  // Se avisa al cliente; si la cita no tiene cliente, al propietario del piso
  const quien = b ? { nombre: b.nombre, tel: b.telefono } : p ? { nombre: p.propietario.nombre, tel: p.propietario.telefono } : null;
  const dia = diaLargo(diaDe(c.inicio));

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido completar.');
    }
  };
  const calendario = () => run(() => shareOrDownload(new Blob([citaIcs(c, titulo)], { type: 'text/calendar' }), `cita-${diaDe(c.inicio)}.ics`, titulo));
  const borrar = () => {
    if (!window.confirm('¿Borrar esta cita?')) return;
    run(async () => {
      await deleteCita(db, c.id);
      navigate('/agenda', { replace: true });
    });
  };

  return (
    <Screen title={titulo} back="/agenda" action={<Link to={`/agenda/${c.id}/editar`} className="icon-btn" aria-label="Cambiar cita"><IconPen /></Link>}>
      <ErrorBox message={error} />
      <section className="card" aria-label="Datos de la cita">
        <div className="row"><h2>{dia.charAt(0).toUpperCase() + dia.slice(1)}</h2>{c.hecha ? <span className="badge ok">Hecha</span> : <span className="badge">{nombreTipoCita(c.tipo)}</span>}</div>
        <dl className="kv">
          <dt>Hora</dt><dd>{horaDe(c.inicio)} a {horaDe(finCita(c))}</dd>
          {c.lugar && <><dt>Lugar</dt><dd>{c.lugar}</dd></>}
          {p && <><dt>Piso</dt><dd><Link to={`/pisos/${p.id}`}>{p.titulo}</Link></dd></>}
          {b && <><dt>Cliente</dt><dd><Link to={`/compradores/${b.id}`}>{b.nombre}</Link></dd></>}
        </dl>
        {c.notas && <p className="small" style={{ whiteSpace: 'pre-line' }}>{c.notas}</p>}
      </section>

      {quien && quien.tel && (
        <section className="card" aria-label="Confirmar la cita">
          <h2>Confirmar con {quien.nombre || 'el contacto'}</h2>
          {c.lugar && (
            <label className="check">
              <input type="checkbox" checked={conLugar} onChange={(e) => setConLugar(e.target.checked)} />
              <span>Incluir el lugar en el mensaje</span>
            </label>
          )}
          <div className="btn-row">
            <a className="btn primary" href={waUrl(quien.tel, mensajeCita(c, { nombre: quien.nombre, agente: settings.nombreComercial.trim(), piso: p?.titulo, conLugar }))} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a className="btn secondary" href={`tel:${quien.tel.replace(/\s/g, '')}`}>Llamar</a>
          </div>
        </section>
      )}

      <div className="list">
        {c.tipo === 'visita' && p && b && !c.hecha && <Link to={`/visitas/nueva?piso=${p.id}&comprador=${b.id}`} className="btn primary block">Firmar hoja de visita</Link>}
        {c.lugar && <a className="btn secondary block" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.lugar)}`} target="_blank" rel="noopener noreferrer">Cómo llegar</a>}
        <button type="button" className="btn secondary block" onClick={calendario}><IconCalendar size={18} />Añadir al calendario del móvil</button>
        <p className="muted small">{esNativa() ? 'La app ya te avisa una hora antes. Añádela al calendario si quieres verla también allí.' : 'Con el calendario, el móvil te avisa una hora antes. Si cambias la cita aquí, cámbiala también allí.'}</p>
        <button type="button" className={`btn block ${c.hecha ? 'secondary' : 'dark'}`} onClick={() => run(() => marcarCita(db, c.id, !c.hecha))}>{c.hecha ? 'Marcar como pendiente' : 'Marcar como hecha'}</button>
        <button type="button" className="btn danger block" onClick={borrar}>Borrar cita</button>
      </div>
    </Screen>
  );
}
