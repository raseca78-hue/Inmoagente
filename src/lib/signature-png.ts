/** Dibujo de la firma en <canvas> (necesita navegador). */
import { SignatureModel, type Point } from './signature';

const LINE = 2.6;
const INK = '#0d1b26';

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Point[][], dx = 0, dy = 0) {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = LINE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length === 1) {
      ctx.beginPath();
      ctx.arc(s[0].x - dx, s[0].y - dy, LINE / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(s[0].x - dx, s[0].y - dy);
    for (let i = 1; i < s.length - 1; i++) {
      const mx = (s[i].x + s[i + 1].x) / 2;
      const my = (s[i].y + s[i + 1].y) / 2;
      ctx.quadraticCurveTo(s[i].x - dx, s[i].y - dy, mx - dx, my - dy);
    }
    const last = s[s.length - 1];
    ctx.lineTo(last.x - dx, last.y - dy);
    ctx.stroke();
  }
}

/** PNG recortado con fondo blanco a partir de los trazos, o null si no hay firma válida. */
export function strokesToPng(strokes: Point[][]): string | null {
  const m = new SignatureModel();
  m.strokes = strokes;
  const b = m.bounds();
  if (!b || !m.isValid()) return null;
  const pad = 12;
  const scale = 2;
  const w = Math.ceil(b.maxX - b.minX + pad * 2);
  const h = Math.ceil(b.maxY - b.minY + pad * 2);
  const out = document.createElement('canvas');
  out.width = w * scale;
  out.height = h * scale;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  drawStrokes(ctx, strokes, b.minX - pad, b.minY - pad);
  return out.toDataURL('image/png');
}

