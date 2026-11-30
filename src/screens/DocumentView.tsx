import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { updateNotaPrivada } from '../db/repo';
import { ErrorBox } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconShare } from '../components/icons';
import { downloadBlob, shareOrDownload } from '../lib/browser';
import { formatDateTime } from '../lib/dates';
import { formatHash, verifyDocument } from '../lib/audit';

export default function DocumentView() {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const isNew = search.get('nuevo') === '1';
  const doc = useLiveQuery(() => db.documents.get(id).then((d) => d ?? null), [id]);
  const property = useLiveQuery(async () => (doc ? (await db.properties.get(doc.propertyId)) ?? null : null), [doc?.propertyId]);
  const integridad = useLiveQuery(async () => (doc ? verifyDocument(doc) : null), [doc]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (doc === undefined) return <Screen title="Documento"><Loading /></Screen>;
  if (doc === null) return <NotFound what="El documento" back="/" />;
  const back = doc.kind === 'encargo' ? `/pisos/${doc.propertyId}` : doc.buyerId ? `/compradores/${doc.buyerId}` : '/';
  const name = doc.kind === 'encargo' ? 'Nota de encargo' : 'Hoja de visita';

  /** jsPDF es grande: se carga solo cuando hace falta generar un PDF. */
  const makePdf = async () => {
    const { buildPdf, pdfFileName } = await import('../lib/pdf');
    return { blob: buildPdf(doc).output('blob'), fileName: pdfFileName(doc) };
  };

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      const { blob, fileName } = await makePdf();
      await shareOrDownload(blob, fileName, `${name} · ${doc.firmante.nombre}`);
    } catch {
      setError('No se ha podido generar o compartir el PDF.');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const { blob, fileName } = await makePdf();
      downloadBlob(blob, fileName);
    } catch {
      setError('No se ha podido generar el PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={name} back={back}>
      {isNew && <div className="alert ok" role="status">Documento firmado y guardado. Ya no se puede modificar.</div>}
      <ErrorBox message={error} />
      <div className="card">
        <dl className="kv">
          <dt>Inmueble</dt><dd>{property?.titulo ?? 'Piso borrado'}</dd>
          <dt>Firmado por</dt><dd>{doc.firmante.nombre}{doc.firmante.dni ? ` · ${doc.firmante.dni}` : ''}</dd>
          <dt>Fecha de firma</dt><dd>{formatDateTime(doc.signedAt)}{doc.remota ? ' · a distancia' : ''}</dd>
          {doc.remota && doc.enviadoAt && <><dt>Enlace enviado</dt><dd>{formatDateTime(doc.enviadoAt)}{doc.enviadoA ? ` · ${doc.enviadoA}` : ''}</dd></>}
          {doc.visitAt && <><dt>Visita</dt><dd>{formatDateTime(doc.visitAt)}</dd></>}
          {doc.venceAt && <><dt>Vence</dt><dd>{formatDateTime(doc.venceAt).split(' a las')[0]}</dd></>}
        </dl>
        {integridad === true && <div className="alert ok">Integridad comprobada: no se ha modificado desde la firma.</div>}
        {integridad === false && <div className="alert error" role="alert">¡Atención! El contenido no coincide con la huella guardada: el documento se ha alterado.</div>}
        {doc.huella && <span className="muted small" style={{ overflowWrap: 'anywhere' }}>Huella SHA-256: {formatHash(doc.huella)}</span>}
      </div>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={share} disabled={busy}><IconShare />Compartir PDF</button>
        <button type="button" className="btn secondary" onClick={download} disabled={busy}>Descargar PDF</button>
      </div>

      {doc.kind === 'visita' && <NotaEditor key={doc.id} docId={doc.id} initial={doc.notaPrivada} onError={setError} />}

      {doc.borrador && <div className="alert warn">Firmado con el texto en borrador (pendiente de revisión legal).</div>}
      <article className="doc-text" aria-label="Texto firmado">
        <h2>{doc.titulo}</h2>
        {doc.parrafos.map((p, i) => <p key={i}>{p}</p>)}
        <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <img src={doc.firmaPng} alt={`Firma de ${doc.firmante.nombre}`} className="sig-img" />
          <figcaption className="muted small">{doc.kind === 'encargo' ? 'EL PROPIETARIO' : 'EL VISITANTE'}: {doc.firmante.nombre}</figcaption>
        </figure>
        {doc.firmaAgentePng && (
          <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <img src={doc.firmaAgentePng} alt={`Firma de ${doc.agente.titular}`} className="sig-img" />
            <figcaption className="muted small">EL AGENTE: {doc.agente.titular}</figcaption>
          </figure>
        )}
      </article>
    </Screen>
  );
}

function NotaEditor({ docId, initial, onError }: { docId: string; initial: string; onError: (m: string) => void }) {
  const [nota, setNota] = useState(initial);
  const [saved, setSaved] = useState(false);
  const save = async () => {
    try {
      await updateNotaPrivada(db, docId, nota.trim());
      setSaved(true);
    } catch {
      onError('No se ha podido guardar la nota.');
    }
  };
  return (
    <div className="card">
      <div className="field">
        <label htmlFor="nota">Impresión del comprador (solo para ti, no sale en el PDF)</label>
        <textarea id="nota" rows={3} value={nota} onChange={(e) => { setNota(e.target.value); setSaved(false); }} />
      </div>
      <button type="button" className="btn secondary" onClick={save}>{saved ? 'Nota guardada' : 'Guardar nota'}</button>
    </div>
  );
}
