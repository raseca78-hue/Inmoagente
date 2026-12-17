import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ErrorBox } from './Fields';
import { detectarHoja, esquinasValidas, fotoEntera, girar, type Esquinas, type Imagen } from '../lib/escaner';
import { aJpeg, leerFoto, prepararHoja, prepararSola } from '../lib/escaner-foto';
import { FotosError } from '../lib/fotos-pdf';

const NOMBRES = ['superior izquierda', 'superior derecha', 'inferior derecha', 'inferior izquierda'];
const LUPA = 120;

/** Deja que el navegador pinte el «Preparando…» antes de ponerse a calcular. */
const respirar = () => new Promise((r) => setTimeout(r, 30));

interface Foto {
  img: Imagen;
  url: string;
  q: Esquinas;
  encontrada: boolean;
}

/** Pantalla del escáner: enseña cada foto con el borde de la hoja marcado, para corregirlo con el dedo si hace falta. */
export function AjustarHoja({ files, onListo, onCancelar }: { files: File[]; onListo: (hojas: Blob[]) => void; onCancelar: () => void }) {
  const [i, setI] = useState(0);
  const [foto, setFoto] = useState<Foto | null>(null);
  const [blanquear, setBlanquear] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tocando, setTocando] = useState<number | null>(null);
  const hechas = useRef<Blob[]>([]);
  const caja = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const mostrar = async (img: Imagen): Promise<Foto> => {
    const q = detectarHoja(img);
    return { img, url: URL.createObjectURL(await aJpeg(img, 0.7)), q: q ?? fotoEntera(img.width, img.height), encontrada: !!q };
  };

  useEffect(() => {
    let alive = true;
    leerFoto(files[i]).then(mostrar).then(
      (f) => (alive ? setFoto(f) : URL.revokeObjectURL(f.url)),
      (e) => alive && setError(e instanceof FotosError ? e.message : 'No se ha podido abrir la foto.'),
    );
    return () => {
      alive = false;
    };
  }, [files, i]);
  useEffect(() => () => {
    if (foto) URL.revokeObjectURL(foto.url);
  }, [foto?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ventana a pantalla completa: la página de debajo no se mueve.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  const siguiente = (hoja?: Blob) => {
    if (hoja) hechas.current.push(hoja);
    if (i + 1 < files.length) {
      setFoto(null);
      setError(null);
      setI(i + 1);
    }
    else if (hechas.current.length) onListo(hechas.current);
    else onCancelar();
  };
  /** Cancelar no pierde las hojas que ya se habían aceptado. */
  const cancelar = () => (hechas.current.length ? onListo(hechas.current) : onCancelar());
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await respirar();
      await fn();
    } catch (e) {
      setError(e instanceof FotosError ? e.message : 'No se ha podido preparar la hoja.');
    } finally {
      setBusy(false);
    }
  };

  const mover = (n: number, x: number, y: number) => {
    setFoto((f) => {
      if (!f) return f;
      const q = f.q.map((p, j) => (j === n ? { x: Math.min(f.img.width, Math.max(0, x)), y: Math.min(f.img.height, Math.max(0, y)) } : p)) as Esquinas;
      return { ...f, q };
    });
  };
  const arrastrar = (n: number) => (e: PointerEvent) => {
    if (tocando !== n || !foto || !caja.current) return;
    const r = caja.current.getBoundingClientRect();
    mover(n, ((e.clientX - r.left) / r.width) * foto.img.width, ((e.clientY - r.top) / r.height) * foto.img.height);
  };
  const teclas = (n: number) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || !foto) return;
    e.preventDefault();
    const paso = Math.max(foto.img.width, foto.img.height) / 200;
    mover(n, foto.q[n].x + d[0] * paso, foto.q[n].y + d[1] * paso);
  };

  const valida = !!foto && esquinasValidas(foto.q, foto.img.width, foto.img.height);
  const usar = () => run(async () => siguiente(await prepararHoja(foto!.img, foto!.q, blanquear)));
  const todas = () => run(async () => {
    hechas.current.push(await prepararHoja(foto!.img, foto!.q, blanquear));
    for (const f of files.slice(i + 1)) hechas.current.push(await prepararSola(f, blanquear));
    onListo(hechas.current);
  });
  const rotar = () => run(async () => {
    const img = girar(foto!.img);
    const url = URL.createObjectURL(await aJpeg(img, 0.7));
    const h = foto!.img.height;
    const [a, b, c, d] = foto!.q.map((p) => ({ x: h - p.y, y: p.x }));
    setFoto({ ...foto!, img, url, q: [d, a, b, c] });
  });
  const entera = !!foto && JSON.stringify(foto.q) === JSON.stringify(fotoEntera(foto.img.width, foto.img.height));

  const p = tocando !== null && foto ? foto.q[tocando] : null;
  return (
    <div className="escaner" role="dialog" aria-modal="true" aria-label="Ajustar la hoja" ref={panel} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && !busy && cancelar()}>
      <div className="escaner-barra">
        <button type="button" className="link-btn" onClick={cancelar} disabled={busy}>{i > 0 ? 'Terminar' : 'Cancelar'}</button>
        <strong>{files.length > 1 ? `Hoja ${i + 1} de ${files.length}` : 'Ajustar la hoja'}</strong>
        <button type="button" className="link-btn" onClick={rotar} disabled={!foto || busy}>Girar</button>
      </div>
      <div className="escaner-foto">
        {!foto && !error && <p role="status">Buscando la hoja…</p>}
        {foto && (
          <div ref={caja} className="escaner-caja" style={{ aspectRatio: `${foto.img.width} / ${foto.img.height}`, ['--ar' as string]: foto.img.width / foto.img.height }}>
            <img src={foto.url} alt="Foto de la hoja" draggable={false} />
            <svg viewBox={`0 0 ${foto.img.width} ${foto.img.height}`} aria-hidden="true">
              <path fillRule="evenodd" className="velo" d={`M0 0H${foto.img.width}V${foto.img.height}H0Z M${foto.q.map((e) => `${e.x} ${e.y}`).join('L')}Z`} />
              <polygon points={foto.q.map((e) => `${e.x},${e.y}`).join(' ')} vectorEffect="non-scaling-stroke" />
            </svg>
            {foto.q.map((e, n) => (
              <button
                key={n} type="button" className="esquina" aria-label={`Esquina ${NOMBRES[n]}`} disabled={busy}
                style={{ left: `${(e.x / foto.img.width) * 100}%`, top: `${(e.y / foto.img.height) * 100}%` }}
                onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); setTocando(n); }}
                onPointerMove={arrastrar(n)} onPointerUp={() => setTocando(null)} onPointerCancel={() => setTocando(null)} onKeyDown={teclas(n)}
              />
            ))}
            {p && <Lupa foto={foto} x={p.x} y={p.y} />}
          </div>
        )}
      </div>
      <div className="escaner-pie">
        <ErrorBox message={error} />
        {foto && <p className="small" role="status">{!valida ? 'Las esquinas se cruzan: colócalas en las puntas de la hoja.' : foto.encontrada ? 'Si el borde no coincide con la hoja, arrastra las esquinas.' : 'No veo bien el borde de la hoja: arrastra las esquinas hasta sus puntas, o usa la foto entera.'}</p>}
        {foto && (
          <div className="escaner-opciones">
            <label className="check"><input type="checkbox" checked={blanquear} onChange={(e) => setBlanquear(e.target.checked)} /><span>Quitar sombras</span></label>
            {!entera && <button type="button" className="link-btn" disabled={busy} onClick={() => setFoto({ ...foto, q: fotoEntera(foto.img.width, foto.img.height) })}>Foto entera</button>}
          </div>
        )}
        {foto ? (
          <button type="button" className="btn primary block" onClick={usar} disabled={busy || !valida}>{busy ? 'Preparando…' : 'Usar esta hoja'}</button>
        ) : error && <button type="button" className="btn primary block" onClick={() => siguiente()}>{i + 1 < files.length ? 'Saltar esta foto' : 'Cerrar'}</button>}
        {foto && files.length - i > 1 && <button type="button" className="btn escaner-todas block" onClick={todas} disabled={busy || !valida}>{files.length - i === 2 ? 'Usar esta y la que falta sin revisar' : `Usar esta y las ${files.length - i - 1} que faltan sin revisar`}</button>}
      </div>
    </div>
  );
}

/** El dedo tapa la esquina: se enseña ampliada en el lado contrario. */
function Lupa({ foto, x, y }: { foto: Foto; x: number; y: number }) {
  const { width, height } = foto.img;
  const zoom = (LUPA * 7) / Math.max(width, height);
  return (
    <div
      className="lupa" aria-hidden="true"
      style={{
        width: LUPA, height: LUPA, [x < width / 2 ? 'right' : 'left']: 8, [y < height / 2 ? 'bottom' : 'top']: 8,
        backgroundImage: `url(${foto.url})`, backgroundSize: `${width * zoom}px ${height * zoom}px`, backgroundPosition: `${LUPA / 2 - x * zoom}px ${LUPA / 2 - y * zoom}px`,
      }}
    />
  );
}
