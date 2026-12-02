import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { Loading, Screen } from '../components/Layout';
import { IconPlus } from '../components/icons';
import { formatCents } from '../lib/money';

export default function Buyers() {
  const [q, setQ] = useState('');
  const buyers = useLiveQuery(() => db.buyers.orderBy('nombre').toArray());
  const term = q.trim().toLowerCase();
  const filtered = buyers?.filter((b) => !term || `${b.nombre} ${b.zonas} ${b.telefono}`.toLowerCase().includes(term));

  return (
    <Screen title="Compradores" action={<Link to="/compradores/nuevo" className="icon-btn" aria-label="Añadir comprador"><IconPlus /></Link>}>
      {buyers && buyers.length > 0 && (
        <div className="field">
          <label htmlFor="buscar" className="visually-hidden">Buscar comprador</label>
          <input id="buscar" type="search" placeholder="Buscar por nombre, zona o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {!buyers && <Loading />}
      {buyers && buyers.length === 0 && (
        <div className="empty">
          <p>Apunta aquí a los compradores y lo que buscan.</p>
          <Link to="/compradores/nuevo" className="btn primary">Añadir comprador</Link>
          <Link to="/compradores/importar" className="btn secondary">Importar una consulta</Link>
        </div>
      )}
      {filtered && buyers && buyers.length > 0 && filtered.length === 0 && <p className="muted">Ningún comprador coincide con «{q}».</p>}
      {buyers && buyers.length > 0 && <Link to="/compradores/importar" className="btn secondary block">Importar una consulta (Idealista…)</Link>}
      <div className="list">
        {filtered?.map((b) => (
          <Link key={b.id} to={`/compradores/${b.id}`} className="card-link">
            <div className="card">
              <div className="row"><strong>{b.nombre}</strong>{b.operacion === 'alquiler' && <span className="badge">Alquiler</span>}</div>
              <span className="muted small">
                {[b.habMin !== undefined && `${b.habMin}+ hab`, b.zonas, b.presupuestoMaxCents !== undefined && `hasta ${formatCents(b.presupuestoMaxCents)}`]
                  .filter(Boolean)
                  .join(' · ') || 'Sin preferencias apuntadas'}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Screen>
  );
}
