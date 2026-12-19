import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { cabe, LimiteError } from '../db/limites';
import { saveProperty } from '../db/repo';
import { ErrorBox, TextArea } from '../components/Fields';
import { Screen } from '../components/Layout';
import { LimiteAviso } from '../components/Pro';
import { claveDuplicado, ImportarError, leerImportacion, type PisoImportado } from '../lib/importar';
import { formatCents } from '../lib/money';
import { leerPortapapeles } from '../lib/nativo';

interface Fila { p: PisoImportado; elegido: boolean; duplicado: string | null }

async function buscarDuplicados(pisos: PisoImportado[]): Promise<(string | null)[]> {
  const existentes = await db.properties.toArray();
  const mapa = new Map<string, string>();
  for (const e of existentes) for (const k of claveDuplicado(e)) mapa.set(k, e.titulo);
  const vistos = new Set<string>();
  return pisos.map((p) => {
    const claves = claveDuplicado(p);
    const ya = claves.map((k) => mapa.get(k)).find(Boolean);
    const repetido = claves.some((k) => vistos.has(k));
    claves.forEach((k) => vistos.add(k));
    return ya ? `Ya tienes «${ya}».` : repetido ? 'Está repetido en lo que has pegado.' : null;
  });
}

const resumen = (p: PisoImportado) =>
  [p.tipo, p.operacion === 'alquiler' ? 'Alquiler' : 'Venta', p.localidad,
    p.precioCents !== undefined && `${formatCents(p.precioCents)}${p.operacion === 'alquiler' ? '/mes' : ''}`,
    p.habitaciones !== undefined && `${p.habitaciones} hab`, p.banos !== undefined && `${p.banos} ${p.banos === 1 ? 'baño' : 'baños'}`,
    p.m2 !== undefined && `${String(p.m2).replace('.', ',')} m²`].filter(Boolean).join(' · ');

export default function ImportarPisos() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [captar, setCaptar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limite, setLimite] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const abrir = async (files: FileList | null) => {
    const f = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!f) return;
    if (f.size > 5_000_000) { setError('El archivo es demasiado grande.'); return; }
    setText(await f.text());
    setFilas(null);
    setError(null);
  };

  const pegar = async () => {
    try {
      setText(await leerPortapapeles());
      setError(null);
    } catch {
      setError('No se ha podido leer el portapapeles. Pega el texto en el recuadro.');
    }
  };

  const leer = async () => {
    setError(null);
    setLimite(false);
    try {
      const pisos = leerImportacion(text);
      const dup = await buscarDuplicados(pisos);
      setFilas(pisos.map((p, i) => ({ p, elegido: !dup[i], duplicado: dup[i] })));
      setCaptar(pisos.length > 0 && pisos.every((p) => p.paraCaptar));
    } catch (e) {
      setFilas(null);
      setError(e instanceof ImportarError ? e.message : 'No se ha podido leer el texto.');
    }
  };

  const elegidas = filas?.filter((f) => f.elegido) ?? [];

  const guardar = async () => {
    if (busy || !elegidas.length) return;
    setBusy(true);
    setError(null);
    setLimite(false);
    let hechos = 0;
    let ultimo = '';
    try {
      for (const { p } of elegidas) {
        if (!(await cabe(db, 'piso'))) throw new LimiteError('piso');
        ultimo = await saveProperty(db, {
          titulo: p.titulo, tipo: p.tipo, operacion: p.operacion, direccion: p.direccion || p.localidad || p.titulo, localidad: p.localidad,
          ...(p.precioCents !== undefined ? { precioCents: p.precioCents } : {}),
          ...(p.m2 !== undefined ? { m2: p.m2 } : {}),
          ...(p.habitaciones !== undefined ? { habitaciones: p.habitaciones } : {}),
          ...(p.banos !== undefined ? { banos: p.banos } : {}),
          descripcion: p.descripcion,
          propietario: { nombre: '', dni: '', telefono: '', email: '' },
          ...(p.anuncio ? { anuncio: p.anuncio } : {}),
          ...(p.refAgencia ? { refAgencia: p.refAgencia } : {}),
          ...(captar || p.paraCaptar ? { paraCaptar: true } : {}),
        });
        hechos++;
      }
      if (hechos === 1) navigate(`/pisos/${ultimo}`, { replace: true });
      else navigate('/pisos', { replace: true, state: { aviso: `Dados de alta ${hechos} pisos.` } });
    } catch (e) {
      if (e instanceof LimiteError) {
        setLimite(true);
        if (hechos) setError(`Se han dado de alta ${hechos} de ${elegidas.length}. Para el resto necesitas InmoAgente Pro.`);
        if (filas) setFilas(filas.map((f) => (elegidas.slice(0, hechos).includes(f) ? { ...f, elegido: false, duplicado: 'Ya dado de alta.' } : f)));
      } else setError('No se ha podido dar de alta. Inténtalo otra vez.');
      setBusy(false);
    }
  };

  return (
    <Screen title="Importar de portales" back="/pisos">
      <div className="card">
        <p className="small">Copia el anuncio entero de Idealista, Fotocasa u otro portal (desde el título hasta las características) y pégalo aquí. La app saca tipo, precio, metros, habitaciones, baños, zona, descripción y enlace. Las fotos no se copian: añádelas luego desde el móvil.</p>
        <p className="small muted">También vale un paquete de varios pisos que empiece por «INMOAGENTE-PISOS».</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={pegar}>Pegar</button>
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => fileRef.current?.click()}>Abrir archivo</button>
        </div>
        <input ref={fileRef} type="file" accept=".txt,text/plain" hidden data-testid="importar-archivo" onChange={(e) => abrir(e.target.files)} />
        <TextArea label="Texto del anuncio" value={text} onChange={(v) => { setText(v); setFilas(null); }} rows={8} />
        <ErrorBox message={error} />
        {limite && <LimiteAviso tipo="piso" />}
        {!filas && <button type="button" className="btn primary block" onClick={leer}>Leer</button>}
      </div>

      {filas && (
        <>
          <section className="card" aria-label="Pisos encontrados">
            <h2>{filas.length === 1 ? 'Piso encontrado' : `${filas.length} pisos encontrados`}</h2>
            <p className="small muted">Revisa los datos. Después podrás corregir cada piso en su ficha.</p>
            <div className="list">
              {filas.map((f, i) => (
                <label key={i} className="check" data-testid="importar-fila" style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={f.elegido} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, elegido: e.target.checked } : x)))} />
                  <span>
                    <strong>{f.p.titulo}</strong>{f.p.refAgencia && <span className="muted"> · Ref {f.p.refAgencia}</span>}<br />
                    <span className="small">{resumen(f.p) || 'Sin datos: complétalo en la ficha.'}</span>
                    {f.p.direccion && <><br /><span className="small muted">{f.p.direccion}</span></>}
                    {f.duplicado && <><br /><span className="badge warn">{f.duplicado}</span></>}
                  </span>
                </label>
              ))}
            </div>
          </section>
          <div className="card">
            <label className="check"><input type="checkbox" checked={captar} onChange={(e) => setCaptar(e.target.checked)} /><span>Son pisos de particulares para captar (todavía no son de tu cartera)</span></label>
          </div>
          <button type="button" className="btn primary block" onClick={guardar} disabled={busy || !elegidas.length}>
            {busy ? 'Dando de alta…' : elegidas.length === 1 ? 'Dar de alta el piso' : `Dar de alta ${elegidas.length} pisos`}
          </button>
          <button type="button" className="btn secondary block" onClick={() => setFilas(null)}>Volver a pegar</button>
        </>
      )}
    </Screen>
  );
}
