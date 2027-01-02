import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { deleteBuyer, RepoError } from '../db/repo';
import { subidosDeCliente } from '../db/subidos';
import { SubidoItem } from '../components/SubidoItem';
import { ErrorBox } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconPen } from '../components/icons';
import { MatchesForBuyer } from '../components/Matches';
import { ContratosDe } from '../components/ContratosDe';
import { Seguimiento } from '../components/Seguimiento';
import { formatShort } from '../lib/dates';
import { formatCents } from '../lib/money';

export default function BuyerDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const b = await db.buyers.get(id);
    if (!b) return null;
    const docs = (await db.documents.where('buyerId').equals(id).sortBy('signedAt')).reverse();
    const props = await db.properties.bulkGet(docs.map((d) => d.propertyId));
    const visitas = (await subidosDeCliente(db, b)).filter((s) => s.clase === 'visita');
    return { b, docs, visitas, titles: new Map(props.filter(Boolean).map((p) => [p!.id, p!.titulo])) };
  }, [id]);

  if (data === undefined) return <Screen title="Comprador" back="/compradores"><Loading /></Screen>;
  if (data === null) return <NotFound what="El comprador" back="/compradores" />;
  const { b, docs, visitas, titles } = data;

  const remove = async () => {
    if (!window.confirm(`¿Borrar a ${b.nombre}? No se puede deshacer.`)) return;
    try {
      await deleteBuyer(db, id);
      navigate('/compradores', { replace: true });
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido borrar.');
    }
  };

  return (
    <Screen title={b.nombre} back="/compradores" action={<Link to={`/compradores/${id}/editar`} className="icon-btn" aria-label="Editar comprador"><IconPen /></Link>}>
      <ErrorBox message={error} />
      <section className="card">
        <h2>Contacto</h2>
        <dl className="kv">
          {b.dni && <><dt>DNI/NIE</dt><dd>{b.dni}</dd></>}
          {b.telefono && <><dt>Teléfono</dt><dd><a href={`tel:${b.telefono.replace(/\s/g, '')}`}>{b.telefono}</a></dd></>}
          {b.email && <><dt>Email</dt><dd>{b.email}</dd></>}
          {!b.dni && !b.telefono && !b.email && <><dt>Sin datos</dt><dd /></>}
        </dl>
      </section>
      <section className="card">
        <h2>Qué busca</h2>
        <dl className="kv">
          <dt>Busca</dt><dd>{b.operacion === 'alquiler' ? 'Alquilar' : 'Comprar'}</dd>
          <dt>Zonas</dt><dd>{b.zonas || '—'}</dd>
          <dt>Habitaciones</dt><dd>{b.habMin !== undefined ? `${b.habMin} o más` : '—'}</dd>
          <dt>Presupuesto</dt><dd>{b.presupuestoMaxCents !== undefined ? `hasta ${formatCents(b.presupuestoMaxCents)}` : '—'}</dd>
        </dl>
        {b.anuncio && <p className="small" style={{ overflowWrap: 'anywhere' }}>Preguntó por: {/^https?:\/\//.test(b.anuncio) ? <a href={b.anuncio} target="_blank" rel="noopener noreferrer">{b.anuncio}</a> : b.anuncio}</p>}
        {b.notas && <p className="small" style={{ whiteSpace: 'pre-line' }}>{b.notas}</p>}
      </section>
      <Link to={`/compradores/${id}/responder`} className="btn primary block">Preparar respuesta</Link>
      <Link to={`/agenda/nueva?comprador=${id}`} className="btn secondary block">Dar cita</Link>
      <MatchesForBuyer buyer={b} />
      <Seguimiento buyerId={b.id} />
      <ContratosDe buyer={b} />
      <section className="list" aria-label="Visitas">
        <h2>Visitas firmadas</h2>
        {docs.length + visitas.length === 0 && <p className="muted">Todavía no ha firmado ninguna hoja de visita.</p>}
        {docs.map((d) => (
          <Link key={d.id} to={`/documentos/${d.id}`} className="card-link">
            <div className="card">
              <strong>{titles.get(d.propertyId) ?? 'Piso borrado'}</strong>
              <span className="muted small">Visita: {d.visitAt ? formatShort(d.visitAt) : '—'}{d.notaPrivada ? ` · «${d.notaPrivada}»` : ''}</span>
            </div>
          </Link>
        ))}
        {visitas.map((s) => <SubidoItem key={s.id} s={s} />)}
      </section>
      <Link to={`/visitas/nueva?comprador=${id}`} className="btn primary block">Nueva hoja de visita</Link>
      <Link to={`/subir?cliente=${id}`} className="btn secondary block">Subir un documento ya firmado</Link>
      <button type="button" className="btn danger block" onClick={remove}>Borrar comprador</button>
    </Screen>
  );
}
