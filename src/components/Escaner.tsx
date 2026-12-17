import { useRef, useState } from 'react';
import { AjustarHoja } from './AjustarHoja';
import { ErrorBox } from './Fields';
import { BlobImage } from './PhotoThumb';
import { escanearNativo } from '../lib/nativo';
import { FotosError, fotosAPdf, MAX_FOTOS } from '../lib/fotos-pdf';

interface Props {
  titulo: string;
  disabled?: boolean;
  /** Guarda el PDF con todas las hojas. Si lanza un error, las hojas se quedan para volver a intentarlo. */
  onPdf: (bytes: Uint8Array<ArrayBuffer>) => Promise<void>;
  /** Texto de un error conocido, o null para el genérico. */
  mensajeError: (e: unknown) => string | null;
  textoGuardar: (n: number) => string;
}

/** Escanea una o varias hojas de papel y las une en un PDF. En el iPhone, con el escáner de Apple. */
export function Escaner({ titulo, disabled, onPdf, mensajeError, textoGuardar }: Props) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [porAjustar, setPorAjustar] = useState<File[] | null>(null);
  const [hojas, setHojas] = useState<Blob[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const anadir = (nuevas: Blob[]) => {
    setPorAjustar(null);
    if (hojas.length + nuevas.length > MAX_FOTOS) setMsg(`Como mucho ${MAX_FOTOS} hojas por documento.`);
    setHojas((h) => [...h, ...nuevas].slice(0, MAX_FOTOS));
  };
  const elegir = (list: FileList | null) => {
    const fotos = Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)).slice(0, MAX_FOTOS);
    for (const r of [camara, galeria]) if (r.current) r.current.value = '';
    setMsg(null);
    if (fotos.length) setPorAjustar(fotos);
  };
  const escanear = async () => {
    setMsg(null);
    try {
      const r = await escanearNativo();
      if (r === 'no-disponible') camara.current?.click();
      else if (r.length) anadir(r);
    } catch {
      setMsg('No se ha podido abrir la cámara. Comprueba en los ajustes del móvil que InmoAgente puede usarla.');
    }
  };
  const guardar = async () => {
    if (busy || !hojas.length) return;
    setBusy(true);
    setMsg(null);
    try {
      await onPdf(await fotosAPdf(hojas, titulo || 'Documento'));
      setHojas([]);
    } catch (e) {
      setMsg(mensajeError(e) ?? (e instanceof FotosError ? e.message : 'No se han podido unir las hojas en un PDF.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="list">
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={escanear} disabled={disabled || busy}>{hojas.length ? 'Escanear otra' : 'Escanear'}</button>
        <button type="button" className="btn secondary" onClick={() => galeria.current?.click()} disabled={disabled || busy}>Elegir fotos</button>
      </div>
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden data-testid="camara-input" onChange={(e) => elegir(e.target.files)} />
      <input ref={galeria} type="file" accept="image/*" multiple hidden data-testid="fotos-input" onChange={(e) => elegir(e.target.files)} />
      <ErrorBox message={msg} />
      {porAjustar && <AjustarHoja files={porAjustar} onListo={anadir} onCancelar={() => setPorAjustar(null)} />}
      {hojas.length > 0 && (
        <div className="list" aria-label="Hojas escaneadas">
          <p className="small">{hojas.length} {hojas.length === 1 ? 'hoja' : 'hojas, en este orden'}:</p>
          <ol className="hojas">
            {hojas.map((h, i) => (
              <li key={i}>
                <BlobImage blob={h} alt={`Hoja ${i + 1}`} />
                <button type="button" className="link-btn danger" onClick={() => setHojas((x) => x.filter((_, j) => j !== i))} disabled={busy} aria-label={`Quitar la hoja ${i + 1}`}>Quitar</button>
              </li>
            ))}
          </ol>
          <button type="button" className="btn primary block" onClick={guardar} disabled={disabled || busy}>{busy ? 'Preparando el PDF…' : textoGuardar(hojas.length)}</button>
        </div>
      )}
    </div>
  );
}
