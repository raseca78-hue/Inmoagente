import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ErrorBox } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconShare } from '../components/icons';
import { PdfSlot } from '../components/PdfSlot';
import { SubidoForm } from '../components/SubidoForm';
import { db } from '../db/db';
import { RepoError } from '../db/repo';
import { borrarSubido, cambiarSubido, validarSubido, type DatosSubido } from '../db/subidos';
import { shareOrDownload } from '../lib/browser';
import { dayText } from '../lib/contratos';
import { todayMadrid } from '../lib/dates';

/** Documento firmado que se subió: verlo, enviarlo, corregir sus datos o borrarlo. */
export default function SubidoDetail() {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [errPdf, setErrPdf] = useState<string | null>(null);
  const [edit, setEdit] = useState<DatosSubido | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const s = await db.subidos.get(id);
    if (!s) return null;
    const [pisos, clientes] = await Promise.all([db.properties.orderBy('updatedAt').reverse().toArray(), db.buyers.orderBy('nombre').toArray()]);
    return { s, pisos, clientes };
  }, [id]);
  useEffect(() => {
    let off = false;
    db.subidos.get(id).then(async (s) => {
      if (s && !off) setBytes(new Uint8Array(await s.blob.arrayBuffer()));
    }).catch(() => !off && setErrPdf('No se puede abrir el PDF.'));
    return () => { off = true; };
  }, [id]);

  if (data === undefined) return <Screen title="Documento" back="/"><Loading /></Screen>;
  if (data === null) return <NotFound what="El documento" back="/" />;
  const { s, pisos, clientes } = data;
  const piso = pisos.find((p) => p.id === s.propertyId);
  const cliente = clientes.find((c) => c.id === s.buyerId);

  const enviar = async () => {
    setError(null);
    try {
      await shareOrDownload(s.blob, s.nombre, s.titulo);
    } catch {
      setError('No se ha podido compartir el documento.');
    }
  };
  const guardar = async () => {
    const e = validarSubido(edit!, todayMadrid());
    setErrores(e);
    if (Object.keys(e).length) return;
    try {
      await cambiarSubido(db, id, edit!);
      setEdit(null);
      window.scrollTo(0, 0);
    } catch (x) {
      setError(x instanceof RepoError ? x.message : 'No se han podido guardar los cambios.');
    }
  };
  const borrar = async () => {
    if (!window.confirm(`¿Borrar «${s.titulo}»? Es un documento firmado: asegúrate de tener otra copia. No se puede deshacer.`)) return;
    await borrarSubido(db, id);
    navigate(s.clase === 'contrato' ? '/contratos' : '/', { replace: true });
  };

  if (edit) {
    return (
      <Screen title="Corregir datos" back={`/subidos/${id}`}>
        <SubidoForm d={edit} onChange={setEdit} errores={errores} pisos={pisos} clientes={clientes} />
        <ErrorBox message={error} />
        <button type="button" className="btn primary block" onClick={guardar}>Guardar cambios</button>
        <button type="button" className="btn secondary block" onClick={() => setEdit(null)}>Cancelar</button>
      </Screen>
    );
  }
  return (
    <Screen title={s.titulo} back={s.clase === 'contrato' ? '/contratos' : piso ? `/pisos/${piso.id}` : '/'}>
      {search.get('nuevo') === '1' && (
        <div className="alert ok" role="status">
          Guardado en {[s.clase === 'contrato' ? 'Contratos' : 'Documentos firmados', piso && `el piso «${piso.titulo}»`, cliente && `la ficha de ${cliente.nombre}`].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1')}.
        </div>
      )}
      <ErrorBox message={error} />
      <section className="card" aria-label="Datos del documento">
        <dl className="kv">
          <dt>Firmado el</dt><dd>{dayText(s.firmadoEl)}</dd>
          {s.venceEl && <><dt>Vence</dt><dd>{dayText(s.venceEl)}</dd></>}
          {s.personas.map((p, i) => <div key={i} style={{ display: 'contents' }}><dt>{p.rol || 'Firmante'}</dt><dd>{p.nombre}{p.dni ? ` · ${p.dni}` : ''}</dd></div>)}
          {piso && <><dt>Piso</dt><dd><Link to={`/pisos/${piso.id}`}>{piso.titulo}</Link></dd></>}
          {cliente && <><dt>Cliente</dt><dd><Link to={`/compradores/${cliente.id}`}>{cliente.nombre}</Link></dd></>}
        </dl>
        <p className="muted small">PDF subido tal cual. La app no comprueba las firmas de un documento hecho fuera.</p>
      </section>
      <PdfSlot bytes={bytes} error={errPdf} paginas={s.paginas ?? 1} />
      <button type="button" className="btn primary block" onClick={enviar}><IconShare />Enviar o guardar el PDF</button>
      <button type="button" className="btn secondary block" onClick={() => { setErrores({}); setEdit({ clase: s.clase, titulo: s.titulo, firmadoEl: s.firmadoEl, venceEl: s.venceEl ?? '', personas: s.personas, propertyId: s.propertyId ?? '', buyerId: s.buyerId ?? '' }); }}>Corregir datos</button>
      <button type="button" className="btn danger block" onClick={borrar}>Borrar</button>
    </Screen>
  );
}
