import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { RepoError } from '../db/repo';
import { guardarFirma } from '../db/recibir';
import { Screen } from '../components/Layout';
import { ErrorBox } from '../components/Fields';
import { strokesToPng } from '../lib/signature-png';
import { copiarTexto } from '../lib/nativo';
import { appBaseUrl, RemoteError } from '../lib/remote';

/** El agente abre el enlace que le devolvió el propietario: se comprueba la firma y se guarda el documento. */
export default function ReceiveSign() {
  const [search] = useSearchParams();
  const d = search.get('d') ?? '';
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [noRequest, setNoRequest] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const r = await guardarFirma(db, d, strokesToPng);
        navigate(r.ruta, { replace: true });
      } catch (e) {
        if (e instanceof RepoError && e.message === 'NO_REQUEST') setNoRequest(true);
        else setError(e instanceof RepoError || e instanceof RemoteError ? e.message : 'No se ha podido guardar la firma.');
      }
    })();
  }, [d, navigate]);

  const copy = async () => {
    try {
      await copiarTexto(`${appBaseUrl()}${location.hash}`);
      setCopied(true);
    } catch {
      setError('No se ha podido copiar el enlace.');
    }
  };

  if (noRequest) {
    return (
      <Screen title="Firma recibida">
        <div className="alert warn">
          No encuentro en esta app el documento que enviaste. Suele pasar cuando el enlace se abre en Safari y usas InmoAgente desde el icono
          de la pantalla de inicio (son almacenes distintos).
        </div>
        <div className="card">
          <strong>Qué hacer</strong>
          <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
            <li>Pulsa «Copiar enlace».</li>
            <li>Abre InmoAgente desde el icono con el que enviaste la nota.</li>
            <li>En Inicio, pégalo en «Recibir firma».</li>
          </ol>
        </div>
        <button type="button" className="btn primary block" onClick={copy}>{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
        <p className="muted small">Si anulaste ese envío o cambiaste el documento, la firma ya no se puede guardar: envía uno nuevo.</p>
      </Screen>
    );
  }

  return (
    <Screen title="Firma recibida">
      {error ? (
        <>
          <ErrorBox message={error} />
          <Link to="/" className="btn secondary block">Ir al inicio</Link>
        </>
      ) : (
        <p className="muted" role="status">Comprobando y guardando la firma…</p>
      )}
    </Screen>
  );
}
