import { Link } from 'react-router-dom';
import { horaDe, tituloCita } from '../lib/agenda';
import type { Buyer, Cita, Property } from '../lib/types';

/** Una cita en una lista: hora, título y lugar. `dia` se enseña cuando la lista mezcla días. */
export function CitaItem({ cita: c, property: p, buyer: b, dia }: { cita: Cita; property?: Property; buyer?: Buyer; dia?: string }) {
  return (
    <Link to={`/agenda/${c.id}`} className="card-link" data-testid="cita">
      <div className={`card cita${c.hecha ? ' hecha' : ''}`}>
        <span className="hora">{horaDe(c.inicio)}</span>
        <span className="cuerpo">
          <strong>{tituloCita(c, p, b)}</strong>
          {(c.lugar || c.duracionMin) && <span className="muted small">{[`${c.duracionMin} min`, c.lugar].filter(Boolean).join(' · ')}</span>}
        </span>
        {c.hecha ? <span className="badge ok">Hecha</span> : dia ? <span className="badge">{dia}</span> : null}
      </div>
    </Link>
  );
}
