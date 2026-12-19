import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation } from 'react-router-dom';
import { db } from '../db/db';
import { Loading, Screen } from '../components/Layout';
import { BlobImage } from '../components/PhotoThumb';
import { IconPlus } from '../components/icons';
import { encargosFirmados } from '../db/subidos';
import { precioPiso } from '../lib/money';
import { EnlaceCaptacion } from '../components/EnlaceCaptacion';

export default function Properties() {
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso;
  const rows = useLiveQuery(async () => {
    const conEncargo = new Set((await encargosFirmados(db)).map((e) => e.propertyId));
    const props = await db.properties.orderBy('updatedAt').reverse().toArray();
    return Promise.all(
      props.map(async (p) => ({
        p,
        cover: await db.photos.where('[propertyId+orden]').between([p.id, -Infinity], [p.id, Infinity]).first(),
        encargo: conEncargo.has(p.id),
      })),
    );
  });

  return (
    <Screen
      title="Pisos"
      action={<Link to="/pisos/nuevo" className="icon-btn" aria-label="Captar piso nuevo"><IconPlus /></Link>}
    >
      {aviso && <div className="alert ok" role="status">{aviso}</div>}
      <EnlaceCaptacion />
      <Link to="/pisos/importar" className="btn secondary block">Importar de Idealista o Fotocasa</Link>
      {!rows && <Loading />}
      {rows && rows.length === 0 && (
        <div className="empty">
          <p>Todavía no has dado de alta ningún piso.</p>
          <Link to="/pisos/nuevo" className="btn primary">Captar el primero</Link>
        </div>
      )}
      <div className="list">
        {rows?.map(({ p, cover, encargo }) => (
          <Link key={p.id} to={`/pisos/${p.id}`} className="card-link">
            <div className="card">
              {cover && <BlobImage blob={cover.blob} alt="" className="cover" />}
              <div className="row">
                <strong>{p.titulo}</strong>
                {p.paraCaptar && !encargo ? <span className="badge">Para captar</span> : <span className={encargo ? 'badge ok' : 'badge warn'}>{encargo ? 'Encargo firmado' : 'Sin encargo'}</span>}
              </div>
              <span className="muted small">
                {[p.localidad, p.precioCents !== undefined && precioPiso(p), p.habitaciones !== undefined && `${p.habitaciones} hab`, p.m2 !== undefined && `${p.m2.toString().replace('.', ',')} m²`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Screen>
  );
}
