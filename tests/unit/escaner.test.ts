import { describe, expect, it } from 'vitest';
import { detectarHoja, enderezar, esquinasValidas, fotoEntera, girar, limpiar, ordenar, proyeccion, tamanoRecto, type Esquinas, type Imagen, type Punto } from '../../src/lib/escaner';

const W = 600;
const H = 800;

/** Foto simulada: un cuadrilátero de papel con renglones sobre una mesa con ruido. */
function foto(q: Esquinas | null, { papel = 245, mesa = 90, ruido = 6, sombra = false } = {}): Imagen {
  let semilla = 42;
  const azar = () => {
    semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
    return semilla / 0x7fffffff - 0.5;
  };
  const dentro = (x: number, y: number) => !!q && q.every((a, i) => {
    const b = q[(i + 1) % 4];
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
  });
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = dentro(x, y) ? (y % 22 < 4 && dentro(x - 45, y) && dentro(x + 45, y) && x % 9 < 6 ? 60 : papel) : mesa;
      if (sombra && x + y > 800) v *= 0.6;
      v += azar() * ruido * 2;
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width: W, height: H };
}
const error = (a: readonly Punto[], b: readonly Punto[]) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
const Q: Esquinas = [{ x: 110, y: 120 }, { x: 480, y: 90 }, { x: 530, y: 690 }, { x: 70, y: 660 }];

describe('encontrar la hoja', () => {
  it('papel claro sobre mesa oscura, con sombra y sobre mesa casi blanca', () => {
    expect(error(detectarHoja(foto(Q))!, Q)).toBeLessThan(10);
    expect(error(detectarHoja(foto(Q, { sombra: true }))!, Q)).toBeLessThan(10);
    expect(error(detectarHoja(foto(Q, { mesa: 222, ruido: 3 }))!, Q)).toBeLessThan(10);
  });
  it('no se inventa una hoja donde no la hay', () => {
    expect(detectarHoja(foto(null))).toBeNull();
    expect(detectarHoja(foto(null, { ruido: 60 }))).toBeNull();
    expect(detectarHoja({ data: new Uint8ClampedArray(4), width: 1, height: 1 })).toBeNull();
  });
});

describe('esquinas', () => {
  it('las ordena y rechaza las cruzadas', () => {
    expect(ordenar([Q[2], Q[0], Q[3], Q[1]])).toEqual(Q);
    expect(esquinasValidas(Q, W, H)).toBe(true);
    expect(esquinasValidas([Q[0], Q[2], Q[1], Q[3]], W, H)).toBe(false);
    expect(esquinasValidas([Q[0], Q[0], Q[2], Q[3]], W, H)).toBe(false);
  });
  it('la proyección lleva el rectángulo a las cuatro esquinas', () => {
    const m = proyeccion(Q, 210, 297);
    const ap = (x: number, y: number) => {
      const z = m[6] * x + m[7] * y + 1;
      return { x: (m[0] * x + m[1] * y + m[2]) / z, y: (m[3] * x + m[4] * y + m[5]) / z };
    };
    expect(error([ap(0, 0), ap(210, 0), ap(210, 297), ap(0, 297)], Q)).toBeLessThan(1e-6);
  });
  it('casi A4 → A4 exacto; un carné conserva sus proporciones; respeta el tamaño máximo', () => {
    expect(tamanoRecto(fotoEntera(1000, 1380), 5000)).toEqual({ w: 976, h: 1380 });
    expect(tamanoRecto(fotoEntera(856, 540), 5000)).toEqual({ w: 856, h: 540 });
    expect(tamanoRecto(fotoEntera(3000, 4243), 2000)).toEqual({ w: 1414, h: 2000 });
  });
});

describe('preparar la hoja', () => {
  it('recta y limpia: el papel queda blanco también en la sombra, y la tinta oscura', () => {
    const r = limpiar(enderezar(foto(Q, { sombra: true }), Q, 1000));
    const claros = (x0: number, y0: number) => {
      let n = 0;
      for (let y = y0; y < y0 + 10; y++) for (let x = x0; x < x0 + 10; x++) if (r.data[(y * r.width + x) * 4] > 240) n++;
      return n;
    };
    expect(claros(12, 12)).toBeGreaterThan(95); // margen a la luz
    expect(claros(r.width - 25, r.height - 25)).toBeGreaterThan(95); // margen en la sombra
    let tinta = 0;
    for (let i = 0; i < r.data.length; i += 4) if (r.data[i] < 110) tinta++;
    expect(tinta / (r.width * r.height)).toBeGreaterThan(0.05);
  });
  it('girar cuatro veces la deja igual', () => {
    const f = foto(Q);
    const g = girar(f);
    expect([g.width, g.height]).toEqual([H, W]);
    expect(g.data[(0 * H + (H - 1)) * 4]).toBe(f.data[0]);
    expect(girar(girar(girar(g))).data).toEqual(f.data);
  });
});
