import { encargosFirmados } from '../db/subidos';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { agentReady, cancelRemoteRequest, getSettings, renovarSolicitud } from '../db/repo';
import { EnvioBadge, EnvioDetalle } from '../components/EstadoEnvio';
import { RemoteSend } from '../components/RemoteSend';
import { ErrorBox } from '../components/Fields';
import { extractLinkData } from '../lib/remote';
import type { RemoteRequest } from '../lib/types';
import { Loading, Screen } from '../components/Layout';
import { formatShort } from '../lib/dates';
import { IconPlus, IconSettings } from '../components/icons';
import { expiringEncargos } from '../lib/audit';
import { MatchesSummary } from '../components/Matches';
import { ContratoItem } from './Contratos';
import { CopiaAviso } from '../components/CopiaSeguridad';
import { SubidoItem } from '../components/SubidoItem';
import { CitaItem } from '../components/CitaItem';
import { addDays, todayMadrid } from '../lib/dates';
import { diaDe, inicioDia } from '../lib/agenda';
import { UsoGratis } from '../components/Pro';
import { ParaHoy } from '../components/Seguimiento';

export default function Home() {
  const data = useLiveQuery(async () => {
    const nowIso = new Date().toISOString();
    const [settings, pisos, compradores, firmados, proximas] = await Promise.all([
      getSettings(db),
      db.properties.count(),
      db.buyers.count(),
      Promise.all([db.documents.count(), db.subidos.count()]).then(([a, b]) => a + b),
      db.documents.where('visitAt').aboveOrEqual(nowIso).limit(5).toArray(),
    ]);
    const recientes = await db.documents.orderBy('signedAt').reverse().limit(5).toArray();
    const subidos = await db.subidos.orderBy('firmadoEl').reverse().limit(5).toArray();
    const vencen = expiringEncargos(await encargosFirmados(db), nowIso);
    const pendientes = (await db.solicitudes.orderBy('createdAt').reverse().toArray());
    const contratos = await db.contratos.where('estado').equals('firmando').reverse().sortBy('updatedAt');
    const ids = new Set([...proximas, ...recientes, ...vencen.map((v) => v.doc)].map((d) => d.propertyId));
    const props = await db.properties.bulkGet([...ids]);
    const titles = new Map(props.filter(Boolean).map((p) => [p!.id, p!.titulo]));
    const hoy = todayMadrid();
    const citas = (await db.citas.where('inicio').aboveOrEqual(inicioDia(hoy)).toArray()).filter((c) => !c.hecha);
    const citasCerca = citas.filter((c) => c.inicio < inicioDia(addDays(hoy, 2)));
    const [citasP, citasB] = await Promise.all([db.properties.bulkGet(citasCerca.map((c) => c.propertyId ?? '')), db.buyers.bulkGet(citasCerca.map((c) => c.buyerId ?? ''))]);
    const agenda = citasCerca.map((c, i) => ({ c, p: citasP[i], b: citasB[i], dia: diaDe(c.inicio) === hoy ? 'Hoy' : 'Mañana' }));
    return { nCitas: citas.length + proximas.length, agenda, settings, pisos, compradores, firmados, proximas, recientes, subidos, vencen, pendientes, titles, contratos };
  });

  if (!data) return <Screen title="Inicio"><Loading /></Screen>;
  const { nCitas, agenda, settings, pisos, compradores, firmados, proximas, recientes, subidos, vencen, pendientes, titles, contratos } = data;
  const name = settings.titular.trim().split(/\s+/)[0];

  return (
    <Screen title={name ? `Hola, ${name}` : 'InmoAgente'} action={<Link to="/ajustes" className="icon-btn" aria-label="Ajustes"><IconSettings /></Link>}>
      {!agentReady(settings) && (
        <div className="alert warn">
          Antes de firmar documentos, completa tus datos de agente. <Link to="/ajustes">Ir a Ajustes</Link>
        </div>
      )}
      <CopiaAviso />
      <div className="stats">
        <Link to="/pisos" className="stat"><span className="muted small">Pisos</span><strong>{pisos}</strong></Link>
        <Link to="/compradores" className="stat"><span className="muted small">Clientes</span><strong>{compradores}</strong></Link>
        <div className="stat"><span className="muted small">Documentos firmados</span><strong>{firmados}</strong></div>
        <Link to="/agenda" className="stat"><span className="muted small">Próximas citas</span><strong>{nCitas}</strong></Link>
      </div>
      {agenda.length > 0 && (
        <section className="list" aria-label="Agenda de hoy y mañana">
          <h2>Agenda</h2>
          {agenda.map((a) => <CitaItem key={a.c.id} cita={a.c} property={a.p} buyer={a.b} dia={a.dia} />)}
        </section>
      )}
      <ParaHoy />
      <MatchesSummary />
      <Link to="/pisos/nuevo" className="btn dark block"><IconPlus />Captar piso nuevo</Link>
      <Link to="/visitas/nueva" className="btn secondary block">Nueva hoja de visita</Link>

      <Link to="/contratos/nuevo" className="btn secondary block">Nuevo contrato</Link>
      <Link to="/subir" className="btn secondary block">Subir documento ya firmado</Link>

      <UsoGratis />

      {contratos.length > 0 && (
        <section className="list" aria-label="Contratos esperando firmas">
          <h2>Contratos esperando firmas</h2>
          {contratos.map((c) => <ContratoItem key={c.id} c={c} />)}
        </section>
      )}

      {pendientes.length > 0 && (
        <section className="list" aria-label="Esperando firma">
          <h2>Esperando firma</h2>
          {pendientes.map((r) => <PendingCard key={r.id} r={r} />)}
        </section>
      )}

      <ReceiveBox />

      {vencen.length > 0 && (
        <section className="list" aria-label="Encargos que vencen">
          <h2>Encargos que vencen</h2>
          {vencen.map(({ doc, diasRestantes }) => (
            <Link key={doc.id} to={`/pisos/${doc.propertyId}`} className="card-link">
              <div className="card">
                <div className="row">
                  <strong>{titles.get(doc.propertyId) ?? 'Piso borrado'}</strong>
                  <span className="badge warn">
                    {diasRestantes < 0 ? `Vencido hace ${-diasRestantes} d` : diasRestantes === 0 ? 'Vence hoy' : `Vence en ${diasRestantes} d`}
                  </span>
                </div>
                <span className="muted small">Propietario: {doc.firmante.nombre} · renueva el encargo a tiempo</span>
              </div>
            </Link>
          ))}
        </section>
      )}

      {proximas.length > 0 && (
        <section className="list" aria-label="Próximas visitas">
          <h2>Próximas visitas</h2>
          {proximas.map((d) => (
            <Link key={d.id} to={`/documentos/${d.id}`} className="card-link">
              <div className="card">
                <strong>{titles.get(d.propertyId) ?? 'Piso borrado'}</strong>
                <span className="muted small">{formatShort(d.visitAt!)} · {d.firmante.nombre}</span>
              </div>
            </Link>
          ))}
        </section>
      )}

      <section className="list" aria-label="Últimos documentos firmados">
        <h2>Últimos documentos firmados</h2>
        {recientes.length + subidos.length === 0 && <p className="muted">Aún no hay documentos firmados.</p>}
        {recientes.map((d) => (
          <Link key={d.id} to={`/documentos/${d.id}`} className="card-link">
            <div className="card">
              <div className="row">
                <strong>{d.kind === 'encargo' ? 'Nota de encargo' : 'Hoja de visita'}</strong>
                <span className="badge ok">Firmado</span>
              </div>
              <span className="muted small">{titles.get(d.propertyId) ?? 'Piso borrado'} · {d.firmante.nombre} · {formatShort(d.signedAt)}</span>
            </div>
          </Link>
        ))}
        {subidos.map((s) => <SubidoItem key={s.id} s={s} />)}
      </section>
    </Screen>
  );
}

function PendingCard({ r }: { r: RemoteRequest }) {
  const [open, setOpen] = useState(false);
  const nombre = r.inmueble.propietario.nombre.trim().split(/\s+/)[0];
  const reenviar = async () => {
    await renovarSolicitud(db, r.id);
    setOpen(true);
  };
  const cancel = async () => {
    if (!confirm(`¿Anular la nota enviada a ${r.inmueble.propietario.nombre}? Si firma después, la firma no se podrá guardar.`)) return;
    await cancelRemoteRequest(db, r.id);
  };
  return (
    <div className="card">
      <div className="row">
        <strong>{r.inmueble.titulo}</strong>
        <EnvioBadge s={r} enviadoAt={r.createdAt} />
      </div>
      <span className="muted small">Nota de encargo · {r.inmueble.propietario.nombre} · enviada {formatShort(r.createdAt)}</span>
      <EnvioDetalle s={r} enviadoAt={r.createdAt} nombre={nombre} />
      {r.rechazo && <span className="small">Para cambiar la nota, anula esta y <Link to={`/pisos/${r.propertyId}/encargo`}>prepara otra</Link>.</span>}
      {open ? (
        <RemoteSend request={r} recordar />
      ) : (
        <div className="btn-row">
          <button type="button" className="btn secondary" onClick={reenviar}>Recordárselo</button>
          <button type="button" className="btn secondary" onClick={cancel}>Anular</button>
        </div>
      )}
    </div>
  );
}

/** Para pegar el enlace de una firma cuando se abrió fuera de la app (por ejemplo, en Safari). */
function ReceiveBox() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const go = () => {
    const link = extractLinkData(text);
    if (link?.route === 'recibir-piso') {
      navigate(`/recibir-piso?d=${link.d}`);
      return;
    }
    if (!link || (link.route !== 'recibir' && link.route !== null)) {
      setError('Pega el enlace que te han devuelto por WhatsApp (una firma o los datos de un piso).');
      return;
    }
    navigate(`/recibir?d=${link.d}`);
  };
  return (
    <details className="card">
      <summary><strong>Recibir firma o piso</strong> <span className="muted small">· pegar enlace recibido</span></summary>
      <div className="field">
        <label htmlFor="recibir">Enlace recibido por WhatsApp</label>
        <textarea id="recibir" rows={3} value={text} onChange={(e) => { setText(e.target.value); setError(null); }} />
      </div>
      <ErrorBox message={error} />
      <button type="button" className="btn primary" onClick={go} disabled={!text.trim()}>Guardar firma</button>
    </details>
  );
}
