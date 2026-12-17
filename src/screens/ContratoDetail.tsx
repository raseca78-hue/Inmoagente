import { useLiveQuery } from 'dexie-react-hooks';
import { copiarTexto } from '../lib/nativo';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { anularEnvioParte, contratoLabel, crearEnvioParte, deleteContrato, guardarRemoto, leerPdf, marcarEnvioEnviado, pendientesDeFirma, quitarRemoto, updateContratoNota, volverABorrador } from '../db/contratos';
import { getClaveMovil, getSettings, RepoError } from '../db/repo';
import { PdfGuardado } from '../components/PdfGuardado';
import { CloudError, deleteRemote, SERVIDOR, uploadPdf } from '../lib/cloud';
import { RemoteError } from '../lib/remote';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconShare } from '../components/icons';
import { EstadoBadge } from './Contratos';
import { EnvioBadge, EnvioDetalle } from '../components/EstadoEnvio';
import { textoCaduca } from '../lib/envios';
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

  // Firmado por todos: la copia cifrada del servidor ya no hace falta.
  useEffect(() => {
    if (c.estado !== 'firmado' || !c.remoto) return;
    const r = c.remoto;
    getSettings(db).then(async (s) => {
      await deleteRemote(r, s);
      await quitarRemoto(db, c.id);
    }).catch(() => undefined);
  }, [c.estado, c.remoto, c.id]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof RepoError || e instanceof CloudError ? e.message : 'No se ha podido completar.');
    } finally {
      setBusy(false);
    }
  };

  const pdf = (share: boolean) => run(async () => {
    const { buildContratoPdf, contratoPdfName } = await import('../lib/contrato-pdf');
    const { logoPng } = await getSettings(db);
    let blob: Blob;
    if (c.kind === 'pdf') {
      const sha = c.final?.pdf?.sha256 ?? c.pdf?.sha256;
      if (!sha) throw new RepoError('Este contrato aún no tiene PDF.');
      const { buildContratoPdfConOriginal } = await import('../lib/contrato-pdfmerge');
      blob = await buildContratoPdfConOriginal(c, await leerPdf(db, sha), logoPng);
    } else {
      blob = buildContratoPdf(c, logoPng).output('blob');
    }
    if (share) await shareOrDownload(blob, contratoPdfName(c), c.final?.titulo ?? c.titulo);
    else downloadBlob(blob, contratoPdfName(c));
  });

  const back = () => {
    if (!window.confirm('El contrato volverá a borrador para cambiarlo. Los enlaces que hayas enviado dejarán de valer. ¿Seguir?')) return;
    run(async () => {
      const r = c.remoto;
      await volverABorrador(db, c.id);
      if (r) await deleteRemote(r, await getSettings(db));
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

      {c.kind === 'pdf' && (c.final?.pdf ?? c.pdf) && (
        <section className="card" aria-label="PDF del contrato">
          <h2>PDF del contrato</h2>
          <span className="muted small">{(c.final?.pdf ?? c.pdf)!.nombre}</span>
          <PdfGuardado sha256={(c.final?.pdf ?? c.pdf)!.sha256} paginas={(c.final?.pdf ?? c.pdf)!.paginas} />
        </section>
      )}

      {(c.kind !== 'pdf' || c.final) && (
        <article className="doc-text contrato-text" aria-label="Texto del contrato">
          <h2>{c.kind === 'pdf' ? 'Hoja de firmas' : c.final?.titulo ?? c.titulo}</h2>
          {(c.final?.parrafos ?? c.parrafos).map((p, i) => <p key={i}>{p}</p>)}
        </article>
      )}

      <div className="card">
        <TextArea label="Nota privada (no sale en el contrato)" value={nota} onChange={(v) => { setNota(v); setNotaSaved(false); }} dictado />
        <button type="button" className="btn secondary" onClick={() => run(async () => { await updateContratoNota(db, c.id, nota.trim()); setNotaSaved(true); })} disabled={busy || nota === c.notaPrivada}>{notaSaved && nota === c.notaPrivada ? 'Nota guardada' : 'Guardar nota'}</button>
      </div>
      {c.firmas.length === 0 && <button type="button" className="btn danger block" onClick={remove} disabled={busy}>Borrar contrato</button>}
      {pendientes.length > 0 && c.estado === 'firmando' && <p className="muted small">Cuando alguien firme con su enlace, su firma llegará aquí sola al abrir la app con internet. Si te la manda por WhatsApp, abre el enlace o pégalo en Inicio → «Recibir firma».</p>}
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
  const [ready, setReady] = useState<{ text: string; tel: string; envioId: string; recordar: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const nombre = p.nombre.split(' ')[0];

  const prepare = async (e: FormEvent) => {
    e.preventDefault();
    const te = checkPhone(tel);
    setTelError(te);
    if (te) return;
    if (busy) return;
    setBusy(true);
    setError(null);
    const recordar = !!envio;
    try {
      // Contrato en PDF: se sube cifrado una vez y todos los enlaces lo comparten.
      if (c.final?.pdf && !(await db.contratos.get(c.id))?.remoto) {
        const remoto = await uploadPdf(SERVIDOR, await getClaveMovil(db), await leerPdf(db, c.final.pdf.sha256));
        await guardarRemoto(db, c.id, remoto);
      }
      const env = await crearEnvioParte(db, c.id, p.id, tel);
      const cur = (await db.contratos.get(c.id))!;
      const link = await makeContratoSignLink({ envioId: env.id, parteId: p.id, final: cur.final!, firmados: cur.firmas.map((f) => ({ rol: f.rol, nombre: f.nombre, signedAt: f.signedAt })), ...(cur.remoto ? { remoto: cur.remoto } : {}), buzon: env.buzon, caducaAt: env.caducaAt });
      const agente = cur.final!.agente.nombreComercial || cur.final!.agente.titular;
      setReady({
        tel: env.telefono, envioId: env.id, recordar,
        text: `Hola ${nombre}, ${recordar ? 'te recuerdo que tienes pendiente de firmar el' : 'te envío el'} ${cur.final!.titulo.charAt(0).toLowerCase()}${cur.final!.titulo.slice(1)}${recordar ? '. Puedes leerlo y firmarlo' : ' para que lo leas y lo firmes'} desde el móvil como ${p.rol.toLowerCase().replace(/ \d+$/, '')}${recordar ? ', o decirme qué cambiarías' : ''}:\n\n${link}\n\nCuando firmes, me llegará sola. ${textoCaduca(env.caducaAt)}\n\n${agente}`,
      });
    } catch (err) {
      setError(err instanceof RepoError || err instanceof CloudError || err instanceof RemoteError ? err.message : 'No se ha podido preparar el enlace.');
    } finally {
      setBusy(false);
    }
  };
  const enviado = () => {
    if (ready?.recordar) void marcarEnvioEnviado(db, c.id, ready.envioId);
  };
  const copy = async () => {
    if (!ready) return;
    try {
      await copiarTexto(ready.text);
      setCopied(true);
      enviado();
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
      <div className="row"><strong>{p.nombre}</strong>{envio ? <EnvioBadge s={envio} enviadoAt={envio.at} /> : <span className="badge warn">Sin firmar</span>}</div>
      <span className="muted small">{p.rol}{envio ? ` · enlace enviado ${formatDateTime(envio.at)}${envio.telefono ? ` al ${envio.telefono}` : ''}` : ''}</span>
      {envio && <EnvioDetalle s={envio} enviadoAt={envio.at} nombre={nombre} />}
      {envio?.rechazo && <span className="small">{c.firmas.length === 0 ? 'Para cambiar el texto, usa «Volver a borrador para cambiarlo», más abajo.' : 'Ya ha firmado alguien: para cambiar el texto hay que crear un contrato nuevo.'}</span>}
      <Link to={`/contratos/${c.id}/firmar/${p.id}`} className="btn dark block">Firmar aquí, en persona</Link>
      {!open && !ready && (
        <button type="button" className="btn secondary block" onClick={() => setOpen(true)}>{envio ? `Recordárselo a ${nombre}` : `Enviar enlace a ${nombre} por WhatsApp`}</button>
      )}
      {open && !ready && (
        <form className="list" onSubmit={prepare} noValidate>
          <TextField label={`WhatsApp de ${p.nombre}`} type="tel" inputMode="tel" value={tel} onChange={(v) => { setTel(v); setTelError(undefined); }} error={telError} hint="Déjalo vacío para elegir el chat en WhatsApp." />
          <button type="submit" className="btn primary block" disabled={busy}>{busy ? (c.final?.pdf ? 'Subiendo el PDF cifrado…' : 'Preparando…') : 'Preparar enlace'}</button>
        </form>
      )}
      {ready && (
        <div className="list">
          <a className="btn primary block" href={waUrl(ready.tel, ready.text)} onClick={enviado} target="_blank" rel="noopener noreferrer">Abrir WhatsApp{ready.tel ? ` (${ready.tel})` : ''}</a>
          <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</button>
        </div>
      )}
      {envio && <button type="button" className="link-btn danger" onClick={cancel}>Anular enlace</button>}
      <ErrorBox message={error} />
    </div>
  );
}
