import { useRef, useState } from 'react';
import { ErrorBox } from './Fields';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';
import type { DocumentText } from '../lib/documents';
import type { Point } from '../lib/signature';

/**
 * Muestra el texto exacto que se va a firmar, la casilla de protección de datos y el lienzo de firma.
 * `onSign` recibe la firma en PNG y sus trazos, y devuelve un mensaje de error o null si todo fue bien.
 * `remote`: lo firma el propietario en su propio móvil (enlace de WhatsApp).
 */
export function SignStep({
  doc, borrador, onSign, onBack, remote = false,
}: {
  doc: DocumentText;
  borrador: boolean;
  onSign: (png: string, strokes: Point[][]) => Promise<string | null>;
  onBack?: () => void;
  remote?: boolean;
}) {
  const pad = useRef<SignaturePadHandle>(null);
  const [valid, setValid] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sign = async () => {
    if (busy) return;
    const png = pad.current?.toPng();
    if (!png) {
      setError('La firma está vacía o es demasiado corta.');
      return;
    }
    if (!consent) {
      setError('Debe aceptar el tratamiento de datos para firmar.');
      return;
    }
    setBusy(true);
    setError(null);
    const err = await onSign(png, pad.current?.strokes() ?? []);
    if (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <div className="list">
      {borrador && (
        <div className="alert warn">Texto en borrador: debe revisarlo un abogado antes de usarlo con clientes reales.</div>
      )}
      <article className="doc-text" aria-label="Texto del documento">
        <h2>{doc.titulo}</h2>
        {doc.parrafos.map((p, i) => <p key={i}>{p}</p>)}
      </article>
      {!remote && <p className="muted small">Entregue el móvil a {doc.firmante.nombre} para que lea el documento y firme.</p>}
      <label className="check">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>He leído el documento y acepto el tratamiento de mis datos personales según lo indicado.</span>
      </label>
      <SignaturePad ref={pad} label={`Firma de ${doc.firmante.nombre}`} onChange={setValid} />
      <ErrorBox message={error} />
      <button type="button" className="btn primary block" onClick={sign} disabled={!valid || !consent || busy}>
        {busy ? 'Guardando…' : remote ? 'Firmar' : 'Firmar y guardar'}
      </button>
      {onBack && <button type="button" className="btn secondary block" onClick={onBack} disabled={busy}>Cambiar condiciones</button>}
    </div>
  );
}
