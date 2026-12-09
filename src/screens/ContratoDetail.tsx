import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { anularEnvioParte, contratoLabel, crearEnvioParte, deleteContrato, pendientesDeFirma, updateContratoNota, volverABorrador } from '../db/contratos';
import { RepoError } from '../db/repo';
import { ErrorBox, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconShare } from '../components/icons';
import { EstadoBadge } from './Contratos';
import { formatHash } from '../lib/audit';
import { downloadBlob, shareOrDownload } from '../lib/browser';
import { verifyContrato } from '../lib/contrato-hash';
import { makeContratoSignLink } from '../lib/contrato-remote';
import { formatDateTime } from '../lib/dates';
import { waUrl } from '../lib/remote';
import { checkPhone } from '../lib/validation';
import type { Contrato, ParteFinal } from '../lib/types';

export default function ContratoDetail() {
  const { id = '' } = useParams();
  const c = useLiveQuery(async () => (await db.contratos.get(id)) ?? null, [id]);
  if (c === undefined) return <Screen title="Contrato" back="/contratos"><Loading /></Screen>;
  if (!c) return <NotFound what="El contrato" back="/contratos" />;
  return <Detail c={c} />;
}

function Detail({ c }: { c: Contrato }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [integridad, setIntegridad] = useState<boolean | null>(null);
  const [nota, setNota] = useState(c.notaPrivada);
  const [notaSaved, setNotaSaved] = useState(false);

  useEffect(() => {
    verifyContrato(c).then(setIntegridad).catch(() => setIntegridad(false));
  }, [c]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido completar.');
    } finally {
      setBusy(false);
    }
  };

  const pdf = (share: boolean) => run(async () => {
    const { buildContratoPdf, contratoPdfName } = await import('../lib/contrato-pdf');
    const blob = buildContratoPdf(c).output('blob');
    if (share) await shareOrDownload(blob, contratoPdfName(c), c.final?.titulo ?? c.titulo);
    else downloadBlob(blob, contratoPdfName(c));
  });

  const back = () => {
    if (!window.confirm('El contrato volverá a borrador para cambiarlo. Los enlaces que hayas enviado dejarán de valer. ¿Seguir?')) return;
    run(async () => {
      await volverABorrador(db, c.id);
      navigate(`/contratos/${c.id}/editar`);
    });
  };
  const remove = () => {
    if (!window.confirm('¿Borrar este contrato? No se puede deshacer.')) return;
    run(async () => {
      await deleteContrato(db, c.id);
      navigate('/contratos', { replace: true });
    });
  };

  const pendientes = pendientesDeFirma(c);
  return (
    <Screen title={c.final?.titulo ?? c.titulo} back="/contratos">
      <div className="row"><EstadoBadge c={c} /><span className="muted small">{contratoLabel(c)}</span></div>
      {search.get('preparado') === '1' && c.estado === 'firmando' && <div className="alert ok" role="status">Contrato listo para firmar. Cada persona puede firmar aquí, en tu móvil, o con su propio enlace por WhatsApp.</div>}
      {search.get('firma') && <div className="alert ok" role="status">Firma de {search.get('firma')} guardada y comprobada.{c.estado === 'firmado' ? ' ¡Contrato firmado por todos!' : ''}</div>}
      {c.estado === 'firmado' && !search.get('firma') && <div className="alert ok">Contrato firmado por todas las partes.</div>}
      <ErrorBox message={error} />

      {c.estado === 'borrador' ? (
        <>
          <div className="alert warn">Borrador. Revisa los datos y el texto, y prepáralo para firmar.</div>
          <Link to={`/contratos/${c.id}/editar`} className="btn primary block">Completar y preparar para firmar</Link>
        </>
      ) : (
        <section className="list" aria-label="Firmas">
          <h2>Firmas</h2>
          {c.final!.partes.map((p) => {
            const firma = c.firmas.find((f) => f.parteId === p.id);
            return firma ? (
              <div key={p.id} className="card" data-testid="firma-ok">
                <div className="row"><strong>{p.nombre}</strong><span className="badge ok">Firmado</span></div>
                <span className="muted small">{p.rol} · {firma.remota ? 'a distancia, en su móvil' : 'en persona'} · {formatDateTime(firma.signedAt)}</span>
                <img src={firma.firmaPng} alt={`Firma de ${p.nombre}`} className="sig-img" />
              </div>
            ) : <ParteSinFirmar key={p.id} c={c} p={p} />;
          })}
        </section>
      )}

      {c.final && (
        <div className="card">
          {integridad === true && <span className="small" style={{ color: 'var(--ok)' }}>✓ Comprobado: el contrato y las firmas no han cambiado.</span>}
          {integridad === false && <div className="alert error" role="alert">¡Atención! El contrato o alguna firma no coinciden con su huella.</div>}
          <span className="muted small" style={{ overflowWrap: 'anywhere' }}>Huella del contrato: {formatHash(c.final.huella).slice(0, 39)}…</span>
          {c.final.borrador && <span className="muted small">Texto pendiente de revisión por un abogado (se indica en el PDF).</span>}
        </div>
      )}

      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => pdf(true)} disabled={busy}><IconShare />{c.estado === 'firmado' ? 'PDF firmado' : 'PDF'}</button>
        <button type="button" className="btn secondary" onClick={() => pdf(false)} disabled={busy}>Descargar</button>
      </div>

      {c.estado === 'firmando' && c.firmas.length === 0 && <button type="button" className="btn secondary block" onClick={back} disabled={busy}>Volver a borrador para cambiarlo</button>}

      <article className="doc-text contrato-text" aria-label="Texto del contrato">
        <h2>{c.final?.titulo ?? c.titulo}</h2>
        {(c.final?.parrafos ?? c.parrafos).map((p, i) => <p key={i}>{p}</p>)}
      </article>

      <div className="card">
        <div className="field">
          <label htmlFor="nota">Nota privada (no sale en el contrato)</label>
          <textarea id="nota" rows={3} value={nota} onChange={(e) => { setNota(e.target.value); setNotaSaved(false); }} />
        </div>
        <button type="button" className="btn secondary" onClick={() => run(async () => { await updateContratoNota(db, c.id, nota.trim()); setNotaSaved(true); })} disabled={busy || nota === c.notaPrivada}>{notaSaved && nota === c.notaPrivada ? 'Nota guardada' : 'Guardar nota'}</button>
      </div>
      {c.firmas.length === 0 && <button type="button" className="btn danger block" onClick={remove} disabled={busy}>Borrar contrato</button>}
      {pendientes.length > 0 && c.estado === 'firmando' && <p className="muted small">Cuando te llegue una firma por WhatsApp, abre el enlace y se guardará aquí. Si se abre en Safari, pégalo en Inicio → «Recibir firma».</p>}
    </Screen>
  );
}

/** Una parte que aún no ha firmado: firmar aquí o enviarle su enlace. */
function ParteSinFirmar({ c, p }: { c: Contrato; p: ParteFinal }) {
  const parte = c.partes.find((x) => x.id === p.id);
  const envio = c.envios.find((e) => e.parteId === p.id);
  const [open, setOpen] = useState(false);
  const [tel, setTel] = useState(envio?.telefono ?? parte?.telefono ?? '');
  const [telError, setTelError] = useState<string | undefined>();
  const [ready, setReady] = useState<{ text: string; tel: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const nombre = p.nombre.split(' ')[0];

  const prepare = async (e: FormEvent) => {
    e.preventDefault();
    const te = checkPhone(tel);
    setTelError(te);
    if (te) return;
    try {
      const env = await crearEnvioParte(db, c.id, p.id, tel);
      const cur = (await db.contratos.get(c.id))!;
      const link = await makeContratoSignLink({ envioId: env.id, parteId: p.id, final: cur.final!, firmados: cur.firmas.map((f) => ({ rol: f.rol, nombre: f.nombre, signedAt: f.signedAt })) });
      const agente = cur.final!.agente.nombreComercial || cur.final!.agente.titular;
      setReady({
        tel: env.telefono,
        text: `Hola ${nombre}, te envío el ${cur.final!.titulo.charAt(0).toLowerCase()}${cur.final!.titulo.slice(1)} para que lo leas y lo firmes desde el móvil como ${p.rol.toLowerCase().replace(/ \d+$/, '')}:\n\n${link}\n\nCuando firmes, pulsa «Enviar firma» para que me llegue.\n\n${agente}`,
      });
    } catch (err) {
      setError(err instanceof RepoError ? err.message : 'No se ha podido preparar el enlace.');
    }
  };
  const copy = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(ready.text);
      setCopied(true);
    } catch {
      setError('No se ha podido copiar.');
    }
  };
  const cancel = async () => {
    if (!envio || !window.confirm(`Si anulas el enlace de ${p.nombre}, su firma ya no se guardará. ¿Anular?`)) return;
    await anularEnvioParte(db, c.id, envio.id);
    setReady(null);
  };

  return (
    <div className="card" data-testid="firma-pendiente">
      <div className="row"><strong>{p.nombre}</strong><span className="badge warn">Sin firmar</span></div>
      <span className="muted small">{p.rol}{envio ? ` · enlace enviado ${formatDateTime(envio.at)}${envio.telefono ? ` al ${envio.telefono}` : ''}` : ''}</span>
      <Link to={`/contratos/${c.id}/firmar/${p.id}`} className="btn dark block">Firmar aquí, en persona</Link>
      {!open && !ready && (
        <button type="button" className="btn secondary block" onClick={() => setOpen(true)}>{envio ? `Reenviar enlace a ${nombre}` : `Enviar enlace a ${nombre} por WhatsApp`}</button>
      )}
      {open && !ready && (
        <form className="list" onSubmit={prepare} noValidate>
          <TextField label={`WhatsApp de ${p.nombre}`} type="tel" inputMode="tel" value={tel} onChange={(v) => { setTel(v); setTelError(undefined); }} error={telError} hint="Déjalo vacío para elegir el chat en WhatsApp." />
          <button type="submit" className="btn primary block">Preparar enlace</button>
        </form>
      )}
      {ready && (
        <div className="list">
          <a className="btn primary block" href={waUrl(ready.tel, ready.text)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp{ready.tel ? ` (${ready.tel})` : ''}</a>
          <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</button>
        </div>
      )}
      {envio && <button type="button" className="link-btn danger" onClick={cancel}>Anular enlace</button>}
      <ErrorBox message={error} />
    </div>
  );
}
