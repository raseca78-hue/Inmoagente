import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { contratoLabel, createContrato, pendientesDeFirma } from '../db/contratos';
import { RepoError } from '../db/repo';
import { SubidoItem } from '../components/SubidoItem';
import { ErrorBox } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { IconPlus } from '../components/icons';
import { CONTRACT_KINDS, type ContractKind } from '../lib/contratos';
import { formatShort } from '../lib/dates';
import { estadoEnvio } from '../lib/envios';
import type { Contrato } from '../lib/types';

export function EstadoBadge({ c }: { c: Contrato }) {
  if (c.estado === 'firmado') return <span className="badge ok">Firmado</span>;
  if (c.estado === 'firmando') {
    const falta = pendientesDeFirma(c).length;
    const estados = c.envios.map((e) => estadoEnvio(e, e.at));
    if (estados.includes('rechazado')) return <span className="badge mal">No está de acuerdo</span>;
    if (estados.includes('caducado')) return <span className="badge mal">Enlace caducado</span>;
    if (estados.includes('recordar')) return <span className="badge warn">Recuérdaselo</span>;
    return <span className="badge warn">{falta === 1 ? 'Falta 1 firma' : `Faltan ${falta} firmas`}</span>;
  }
  return <span className="badge">Borrador</span>;
}

export function ContratoItem({ c }: { c: Contrato }) {
  const partes = c.partes.map((p) => p.nombre.trim()).filter(Boolean).join(' · ');
  return (
    <Link to={`/contratos/${c.id}`} className="card-link" data-testid="contrato-item">
      <div className="card">
        <div className="row">
          <strong>{contratoLabel(c)}</strong>
          <EstadoBadge c={c} />
        </div>
        <span className="muted small">{partes || 'Sin partes'} · {formatShort(c.updatedAt)}</span>
      </div>
    </Link>
  );
}

export default function Contratos() {
  const all = useLiveQuery(() => db.contratos.orderBy('updatedAt').reverse().toArray());
  const subidos = useLiveQuery(async () => (await db.subidos.orderBy('firmadoEl').reverse().toArray()).filter((s) => s.clase === 'contrato'));
  const [filtro, setFiltro] = useState<'todos' | 'firmando' | 'firmado' | 'borrador'>('todos');
  if (!all || !subidos) return <Screen title="Contratos"><Loading /></Screen>;
  const list = filtro === 'todos' ? all : all.filter((c) => c.estado === filtro);
  const firmadosFuera = filtro === 'todos' || filtro === 'firmado' ? subidos : [];
  const total = all.length + subidos.length;
  return (
    <Screen title="Contratos" action={<Link to="/contratos/nuevo" className="icon-btn" aria-label="Nuevo contrato"><IconPlus /></Link>}>
      <Link to="/contratos/nuevo" className="btn primary block"><IconPlus />Nuevo contrato</Link>
      <Link to="/subir" className="btn secondary block">Subir uno ya firmado</Link>
      {total > 0 && (
        <div className="seg" role="group" aria-label="Filtrar contratos">
          {([['todos', 'Todos'], ['firmando', 'Esperando firmas'], ['firmado', 'Firmados'], ['borrador', 'Borradores']] as const).map(([k, l]) => (
            <label key={k}><input type="radio" name="filtro" checked={filtro === k} onChange={() => setFiltro(k)} />{l}</label>
          ))}
        </div>
      )}
      {list.length + firmadosFuera.length === 0 ? (
        <div className="empty"><p>{total === 0 ? 'Aún no tienes contratos. Crea uno de alquiler, arras o reserva y mándalo a firmar.' : 'No hay contratos con ese filtro.'}</p></div>
      ) : (
        <div className="list">{list.map((c) => <ContratoItem key={c.id} c={c} />)}{firmadosFuera.map((s) => <SubidoItem key={s.id} s={s} />)}</div>
      )}
    </Screen>
  );
}

/** Elegir tipo de contrato y, si se quiere, el piso y el cliente para rellenarlo. */
export function NuevoContrato() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const data = useLiveQuery(async () => ({
    pisos: await db.properties.orderBy('updatedAt').reverse().toArray(),
    clientes: await db.buyers.orderBy('nombre').toArray(),
  }));
  const [kind, setKind] = useState<ContractKind | null>(null);
  const [piso, setPiso] = useState(search.get('piso') ?? '');
  const [cliente, setCliente] = useState(search.get('cliente') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!data) return <Screen title="Nuevo contrato" back="/contratos"><Loading /></Screen>;

  const create = async () => {
    if (!kind || busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createContrato(db, kind, { propertyId: piso || undefined, buyerId: cliente || undefined });
      navigate(`/contratos/${id}/editar`, { replace: true });
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido crear el contrato.');
      setBusy(false);
    }
  };

  return (
    <Screen title="Nuevo contrato" back="/contratos">
      <section className="list" aria-label="Tipo de contrato">
        <h2>¿Qué contrato?</h2>
        {CONTRACT_KINDS.map((k) => (
          <label key={k.kind} className={`card choice${kind === k.kind ? ' selected' : ''}`}>
            <span className="row">
              <strong>{k.nombre}</strong>
              <input type="radio" name="kind" checked={kind === k.kind} onChange={() => setKind(k.kind)} aria-label={k.nombre} />
            </span>
            <span className="muted small">{k.descripcion}</span>
          </label>
        ))}
      </section>
      <section className="card">
        <h2>Rellenar con</h2>
        <div className="field">
          <label htmlFor="piso">Piso (opcional)</label>
          <select id="piso" value={piso} onChange={(e) => setPiso(e.target.value)}>
            <option value="">— Ninguno —</option>
            {data.pisos.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
          <span className="muted small">Se ponen su dirección y su propietario como {kind && kind.startsWith('alquiler') ? 'arrendador' : 'vendedor'}.</span>
        </div>
        <div className="field">
          <label htmlFor="cliente">Cliente (opcional)</label>
          <select id="cliente" value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">— Ninguno —</option>
            {data.clientes.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </select>
          <span className="muted small">Será {kind && kind.startsWith('alquiler') ? 'el arrendatario' : 'el comprador'}.</span>
        </div>
      </section>
      <ErrorBox message={error} />
      <button type="button" className="btn primary block" onClick={create} disabled={!kind || busy}>{busy ? 'Creando…' : 'Crear y rellenar'}</button>
    </Screen>
  );
}
