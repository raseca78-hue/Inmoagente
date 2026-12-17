import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { dayText } from '../lib/contratos';
import type { DocSubido } from '../lib/types';

/** Tarjeta de un documento firmado que se subió en PDF. */
export function SubidoItem({ s }: { s: DocSubido }) {
  const piso = useLiveQuery(async () => (s.propertyId ? (await db.properties.get(s.propertyId))?.titulo : undefined), [s.propertyId]);
  return (
    <Link to={`/subidos/${s.id}`} className="card-link" data-testid="subido-item">
      <div className="card">
        <div className="row"><strong>{s.titulo}</strong><span className="badge ok">Firmado</span></div>
        <span className="muted small">{[piso, s.personas.map((p) => p.nombre).join(' · '), dayText(s.firmadoEl), 'PDF subido'].filter(Boolean).join(' · ')}</span>
      </div>
    </Link>
  );
}
