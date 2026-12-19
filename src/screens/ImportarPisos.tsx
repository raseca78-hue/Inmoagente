import { Fragment, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { cabe, LimiteError } from '../db/limites';
import { addPhotos, saveProperty } from '../db/repo';
import { descargarFotos } from '../lib/fotos-portal';
import { ErrorBox, TextArea } from '../components/Fields';
import { Screen } from '../components/Layout';
import { LimiteAviso } from '../components/Pro';
import { claveDuplicado, ImportarError, leerImportacion, type PisoImportado } from '../lib/importar';
import { formatCents } from '../lib/money';
import { leerPortapapeles } from '../lib/nativo';

interface Dup { texto: string; id?: string; fotos: number }
interface Fila { p: PisoImportado; elegido: boolean; duplicado: string | null; existenteId?: string; soloFotos: boolean }

async function buscarDuplicados(pisos: PisoImportado[]): Promise<(Dup | null)[]> {
  const existentes = await db.properties.toArray();
  const mapa = new Map<string, { titulo: string; id: string }>();
  for (const e of existentes) for (const k of claveDuplicado(e)) mapa.set(k, { titulo: e.titulo, id: e.id });
  const vistos = new Set<string>();
  const out: (Dup | null)[] = [];
  for (const p of pisos) {
    const claves = claveDuplicado(p);
    const ya = claves.map((k) => mapa.get(k)).find(Boolean);
    const repetido = claves.some((k) => vistos.has(k));
    claves.forEach((k) => vistos.add(k));
    if (ya) out.push({ texto: `Ya tienes «${ya.titulo}».`, id: ya.id, fotos: await db.photos.where('propertyId').equals(ya.id).count() });
    else out.push(repetido ? { texto: 'Está repetido en lo que has pegado.', fotos: 0 } : null);
  }
  return out;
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
  const [estado, setEstado] = useState('');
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
      setFilas(pisos.map((p, i) => {
        const d = dup[i];
        return { p, elegido: !d, duplicado: d?.texto ?? null, ...(d?.id ? { existenteId: d.id } : {}), soloFotos: !!(d?.id && d.fotos === 0 && p.fotos?.length) };
      }));
      setCaptar(pisos.length > 0 && pisos.every((p) => p.paraCaptar));
    } catch (e) {
      setFilas(null);
      setError(e instanceof ImportarError ? e.message : 'No se ha podido leer el texto.');
    }
  };

  const elegidas = filas?.filter((f) => f.elegido) ?? [];
  const soloFotos = filas?.filter((f) => !f.elegido && f.soloFotos && f.existenteId) ?? [];
  const totalFotos = [...elegidas, ...soloFotos].reduce((n, f) => n + (f.p.fotos?.length ?? 0), 0);

  /** Descarga las fotos de un piso y las guarda en su ficha. Devuelve cuántas no han llegado. */
  const traerFotos = async (id: string, p: PisoImportado, cuenta: { hechas: number }): Promise<number> => {
    if (!p.fotos?.length) return 0;
    const base = cuenta.hechas;
    const { blobs, fallos } = await descargarFotos(p.fotos, (n) => { cuenta.hechas = base + n; setEstado(`Descargando fotos ${cuenta.hechas} de ${totalFotos}…`); });
    if (blobs.length) await addPhotos(db, id, blobs);
    return fallos;
  };

  const guardar = async () => {
    if (busy || (!elegidas.length && !soloFotos.length)) return;
    setBusy(true);
    setError(null);
    setLimite(false);
    let hechos = 0;
    let ultimo = '';
    let fallos = 0;
    const cuenta = { hechas: 0 };
    try {
      for (const f of soloFotos) fallos += await traerFotos(f.existenteId as string, f.p, cuenta);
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
        fallos += await traerFotos(ultimo, p, cuenta);
      }
      const fotosOk = cuenta.hechas - fallos;
      const partes = [hechos === 1 ? 'Piso dado de alta.' : hechos ? `Dados de alta ${hechos} pisos.` : '',
        totalFotos ? `${fotosOk} ${fotosOk === 1 ? 'foto guardada' : 'fotos guardadas'}.` : '',
        fallos ? `${fallos} ${fallos === 1 ? 'foto no se ha podido' : 'fotos no se han podido'} descargar: añádelas desde el móvil.` : ''].filter(Boolean);
      if (hechos === 1 && !totalFotos) navigate(`/pisos/${ultimo}`, { replace: true });
      else navigate('/pisos', { replace: true, state: { aviso: partes.join(' ') } });
    } catch (e) {
      if (e instanceof LimiteError) {
        setLimite(true);
        if (hechos) setError(`Se han dado de alta ${hechos} de ${elegidas.length}. Para el resto necesitas InmoAgente Pro.`);
        if (filas) setFilas(filas.map((f) => (elegidas.slice(0, hechos).includes(f) ? { ...f, elegido: false, duplicado: 'Ya dado de alta.' } : f)));
      } else setError('No se ha podido dar de alta. Inténtalo otra vez.');
      setBusy(false);
      setEstado('');
    }
  };

  return (
    <Screen title="Importar de portales" back="/pisos">
      <div className="card">
        <p className="small">Copia el anuncio entero de Idealista, Fotocasa u otro portal (desde el título hasta las características) y pégalo aquí. La app saca tipo, precio, metros, habitaciones, baños, zona, descripción y enlace. Las fotos de un anuncio copiado no vienen en el texto: añádelas luego desde el móvil.</p>
        <p className="small muted">También vale un paquete de varios pisos que empiece por «INMOAGENTE-PISOS». Si el paquete trae fotos de tus anuncios, se descargan y se guardan en cada piso.</p>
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
                <Fragment key={i}>
                <label className="check" data-testid="importar-fila" style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={f.elegido} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, elegido: e.target.checked } : x)))} />
                  <span>
                    <strong>{f.p.titulo}</strong>{f.p.refAgencia && <span className="muted"> · Ref {f.p.refAgencia}</span>}<br />
                    <span className="small">{resumen(f.p) || 'Sin datos: complétalo en la ficha.'}</span>
                    {f.p.direccion && <><br /><span className="small muted">{f.p.direccion}</span></>}
                    {!!f.p.fotos?.length && <><br /><span className="small muted">{f.p.fotos.length} {f.p.fotos.length === 1 ? 'foto' : 'fotos'}</span></>}
                    {f.duplicado && <><br /><span className="badge warn">{f.duplicado}</span></>}
                  </span>
                </label>
                {f.existenteId && !f.elegido && !!f.p.fotos?.length && (
                  <label className="check small" style={{ marginLeft: 32 }}>
                    <input type="checkbox" checked={f.soloFotos} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, soloFotos: e.target.checked } : x)))} />
                    <span>Añadir sus {f.p.fotos.length} fotos al piso que ya tienes</span>
                  </label>
                )}
                </Fragment>
              ))}
            </div>
          </section>
          <div className="card">
            <label className="check"><input type="checkbox" checked={captar} onChange={(e) => setCaptar(e.target.checked)} /><span>Son pisos de particulares para captar (todavía no son de tu cartera)</span></label>
          </div>
          {busy && estado && <p className="small muted" role="status" aria-live="polite">{estado}</p>}
          <button type="button" className="btn primary block" onClick={guardar} disabled={busy || (!elegidas.length && !soloFotos.length)}>
            {busy ? (estado ? 'Guardando…' : 'Dando de alta…')
              : !elegidas.length ? (soloFotos.length ? `Añadir las fotos (${totalFotos})` : 'Elige algún piso')
              : elegidas.length === 1 ? 'Dar de alta el piso' : `Dar de alta ${elegidas.length} pisos`}
          </button>
          <button type="button" className="btn secondary block" onClick={() => setFilas(null)}>Volver a pegar</button>
        </>
      )}
    </Screen>
  );
}
