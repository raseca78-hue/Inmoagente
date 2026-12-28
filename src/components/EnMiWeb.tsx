import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { getSettings, RepoError } from '../db/repo';
import { estadoWeb, marcaWeb, oirWeb, publicarPiso, quitarDeWeb, sincronizarWeb } from '../db/web';
import { ErrorBox, TextField } from './Fields';
import { BlobImage } from './PhotoThumb';
import { formatDateTime } from '../lib/dates';
import { precioPiso } from '../lib/money';
import { copiarTexto } from '../lib/nativo';
import type { Photo, Property } from '../lib/types';
import { avisosWeb, enlacePiso, nombreEstado, tituloWeb } from '../lib/web';
import { CERTIFICADOS, ESTADOS_WEB, MAX_FOTOS_WEB, type Certificado, type EstadoWeb } from '../lib/web-tipos';

/** Manda los cambios a la web al abrir la app, al volver a ella y un momento después de cada cambio. */
export function SincroWeb() {
  const marca = useLiveQuery(() => marcaWeb(db));
  useEffect(() => {
    if (!marca) return;
    const ir = () => void sincronizarWeb(db).catch(() => undefined);
    const t = setTimeout(ir, 2000);
    const volver = () => document.visibilityState === 'visible' && estadoWeb().error && ir();
    window.addEventListener('online', ir);
    document.addEventListener('visibilitychange', volver);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', ir);
      document.removeEventListener('visibilitychange', volver);
    };
  }, [marca]);
  return null;
}

/** Si la web está al día. */
export function EstadoDeWeb() {
  const e = useSyncExternalStore(oirWeb, estadoWeb);
  const texto = e.ocupada ? 'Actualizando tu web…' : e.error ? null : e.hecha ? `Web al día: ${formatDateTime(e.hecha)}.` : 'Los cambios se mandan solos a tu web.';
  if (texto) return <p className="muted small" role="status">{texto}</p>;
  return (
    <>
      <ErrorBox message={e.error} />
      <button type="button" className="btn secondary block" onClick={() => void sincronizarWeb(db).catch(() => undefined)}>Reintentar</button>
    </>
  );
}

/** Botones para usar un enlace de la web. */
export function EnlaceDeWeb({ url, mensaje }: { url: string; mensaje: string }) {
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copiar = async () => {
    try {
      await copiarTexto(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setError('No se ha podido copiar. Mantén pulsado el enlace para copiarlo.');
    }
  };
  return (
    <>
      <input className="link-preview" readOnly value={url} aria-label="Enlace" onFocus={(e) => e.target.select()} />
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar enlace'}</button>
        <a className="btn secondary" href={url} target="_blank" rel="noopener noreferrer">Ver</a>
      </div>
      <a className="btn secondary block" href={`https://wa.me/?text=${encodeURIComponent(`${mensaje}\n${url}`)}`} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
      <ErrorBox message={error} />
    </>
  );
}

/** Apartado del piso: publicarlo en la web, cambiar cómo sale y copiar su enlace. */
export function EnMiWeb({ property: p, fotos }: { property: Property; fotos: Photo[] }) {
  const slug = useLiveQuery(async () => (await getSettings(db)).web?.slug ?? null);
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (slug === undefined) return null;

  const hacer = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      setAbierto(false);
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido hacer. Inténtalo otra vez.');
    } finally {
      setBusy(false);
    }
  };
  const form = <Formulario property={p} fotos={fotos} busy={busy} onCancel={() => setAbierto(false)} onSave={(d) => hacer(() => publicarPiso(db, p.id, d))} />;

  let cuerpo;
  if (p.web && p.web.slug !== slug) {
    cuerpo = <><p className="muted small">Lo ha publicado otra persona de tu equipo.</p><EnlaceDeWeb url={enlacePiso(p)} mensaje={p.web.titulo || tituloWeb(p)} /></>;
  } else if (!slug) {
    cuerpo = <><p className="muted small">Ten una página con tus pisos y un enlace para cada uno, para WhatsApp y redes.</p><Link className="btn secondary block" to="/web">Crear mi web</Link></>;
  } else if (p.paraCaptar) {
    cuerpo = <p className="muted small">Es un piso «para captar». Podrás publicarlo cuando sea de tu cartera.</p>;
  } else if (abierto) {
    cuerpo = form;
  } else if (!p.web) {
    cuerpo = <><p className="muted small">No está publicado.</p><button type="button" className="btn primary block" onClick={() => setAbierto(true)}>Publicar en mi web</button></>;
  } else {
    cuerpo = (
      <>
        <EnlaceDeWeb url={enlacePiso(p)} mensaje={p.web.titulo || tituloWeb(p)} />
        <EstadoDeWeb />
        <div className="btn-row">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => setAbierto(true)}>Cambiar</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => window.confirm('¿Quitar este piso de tu web? Su enlace dejará de funcionar.') && void hacer(() => quitarDeWeb(db, p.id))}>Quitar</button>
        </div>
      </>
    );
  }
  return (
    <section className="card" aria-label="Mi web">
      <div className="row"><h2>Mi web</h2>{p.web && <span className={`badge ${p.web.estado === 'disponible' ? 'ok' : 'warn'}`}>{p.web.estado === 'disponible' ? 'Publicado' : nombreEstado(p.web.estado, p.operacion)}</span>}</div>
      {cuerpo}
      <ErrorBox message={error} />
    </section>
  );
}

function Formulario({ property: p, fotos, busy, onSave, onCancel }: { property: Property; fotos: Photo[]; busy: boolean; onCancel: () => void; onSave: (d: { titulo: string; certificado: Certificado; estado: EstadoWeb }) => void }) {
  const id = useId();
  const [titulo, setTitulo] = useState(p.web?.titulo || tituloWeb(p));
  const [certificado, setCertificado] = useState<Certificado | ''>(p.web?.certificado ?? '');
  const [estado, setEstado] = useState<EstadoWeb>(p.web?.estado ?? 'disponible');
  const [falta, setFalta] = useState<{ titulo?: string; certificado?: string }>({});
  const avisos = avisosWeb(p, titulo);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const f = { titulo: titulo.trim() ? undefined : 'Escribe un título.', certificado: certificado ? undefined : 'Elige uno: la ley pide que salga en los anuncios.' };
    setFalta(f);
    if (certificado && !f.titulo) onSave({ titulo, certificado, estado });
  };
  return (
    <form className="list" onSubmit={enviar} noValidate>
      <TextField label="Título en la web" value={titulo} onChange={setTitulo} error={falta.titulo} maxLength={120} />
      <div className="field">
        <label htmlFor={`${id}-c`}>Certificado energético</label>
        <select id={`${id}-c`} value={certificado} onChange={(e) => { setCertificado(e.target.value as Certificado); setFalta((x) => ({ ...x, certificado: undefined })); }} aria-invalid={falta.certificado ? true : undefined}>
          <option value="" disabled>Elegir…</option>
          {CERTIFICADOS.map((c) => <option key={c} value={c}>{c.length === 1 ? `Letra ${c}` : c}</option>)}
        </select>
        {falta.certificado && <span className="error">{falta.certificado}</span>}
      </div>
      <div className="field">
        <label htmlFor={`${id}-e`}>Estado</label>
        <select id={`${id}-e`} value={estado} onChange={(e) => setEstado(e.target.value as EstadoWeb)}>
          {ESTADOS_WEB.map((x) => <option key={x} value={x}>{nombreEstado(x, p.operacion)}</option>)}
        </select>
      </div>
      <div className="web-previa" role="group" aria-label="Así saldrá">
        {fotos[0] ? <BlobImage blob={fotos[0].blob} alt="" className="cover" /> : <div className="alert warn">Añade al menos una foto.</div>}
        <strong>{precioPiso(p) || 'Consultar precio'}</strong>
        <span>{titulo}</span>
        <span className="muted small">{[p.localidad, `${Math.min(fotos.length, MAX_FOTOS_WEB)} ${fotos.length === 1 ? 'foto' : 'fotos'}`].filter(Boolean).join(' · ')}</span>
        {p.descripcion && <p className="small" style={{ whiteSpace: 'pre-line' }}>{p.descripcion}</p>}
      </div>
      {avisos.length > 0 && <div className="alert warn"><strong>Revisa antes de publicar</strong>{avisos.map((a) => <p key={a}>{a}</p>)}</div>}
      <p className="muted small">No salen la dirección, la referencia catastral ni los datos del propietario.</p>
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={busy || !fotos.length}>{busy ? 'Publicando…' : p.web ? 'Guardar' : 'Publicar'}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
