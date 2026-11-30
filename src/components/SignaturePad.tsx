import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { SignatureModel, type Point } from '../lib/signature';
import { drawStrokes, strokesToPng } from '../lib/signature-png';

export interface SignaturePadHandle {
  /** PNG recortado con fondo blanco, o null si no hay firma válida. */
  toPng: () => string | null;
  /** Copia de los trazos (para enviar la firma en un enlace). */
  strokes: () => Point[][];
  clear: () => void;
}

export function SignaturePad({ label, onChange, ref }: { label: string; onChange: (valid: boolean) => void; ref?: Ref<SignaturePadHandle> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const model = useRef(new SignatureModel());
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    drawStrokes(ctx, model.current.strokes);
  }, []);

  useEffect(() => {
    redraw();
    const c = canvasRef.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(c);
    return () => ro.disconnect();
  }, [redraw]);

  const report = () => {
    setHasInk(model.current.strokes.length > 0);
    onChange(model.current.isValid());
  };

  const pointFrom = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.round((e.clientX - r.left) * 10) / 10, y: Math.round((e.clientY - r.top) * 10) / 10 };
  };

  const clear = useCallback(() => {
    model.current.clear();
    redraw();
    setHasInk(false);
    onChange(false);
  }, [onChange, redraw]);

  useImperativeHandle(ref, () => ({
    clear,
    toPng: () => strokesToPng(model.current.strokes),
    strokes: () => model.current.strokes.map((st) => st.map((p) => ({ ...p }))),
  }), [clear]);

  return (
    <div className="field">
      <span className="label" id="sig-label">{label}</span>
      <div className="sig-wrap">
        <canvas
          ref={canvasRef}
          role="img"
          aria-labelledby="sig-label"
          data-testid="signature"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            model.current.begin(pointFrom(e));
            redraw();
            report();
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
            if (events.length > 1) {
              const r = e.currentTarget.getBoundingClientRect();
              for (const ce of events) model.current.extend({ x: ce.clientX - r.left, y: ce.clientY - r.top });
            } else {
              model.current.extend(pointFrom(e));
            }
            redraw();
          }}
          onPointerUp={() => {
            drawing.current = false;
            report();
          }}
          onPointerCancel={() => {
            drawing.current = false;
            report();
          }}
        />
        {!hasInk && <span className="hint">Firme aquí con el dedo</span>}
        {hasInk && <button type="button" className="clear" onClick={clear}>Borrar</button>}
      </div>
    </div>
  );
}
