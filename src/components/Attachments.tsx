import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useRef, useState } from 'react';
import { db } from '../db/db';
import { addAttachment, checkAttachmentFile, deleteAttachment, listAttachments, missingRequired, RepoError } from '../db/repo';
import { ErrorBox } from './Fields';
import { Escaner } from './Escaner';
import { IconPlus } from './icons';
import { formatBytes, openBlob, resizeImage, shareOrDownload } from '../lib/browser';
import { formatShort, todayMadrid } from '../lib/dates';
import { ATTACHMENT_TYPES, REQUIRED_ATTACHMENTS, type AttachmentType } from '../lib/types';

/** Documentación del piso: nota simple, certificado energético, IBI… en PDF o foto. */
export function Attachments({ propertyId }: { propertyId: string }) {
  const items = useLiveQuery(() => listAttachments(db, propertyId), [propertyId]);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectId = useId();
  const [tipo, setTipo] = useState<AttachmentType | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!items) return null;
  const faltan = missingRequired(items, REQUIRED_ATTACHMENTS);
  const tipoActual: AttachmentType = tipo || faltan[0] || 'Otro';

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      const err = checkAttachmentFile(file);
      if (err) {
        problems.push(err);
        continue;
      }
      try {
        // Las fotos de documentos se reducen, pero menos que las del piso, para que se lean bien.
        const isImage = file.type.startsWith('image/');
        const blob = isImage ? await resizeImage(file, 2400) : file;
        const nombre = isImage ? file.name.replace(/\.(heic|heif|png|webp)$/i, '.jpg') : file.name;
        await addAttachment(db, { propertyId, tipo: tipoActual, nombre, blob });
      } catch (e) {
        problems.push(e instanceof RepoError || e instanceof Error ? e.message : `No se ha podido guardar «${file.name}».`);
      }
    }
    setError(problems.length ? problems.join(' ') : null);
    setTipo('');
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <section className="card" aria-label="Documentación">
      <h2>Documentación ({items.length})</h2>
      <ul className="checklist" aria-label="Documentos imprescindibles">
        {REQUIRED_ATTACHMENTS.map((t) => {
          const ok = !faltan.includes(t);
          return (
            <li key={t} className="row small">
              <span>{t}</span>
              <span className={ok ? 'badge ok' : 'badge warn'}>{ok ? 'Tengo' : 'Falta'}</span>
            </li>
          );
        })}
      </ul>

      <div className="field">
        <label htmlFor={selectId}>Tipo de documento</label>
        <select id={selectId} value={tipoActual} onChange={(e) => setTipo(e.target.value as AttachmentType)}>
          {ATTACHMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <button type="button" className="btn secondary block" onClick={() => fileRef.current?.click()} disabled={busy}>
        <IconPlus size={18} />{busy ? 'Guardando…' : 'Adjuntar PDF o foto'}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,image/*"
        multiple
        hidden
        data-testid="attachment-input"
        onChange={(e) => onFiles(e.target.files)}
      />
      <ErrorBox message={error} />
      <p className="small"><strong>Si lo tienes en papel</strong></p>
      <Escaner
        titulo={tipoActual} disabled={busy} textoGuardar={(n) => `Guardar como «${tipoActual}» (${n} ${n === 1 ? 'hoja' : 'hojas'})`}
        mensajeError={(e) => (e instanceof RepoError ? e.message : null)}
        onPdf={async (bytes) => {
          const nombre = `${tipoActual.replace(/[\\/:*?"<>|]+/g, '-')} ${todayMadrid()}.pdf`;
          await addAttachment(db, { propertyId, tipo: tipoActual, nombre, blob: new Blob([bytes], { type: 'application/pdf' }) });
          setTipo('');
        }}
      />

      {items.length > 0 && (
        <ul className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="Documentos adjuntos">
          {items.map((a) => (
            <li key={a.id} className="attachment">
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong className="small">{a.tipo}</strong>
                <span className="muted small" style={{ display: 'block', overflowWrap: 'anywhere' }}>
                  {a.nombre} · {formatBytes(a.blob.size)} · {formatShort(a.createdAt)}
                </span>
              </div>
              <div className="attachment-actions">
                <button type="button" className="link-btn" onClick={() => openBlob(a.blob)} aria-label={`Ver ${a.tipo}`}>Ver</button>
                <button
                  type="button"
                  className="link-btn"
                  aria-label={`Compartir ${a.tipo}`}
                  onClick={async () => {
                    try {
                      await shareOrDownload(a.blob, a.nombre, a.tipo);
                    } catch {
                      setError('No se ha podido compartir el documento.');
                    }
                  }}
                >
                  Enviar
                </button>
                <button
                  type="button"
                  className="link-btn danger"
                  aria-label={`Borrar ${a.tipo}`}
                  onClick={async () => {
                    if (window.confirm(`¿Borrar «${a.nombre}»?`)) await deleteAttachment(db, a.id);
                  }}
                >
                  Borrar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
