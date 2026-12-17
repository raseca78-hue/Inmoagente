import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { getSettings } from '../db/repo';
import { buyersForProperty, offerMessage, propertiesForBuyer } from '../lib/matching';
import { precioPiso } from '../lib/money';
import { waUrl } from '../lib/remote';
import type { Buyer, Property } from '../lib/types';

async function visitedPairs(): Promise<Set<string>> {
  const visitas = await db.documents.where('kind').equals('visita').toArray();
  return new Set(visitas.map((d) => `${d.propertyId}|${d.buyerId}`));
}

function OfferButton({ property, buyer, agente }: { property: Property; buyer: Buyer; agente: string }) {
  if (!buyer.telefono.trim()) {
    return <Link to={`/compradores/${buyer.id}/editar`} className="small">Añadir su teléfono para escribirle</Link>;
  }
  return (
    <a
      className="btn primary"
      style={{ minHeight: 44, fontSize: 15 }}
      href={waUrl(buyer.telefono, offerMessage(property, buyer, agente))}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Ofrecer por WhatsApp a ${buyer.nombre}`}
    >
      Ofrecer por WhatsApp
    </a>
  );
}

function Reasons({ motivos, avisos, yaVisitado }: { motivos: string[]; avisos: string[]; yaVisitado: boolean }) {
  return (
    <>
      <span className="muted small">{motivos.join(' · ')}</span>
      {avisos.map((a) => <span key={a} className="small" style={{ color: 'var(--warn)' }}>{a}</span>)}
      {yaVisitado && <span className="badge">Ya lo ha visitado</span>}
    </>
  );
}

/** En la ficha del piso: compradores a los que ofrecérselo. */
export function MatchesForProperty({ property }: { property: Property }) {
  const data = useLiveQuery(async () => {
    const [buyers, visitados, settings] = await Promise.all([db.buyers.toArray(), visitedPairs(), getSettings(db)]);
    const vis = new Set([...visitados].filter((k) => k.startsWith(`${property.id}|`)).map((k) => k.split('|')[1]));
    return { matches: buyersForProperty(property, buyers, vis), agente: settings.nombreComercial || settings.titular || 'tu agente' };
  }, [property]);
  if (!data) return null;
  return (
    <section className="list" aria-label="Compradores que encajan">
      <h2>Compradores que encajan ({data.matches.length})</h2>
      {data.matches.length === 0 && <p className="muted small">Ningún comprador apuntado busca algo así todavía.</p>}
      {data.matches.map((m) => (
        <div key={m.buyer.id} className="card">
          <Link to={`/compradores/${m.buyer.id}`}><strong>{m.buyer.nombre}</strong></Link>
          <Reasons motivos={m.motivos} avisos={m.avisos} yaVisitado={m.yaVisitado} />
          <OfferButton property={property} buyer={m.buyer} agente={data.agente} />
        </div>
      ))}
    </section>
  );
}

/** En la ficha del comprador: pisos que le pueden interesar. */
export function MatchesForBuyer({ buyer }: { buyer: Buyer }) {
  const data = useLiveQuery(async () => {
    const [properties, visitados, settings] = await Promise.all([db.properties.toArray(), visitedPairs(), getSettings(db)]);
    const vis = new Set([...visitados].filter((k) => k.endsWith(`|${buyer.id}`)).map((k) => k.split('|')[0]));
    return { matches: propertiesForBuyer(buyer, properties, vis), agente: settings.nombreComercial || settings.titular || 'tu agente' };
  }, [buyer]);
  if (!data) return null;
  return (
    <section className="list" aria-label="Pisos que le encajan">
      <h2>Pisos que le encajan ({data.matches.length})</h2>
      {data.matches.length === 0 && <p className="muted small">Ninguno de tus pisos encaja con lo que busca.</p>}
      {data.matches.map((m) => (
        <div key={m.property.id} className="card">
          <Link to={`/pisos/${m.property.id}`}>
            <strong>{m.property.titulo}</strong>
          </Link>
          <span className="small">{[m.property.localidad, m.property.precioCents !== undefined && precioPiso(m.property)].filter(Boolean).join(' · ')}</span>
          <Reasons motivos={m.motivos} avisos={m.avisos} yaVisitado={m.yaVisitado} />
          <OfferButton property={m.property} buyer={buyer} agente={data.agente} />
        </div>
      ))}
    </section>
  );
}

/** En Inicio: pisos con compradores a los que aún no se les ha enseñado. */
export function MatchesSummary() {
  const rows = useLiveQuery(async () => {
    const [properties, buyers, visitados] = await Promise.all([db.properties.orderBy('updatedAt').reverse().toArray(), db.buyers.toArray(), visitedPairs()]);
    return properties
      .map((p) => {
        const vis = new Set(buyers.filter((b) => visitados.has(`${p.id}|${b.id}`)).map((b) => b.id));
        return { p, n: buyersForProperty(p, buyers, vis).filter((m) => !m.yaVisitado).length };
      })
      .filter((r) => r.n > 0)
      .slice(0, 3);
  });
  if (!rows || rows.length === 0) return null;
  return (
    <section className="list" aria-label="Coincidencias">
      {rows.map(({ p, n }) => (
        <Link key={p.id} to={`/pisos/${p.id}`} className="card-link">
          <div className="card match-banner">
            <span className="small" style={{ fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#d6ecee' }}>Coincidencias</span>
            <span style={{ fontWeight: 600 }}>{p.titulo} encaja con {n} {p.operacion === 'alquiler' ? (n === 1 ? 'interesado' : 'interesados') : n === 1 ? 'comprador' : 'compradores'}</span>
            <span className="small" style={{ color: '#d6ecee' }}>Toca para ofrecérselo por WhatsApp</span>
          </div>
        </Link>
      ))}
    </section>
  );
}
