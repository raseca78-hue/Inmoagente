import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { addPhotos, deletePhoto, deleteProperty, listPhotos, RepoError } from '../db/repo';
import { subidosDePiso } from '../db/subidos';
import { SubidoItem } from '../components/SubidoItem';
import { ErrorBox } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { BlobImage } from '../components/PhotoThumb';
import { Attachments } from '../components/Attachments';
import { MatchesForProperty } from '../components/Matches';
import { EnMiWeb } from '../components/EnMiWeb';
import { FichaButton } from '../components/FichaButton';
import { ContratosDe } from '../components/ContratosDe';
import { Seguimiento } from '../components/Seguimiento';
import { IconPen, IconPlus, IconX } from '../components/icons';
import { resizeImage } from '../lib/browser';
import { formatShort } from '../lib/dates';
import { catastroUrl, REGISTRO_URL } from '../lib/enlaces';
import { formatCents, precioPiso } from '../lib/money';

/** Nombre del portal de un enlace de anuncio. */
function portalDe(url: string): string {
  const h = /https?:\/\/(?:www\.|m\.)?([^/.]+)/.exec(url)?.[1] ?? '';
  return h ? h.charAt(0).toUpperCase() + h.slice(1) : 'el portal';
}

export default function PropertyDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const data = useLiveQuery(async () => {
    const p = await db.properties.get(id);
    if (!p) return null;
    const [photos, docs, subidos] = await Promise.all([listPhotos(db, id), db.documents.where('propertyId').equals(id).sortBy('signedAt'), subidosDePiso(db, id)]);
    return { p, photos, docs: docs.reverse(), subidos: subidos.filter((s) => s.clase !== 'contrato') };
  }, [id]);

  if (data === undefined) return <Screen title="Piso" back="/pisos"><Loading /></Screen>;
  if (data === null) return <NotFound what="El piso" back="/pisos" />;
  const { p, photos, docs, subidos } = data;
  const encargo = docs.some((d) => d.kind === 'encargo') || subidos.some((s) => s.clase === 'encargo');

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const blobs = [];
      for (const file of Array.from(files)) blobs.push(await resizeImage(file));
      await addPhotos(db, id, blobs);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se han podido añadir las fotos.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async () => {
    if (!window.confirm(`¿Borrar «${p.titulo}» y sus fotos? No se puede deshacer.`)) return;
    try {
      await deleteProperty(db, id);
      navigate('/pisos', { replace: true });
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido borrar.');
    }
  };

  const details: [string, string | undefined][] = [
    ['Operación', p.operacion === 'alquiler' ? 'Alquiler' : 'Venta'],
    ['Tipo', p.tipo],
    ['Dirección', [p.direccion, p.localidad].filter(Boolean).join(', ')],
    [p.operacion === 'alquiler' ? 'Renta' : 'Precio', precioPiso(p) || undefined],
    ['Fianza', p.fianzaCents !== undefined ? formatCents(p.fianzaCents) : undefined],
    ['Amueblado', p.operacion === 'alquiler' ? (p.amueblado ? 'Sí' : 'No') : undefined],
    ['Disponible', p.disponibleDesde],
    ['Ref. catastral', p.refCatastral],
    ['Superficie', p.m2 !== undefined ? `${p.m2.toString().replace('.', ',')} m²` : undefined],
    ['Habitaciones', p.habitaciones?.toString()],
    ['Baños', p.banos?.toString()],
    ['Ref. en el portal', p.refAgencia],
  ];

  return (
    <Screen
      title={p.titulo}
      back="/pisos"
      action={<Link to={`/pisos/${id}/editar`} className="icon-btn" aria-label="Editar piso"><IconPen /></Link>}
    >
      <ErrorBox message={error} />
      <section className="card" aria-label="Fotos">
        <div className="row">
          <h2>Fotos ({photos.length})</h2>
          <button type="button" className="btn secondary" style={{ minHeight: 44 }} onClick={() => fileRef.current?.click()} disabled={busy}>
            <IconPlus size={18} />{busy ? 'Procesando…' : 'Añadir'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden data-testid="photo-input" onChange={(e) => onFiles(e.target.files)} />
        </div>
        {photos.length === 0 && <p className="muted small">Haz fotos con la cámara o elígelas de la galería.</p>}
        {photos.length > 0 && (
          <div className="photos">
            {photos.map((ph, i) => (
              <div className="photo" key={ph.id}>
                <BlobImage blob={ph.blob} alt={`Foto ${i + 1}`} />
                <button
                  type="button"
                  aria-label={`Borrar foto ${i + 1}`}
                  onClick={async () => {
                    if (window.confirm('¿Borrar esta foto?')) await deletePhoto(db, ph.id);
                  }}
                >
                  <IconX />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" aria-label="Datos del piso">
        <div className="row"><h2>Datos</h2>{p.paraCaptar && <span className="badge">Para captar</span>}</div>
        <dl className="kv">
          {details.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {p.descripcion && <p className="small" style={{ whiteSpace: 'pre-line' }}>{p.descripcion}</p>}
        {p.anuncio && <a className="btn secondary block" href={p.anuncio} target="_blank" rel="noopener noreferrer">Ver el anuncio en {portalDe(p.anuncio)}</a>}
      </section>

      <section className="card" aria-label="Consultas oficiales">
        <h2>Consultas oficiales</h2>
        <p className="muted small">{p.refCatastral ? 'Abre la ficha de este inmueble en el Catastro.' : 'Añade la referencia catastral al piso para abrir su ficha directamente.'}</p>
        <div className="btn-row">
          <a className="btn secondary" href={catastroUrl(p.refCatastral)} target="_blank" rel="noopener noreferrer">Catastro</a>
          <a className="btn secondary" href={REGISTRO_URL} target="_blank" rel="noopener noreferrer">Nota simple</a>
        </div>
      </section>

      <section className="card" aria-label="Propietario">
        <h2>Propietario</h2>
        {p.propietario.nombre ? (
          <dl className="kv">
            <dt>Nombre</dt><dd>{p.propietario.nombre}</dd>
            {p.propietario.dni && <><dt>DNI/NIE</dt><dd>{p.propietario.dni}</dd></>}
            {p.propietario.telefono && <><dt>Teléfono</dt><dd><a href={`tel:${p.propietario.telefono.replace(/\s/g, '')}`}>{p.propietario.telefono}</a></dd></>}
            {p.propietario.email && <><dt>Email</dt><dd>{p.propietario.email}</dd></>}
          </dl>
        ) : (
          <p className="muted small">Sin datos del propietario. <Link to={`/pisos/${id}/editar`}>Añadirlos</Link></p>
        )}
      </section>

      <FichaButton property={p} />

      <EnMiWeb property={p} fotos={photos} />

      <MatchesForProperty property={p} />

      <Attachments propertyId={id} />

      <section className="list" aria-label="Documentos">
        <h2>Documentos firmados</h2>
        {!encargo && <div className="alert warn">Falta la nota de encargo firmada.</div>}
        {docs.map((d) => (
          <Link key={d.id} to={`/documentos/${d.id}`} className="card-link">
            <div className="card">
              <div className="row">
                <strong>{d.kind === 'encargo' ? 'Nota de encargo' : 'Hoja de visita'}</strong>
                <span className="badge ok">Firmado</span>
              </div>
              <span className="muted small">{d.firmante.nombre} · {formatShort(d.signedAt)}</span>
            </div>
          </Link>
        ))}
        {subidos.map((s) => <SubidoItem key={s.id} s={s} />)}
        <Link to={`/subir?piso=${id}`} className="btn secondary block">Subir un documento ya firmado</Link>
      </section>

      <div className="list">
        <Link to={`/pisos/${id}/encargo`} className="btn primary block">{encargo ? 'Firmar una nueva nota de encargo' : 'Firmar nota de encargo'}</Link>
        <Link to={`/visitas/nueva?piso=${id}`} className="btn secondary block">Nueva hoja de visita</Link>
        <Link to={`/agenda/nueva?piso=${id}`} className="btn secondary block">Dar cita</Link>
        <Link to={`/pisos/${id}/valoracion`} className="btn secondary block">Valorar el piso (comparables)</Link>
        <ContratosDe propertyId={id} />
        <Seguimiento propertyId={id} />
        <button type="button" className="btn danger block" onClick={remove}>Borrar piso</button>
      </div>
    </Screen>
  );
}
