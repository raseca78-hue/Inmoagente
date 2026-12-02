import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { ErrorBox } from '../components/Fields';
import { IconPlus } from '../components/icons';
import { Loading, Screen } from '../components/Layout';
import { buildAgenda, EVENT_LABELS, madridDay } from '../lib/agenda';

const dayFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

export default function Agenda() {
  const [past, setPast] = useState(false);
  const [startOfToday] = useState(() => madridDay(new Date().toISOString()));
  const data = useLiveQuery(async () => {
    const [eventos, docs, props] = await Promise.all([db.eventos.toArray(), db.documents.toArray(), db.properties.toArray()]);
    return buildAgenda(eventos, docs, new Map(props.map((p) => [p.id, p.titulo])));
  });

  if (!data) return <Screen title="Agenda"><Loading /></Screen>;
  const items = data.filter((i) => (past ? madridDay(i.at) < startOfToday : madridDay(i.at) >= startOfToday));
  if (past) items.reverse();
  const days = new Map<string, typeof items>();
  for (const it of items) {
    const d = madridDay(it.at);
    days.set(d, [...(days.get(d) ?? []), it]);
  }

  return (
    <Screen title="Agenda" action={<Link to="/agenda/nueva" className="icon-btn" aria-label="Nueva cita"><IconPlus /></Link>}>
      <ErrorBox message={null} />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className={`btn ${past ? 'secondary' : 'primary'}`} style={{ flex: 1 }} aria-pressed={!past} onClick={() => setPast(false)}>Próximas</button>
        <button type="button" className={`btn ${past ? 'primary' : 'secondary'}`} style={{ flex: 1 }} aria-pressed={past} onClick={() => setPast(true)}>Pasadas</button>
      </div>
      {items.length === 0 && (
        <div className="empty">
          <p>{past ? 'No hay citas pasadas.' : 'No tienes citas próximas.'}</p>
          {!past && <Link to="/agenda/nueva" className="btn primary">Añadir una cita</Link>}
        </div>
      )}
      {[...days].map(([day, list]) => (
        <section key={day} className="list" aria-label={day}>
          <h2 style={{ textTransform: 'capitalize' }}>{dayFmt.format(new Date(list[0].at))}</h2>
          {list.map((it) => (
            <Link key={it.key} to={it.to} className="card-link">
              <div className="card">
                <div className="row">
                  <strong>{timeFmt.format(new Date(it.at))} · {it.titulo}</strong>
                  <span className="badge">{EVENT_LABELS[it.tipo]}</span>
                </div>
                {it.detalle && <span className="muted small">{it.detalle}</span>}
              </div>
            </Link>
          ))}
        </section>
      ))}
    </Screen>
  );
}
