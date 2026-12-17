import { useEffect, useId, useRef, useState } from 'react';
import { crearReconocedor, errorDictado, hayDictado, unirDictado, type Reconocedor } from '../lib/dictado';
import { IconMic } from './icons';

/** Si en este tiempo el móvil ni pide permiso ni empieza a escuchar, se da por imposible (pasa en algunas apps instaladas). */
const ESPERA_MS = 20_000;

/** Cuadro de texto con botón para dictar. Si el móvil no tiene dictado, es un cuadro normal. */
export function TextoDictado({ label, value, onChange, rows, placeholder }: { label: string; value: string; onChange: (v: string) => void; rows: number; placeholder?: string }) {
  const id = useId();
  const [oyendo, setOyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const rec = useRef<Reconocedor | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const soltar = () => {
    window.clearTimeout(timer.current);
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onstart = r.onresult = r.onerror = r.onend = null;
      r.abort();
    }
  };
  useEffect(() => soltar, []);

  const empezar = () => {
    const r = crearReconocedor();
    if (!r) return;
    soltar();
    rec.current = r;
    const base = value;
    setAviso(null);
    setOyendo(true);
    const fin = (msg: string | null) => {
      soltar();
      setOyendo(false);
      setAviso(msg);
    };
    let oido = false;
    r.lang = 'es-ES';
    r.interimResults = true;
    r.continuous = false;
    r.onstart = () => window.clearTimeout(timer.current);
    r.onresult = (e) => {
      const dicho = Array.from(e.results, (x) => x[0].transcript).join(' ');
      if (dicho.trim()) oido = true;
      onChange(unirDictado(base, dicho));
    };
    r.onerror = (e) => fin(errorDictado(e.error));
    r.onend = () => fin(oido ? null : errorDictado('no-speech'));
    timer.current = window.setTimeout(() => fin(errorDictado('sin-respuesta')), ESPERA_MS);
    try {
      r.start();
    } catch {
      fin(errorDictado('sin-respuesta'));
    }
  };

  return (
    <div className="field">
      <div className="row">
        <label htmlFor={id}>{label}</label>
        {hayDictado() && (
          <button type="button" className={`mic-btn${oyendo ? ' on' : ''}`} aria-pressed={oyendo} aria-label={oyendo ? `Parar de dictar: ${label}` : `Dictar: ${label}`} onClick={oyendo ? () => rec.current?.stop() : empezar}>
            <IconMic />{oyendo ? 'Parar' : 'Dictar'}
          </button>
        )}
      </div>
      <textarea id={id} rows={rows} value={value} readOnly={oyendo} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {oyendo && <span className="muted small" role="status">Escuchando… habla con normalidad.</span>}
      {aviso && <span className="small" role="status" style={{ color: 'var(--warn)' }}>{aviso}</span>}
    </div>
  );
}
