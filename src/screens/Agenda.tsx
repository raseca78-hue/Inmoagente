import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { ErrorBox } from '../components/Fields';
import { IconPlus } from '../components/icons';
import { Loading, Screen } from '../components/Layout';
import { buildAgenda, EVENT_LABELS, madridDay, monthGrid, type AgendaItem } from '../lib/agenda';

const dayFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
const monthFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const timeFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

export default function Agenda() {
  const [view, setView] = useState<'mes' | 'lista'>('mes');
  const [past, setPast] = useState(false);
  const [month, setMonth] = useState(() => madridDay(new Date().toISOString()).slice(0, 7));
  const [selected, setSelected] = useState(() => madridDay(new Date().toISOString()));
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
        <button type="button" className={`btn ${view === 'mes' ? 'primary' : 'secondary'}`} style={{ flex: 1 }} aria-pressed={view === 'mes'} onClick={() => setView('mes')}>Mes</button>
        <button type="button" className={`btn ${view === 'lista' ? 'primary' : 'secondary'}`} style={{ flex: 1 }} aria-pressed={view === 'lista'} onClick={() => setView('lista')}>Lista</button>
      </div>
      {view === 'mes' && <MonthView data={data} today={startOfToday} month={month} setMonth={setMonth} selected={selected} setSelected={setSelected} />}
      {view === 'lista' && (<>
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
      </>)}
    </Screen>
  );
}

function DayList({ items }: { items: AgendaItem[] }) {
  return (
    <div className="list">
      {items.map((it) => (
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
    </div>
  );
}

function MonthView({ data, today, month, setMonth, selected, setSelected }: {
  data: AgendaItem[]; today: string; month: string; setMonth: (m: string) => void; selected: string; setSelected: (d: string) => void;
}) {
  const [y, m] = month.split('-').map(Number);
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const byDay = new Map<string, AgendaItem[]>();
  for (const it of data) {
    const d = madridDay(it.at);
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  }
  const dayItems = byDay.get(selected) ?? [];
  return (
    <>
      <div className="card">
        <div className="row">
          <button type="button" className="btn secondary" style={{ minHeight: 44 }} aria-label="Mes anterior" onClick={() => shift(-1)}>‹</button>
          <strong style={{ textTransform: 'capitalize' }}>{monthFmt.format(new Date(Date.UTC(y, m - 1, 1)))}</strong>
          <button type="button" className="btn secondary" style={{ minHeight: 44 }} aria-label="Mes siguiente" onClick={() => shift(1)}>›</button>
        </div>
        <div role="grid" aria-label="Calendario" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 8, textAlign: 'center' }}>
          {WEEK.map((w) => <span key={w} className="muted small">{w}</span>)}
          {monthGrid(y, m).map((cell, i) => {
            if (!cell) return <span key={`b${i}`} />;
            const n = byDay.get(cell)?.length ?? 0;
            const sel = cell === selected;
            return (
              <button
                key={cell}
                type="button"
                role="gridcell"
                aria-label={`${Number(cell.slice(8))}${n ? `, ${n} cita${n > 1 ? 's' : ''}` : ''}`}
                aria-pressed={sel}
                onClick={() => setSelected(cell)}
                style={{
                  minHeight: 44, borderRadius: 10, border: cell === today ? '2px solid var(--accent)' : '1px solid var(--line)',
                  background: sel ? 'var(--accent)' : 'var(--card)', color: sel ? '#fff' : 'inherit', position: 'relative', font: 'inherit',
                }}
              >
                {Number(cell.slice(8))}
                {n > 0 && <span aria-hidden style={{ position: 'absolute', bottom: 4, left: '50%', width: 6, height: 6, marginLeft: -3, borderRadius: 3, background: sel ? '#fff' : 'var(--accent)' }} />}
              </button>
            );
          })}
        </div>
      </div>
      <h2 style={{ textTransform: 'capitalize' }}>{dayFmt.format(new Date(`${selected}T12:00:00Z`))}</h2>
      {dayItems.length === 0 ? <p className="muted small">Nada apuntado este día.</p> : <DayList items={dayItems} />}
      <Link to={`/agenda/nueva?dia=${selected}`} className="btn secondary block">Añadir cita este día</Link>
    </>
  );
}
