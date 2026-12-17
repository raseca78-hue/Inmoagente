/**
 * Escáner de documentos: encuentra la hoja en una foto, la pone recta y deja el papel blanco.
 * Todo se hace en el móvil y sin bibliotecas (la idea es de jscanify, que necesita los más de 10 MB de OpenCV).
 * En el iPhone se usa el escáner de Apple (lib/nativo.ts).
 */

export interface Punto {
  x: number;
  y: number;
}
/** Esquinas en orden: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda. */
export type Esquinas = [Punto, Punto, Punto, Punto];

export interface Imagen {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

/** Lado mayor de la miniatura en la que se busca la hoja. */
const LADO_BUSQUEDA = 360;
/** La hoja tiene que ocupar al menos esta parte de la foto. */
const AREA_MIN = 0.15;

export const fotoEntera = (w: number, h: number): Esquinas => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

const area = (p: readonly Punto[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return Math.abs(a) / 2;
};
const dist = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

/** Las esquinas forman un cuadrilátero de verdad (sin cruces ni ángulos hacia dentro) y no es diminuto. */
export function esquinasValidas(q: Esquinas, w: number, h: number): boolean {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const z = Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
    if (z === 0 || (signo && z !== signo)) return false;
    signo = z;
  }
  return area(q) >= w * h * 0.01;
}

/** Ordena cuatro esquinas cualesquiera: empieza por la de arriba a la izquierda y sigue como las agujas del reloj. */
export function ordenar(p: readonly Punto[]): Esquinas {
  const cx = p.reduce((s, q) => s + q.x, 0) / 4;
  const cy = p.reduce((s, q) => s + q.y, 0) / 4;
  const r = [...p].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let i0 = 0;
  for (let i = 1; i < 4; i++) if (r[i].x + r[i].y < r[i0].x + r[i0].y) i0 = i;
  return [r[i0], r[(i0 + 1) % 4], r[(i0 + 2) % 4], r[(i0 + 3) % 4]];
}

// ---------- buscar la hoja ----------

/** Reduce a grises promediando cada bloque (así el texto y el ruido se suavizan). */
function miniatura(img: Imagen): { g: Uint8Array; w: number; h: number; k: number } {
  const k = Math.max(1, Math.max(img.width, img.height) / LADO_BUSQUEDA);
  const w = Math.max(1, Math.floor(img.width / k));
  const h = Math.max(1, Math.floor(img.height / k));
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * k));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * k));
      let s = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let i = (yy * img.width + x0) * 4, e = (yy * img.width + x1) * 4; i < e; i += 4) s += img.data[i] * 3 + img.data[i + 1] * 6 + img.data[i + 2];
      }
      g[y * w + x] = s / (10 * (y1 - y0) * (x1 - x0));
    }
  }
  return { g, w, h, k };
}

/** Media de una ventana cuadrada de radio `r`, en tiempo constante por punto. */
function desenfocar(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const paso = (s: Uint8Array, n: number, m: number, dn: number, dm: number) => {
    const out = new Uint8Array(s.length);
    for (let j = 0; j < m; j++) {
      let suma = 0;
      let cuenta = 0;
      for (let i = 0; i < Math.min(r, n); i++) {
        suma += s[j * dm + i * dn];
        cuenta++;
      }
      for (let i = 0; i < n; i++) {
        if (i + r < n) {
          suma += s[j * dm + (i + r) * dn];
          cuenta++;
        }
        if (i - r - 1 >= 0) {
          suma -= s[j * dm + (i - r - 1) * dn];
          cuenta--;
        }
        out[j * dm + i * dn] = suma / cuenta;
      }
    }
    return out;
  };
  return paso(paso(src, w, h, 1, w), h, w, w, 1);
}

function bordes(g: Uint8Array, w: number, h: number): Uint8Array {
  const e = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
      const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
      e[i] = Math.min(255, (Math.abs(gx) + Math.abs(gy)) / 4);
    }
  }
  return e;
}

/** Manchas de una máscara (unidas por los lados) con al menos `min` puntos. */
function manchas(mask: Uint8Array, w: number, h: number, min: number): Int32Array[] {
  const visto = new Uint8Array(mask.length);
  const pila = new Int32Array(mask.length);
  const out: Int32Array[] = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || visto[s]) continue;
    let n = 0;
    let fin = 0;
    pila[fin++] = s;
    visto[s] = 1;
    while (n < fin) {
      const i = pila[n++];
      const x = i % w;
      if (x > 0 && mask[i - 1] && !visto[i - 1]) { visto[i - 1] = 1; pila[fin++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !visto[i + 1]) { visto[i + 1] = 1; pila[fin++] = i + 1; }
      if (i >= w && mask[i - w] && !visto[i - w]) { visto[i - w] = 1; pila[fin++] = i - w; }
      if (i < w * (h - 1) && mask[i + w] && !visto[i + w]) { visto[i + w] = 1; pila[fin++] = i + w; }
    }
    if (fin >= min) out.push(pila.slice(0, fin));
  }
  return out;
}

/** Contorno convexo de una mancha (solo hacen falta los extremos de cada fila). */
function envolvente(mancha: Int32Array, w: number, h: number): Punto[] {
  const izq = new Int32Array(h).fill(w);
  const der = new Int32Array(h).fill(-1);
  for (const i of mancha) {
    const y = (i / w) | 0;
    const x = i % w;
    if (x < izq[y]) izq[y] = x;
    if (x > der[y]) der[y] = x;
  }
  const pts: Punto[] = [];
  for (let y = 0; y < h; y++) {
    if (der[y] < 0) continue;
    pts.push({ x: izq[y], y }, { x: izq[y], y: y + 1 }, { x: der[y] + 1, y }, { x: der[y] + 1, y: y + 1 });
  }
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const medio = (ps: Punto[]) => {
    const r: Punto[] = [];
    for (const p of ps) {
      while (r.length > 1) {
        const a = r[r.length - 2];
        const b = r[r.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        r.pop();
      }
      r.push(p);
    }
    r.pop();
    return r;
  };
  return [...medio(pts), ...medio(pts.reverse())];
}

/**
 * Cuadrilátero que rodea el contorno: se van quitando los lados más cortos alargando sus vecinos,
 * así una esquina redondeada, doblada o tapada por un dedo sale en su sitio.
 */
function aCuatro(hull: Punto[]): Punto[] | null {
  const p = [...hull];
  while (p.length > 4) {
    let mejor = -1;
    let coste = Infinity;
    let punto: Punto | null = null;
    for (let i = 0; i < p.length; i++) {
      // Quita el lado b–c alargando a–b y d–c hasta que se corten.
      const a = p[(i + p.length - 1) % p.length];
      const b = p[i];
      const c = p[(i + 1) % p.length];
      const d = p[(i + 2) % p.length];
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const vx = c.x - d.x;
      const vy = c.y - d.y;
      const den = ux * vy - uy * vx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c.x - b.x) * vy - (c.y - b.y) * vx) / den;
      const s = ((c.x - b.x) * uy - (c.y - b.y) * ux) / den;
      if (t < 0 || s < 0) continue;
      const q = { x: b.x + ux * t, y: b.y + uy * t };
      const extra = area([b, q, c]);
      if (extra < coste) {
        coste = extra;
        mejor = i;
        punto = q;
      }
    }
    if (mejor < 0 || !punto) return null;
    const sig = (mejor + 1) % p.length;
    p[mejor] = punto;
    p.splice(sig, 1);
  }
  return p.length === 4 ? p : null;
}

/**
 * Cuánto se parecen los lados al canto de una hoja (0–1): a lo largo de cada uno, la parte de dentro es más clara
 * (o más oscura) que la de fuera, siempre igual. Las vetas de una mesa cambian de signo y no pasan.
 */
function apoyo(q: Esquinas, g: Uint8Array, w: number, h: number): number {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  const claros: number[] = [];
  const oscuros: number[] = [];
  const en = (x: number, y: number) => {
    const xx = Math.floor(x);
    const yy = Math.floor(y);
    return xx < 0 || yy < 0 || xx >= w || yy >= h ? -1 : g[yy * w + xx];
  };
  for (let l = 0; l < 4; l++) {
    const a = q[l];
    const b = q[(l + 1) % 4];
    const largo = dist(a, b);
    const n = Math.max(8, Math.round(largo));
    // Perpendicular al lado, hacia dentro.
    let nx = -(b.y - a.y) / largo;
    let ny = (b.x - a.x) / largo;
    if (nx * (cx - a.x) + ny * (cy - a.y) < 0) {
      nx = -nx;
      ny = -ny;
    }
    let claro = 0;
    let oscuro = 0;
    let fuera = 0;
    for (let i = 0; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n;
      const y = a.y + ((b.y - a.y) * i) / n;
      const dentro = en(x + nx * 3, y + ny * 3);
      const ext = en(x - nx * 3, y - ny * 3);
      if (dentro < 0 || ext < 0) fuera++;
      else if (dentro - ext >= 4) claro++;
      else if (ext - dentro >= 4) oscuro++;
    }
    // La hoja puede salirse un poco de la foto: ahí no se sabe.
    claros.push((claro - oscuro + fuera * 0.3) / (n + 1));
    oscuros.push((oscuro - claro + fuera * 0.3) / (n + 1));
  }
  const nota = (f: number[]) => Math.max(0, (f[0] + f[1] + f[2] + f[3]) / 4) * (0.4 + 0.6 * Math.max(0, Math.min(...f)));
  return Math.max(nota(claros), nota(oscuros) * 0.8);
}

/** Busca la hoja. Devuelve sus esquinas en píxeles de la foto, o null si no la ve clara. */
export function detectarHoja(img: Imagen): Esquinas | null {
  const { g: crudo, w, h, k } = miniatura(img);
  if (w < 20 || h < 20) return null;
  const g = desenfocar(crudo, w, h, 1);
  const e = bordes(g, w, h);
  const total = w * h;
  const candidatas: Uint8Array[] = [];
  // Hoja clara sobre fondo más oscuro (y al revés), con varios cortes de brillo.
  const hist = new Uint32Array(256);
  for (const v of g) hist[v]++;
  const cortes = new Set<number>([otsu(hist, total)]);
  for (let pct = 15; pct <= 85; pct += 10) {
    let acc = 0;
    let v = 0;
    while (v < 255 && acc + hist[v] < (total * pct) / 100) acc += hist[v++];
    cortes.add(v);
  }
  for (const c of cortes) candidatas.push(g.map((v) => (v > c ? 1 : 0)));
  // Zonas encerradas entre bordes: hoja blanca sobre mesa blanca.
  for (const c of [2, 3, 4, 6, 10, 16, 28]) candidatas.push(e.map((v) => (v < c ? 1 : 0)));

  let mejor: Esquinas | null = null;
  let nota = 0;
  for (const m of candidatas) {
    for (const mancha of manchas(m, w, h, total * AREA_MIN * 0.7)) {
      const hull = envolvente(mancha, w, h);
      if (hull.length < 4) continue;
      const aHull = area(hull);
      if (aHull < total * AREA_MIN) continue;
      const cuatro = aCuatro(hull);
      if (!cuatro) continue;
      const aQ = area(cuatro);
      // Toda la foto no es una hoja encontrada.
      if (aQ > total * 1.15 || aHull > total * 0.97) continue;
      const forma = aHull / aQ;
      const lleno = mancha.length / aHull;
      if (forma < 0.9 || lleno < 0.55) continue;
      const q = ordenar(cuatro);
      if (!esquinasValidas(q, w, h) || !angulosDeHoja(q)) continue;
      const n = forma * forma * (0.7 + 0.3 * lleno) * apoyo(q, g, w, h) * (0.8 + 0.2 * Math.sqrt(Math.min(1, aQ / total)));
      if (n > nota) {
        nota = n;
        mejor = q;
      }
    }
  }
  if (!mejor || nota < 0.35) return null;
  return mejor.map((p) => ({ x: Math.min(img.width, Math.max(0, p.x * k)), y: Math.min(img.height, Math.max(0, p.y * k)) })) as Esquinas;
}

/** Una hoja fotografiada tiene ángulos entre 50° y 130°. */
function angulosDeHoja(q: Esquinas): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4];
    const b = q[i];
    const c = q[(i + 1) % 4];
    const cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / (dist(a, b) * dist(c, b));
    if (Math.abs(cos) > 0.643) return false;
  }
  return true;
}

function otsu(hist: Uint32Array, total: number): number {
  let suma = 0;
  for (let i = 0; i < 256; i++) suma += i * hist[i];
  let sB = 0;
  let wB = 0;
  let mejor = 0;
  let corte = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sB += i * hist[i];
    const d = sB / wB - (suma - sB) / wF;
    const v = wB * wF * d * d;
    if (v > mejor) {
      mejor = v;
      corte = i;
    }
  }
  return corte;
}

// ---------- enderezar ----------

const A4 = Math.SQRT2;

/** Tamaño de la hoja ya recta. Si sus proporciones se parecen a las de un A4, se usa el A4 exacto. */
export function tamanoRecto(q: Esquinas, ladoMax: number): { w: number; h: number } {
  const ancho = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const alto = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  const vertical = alto >= ancho;
  const largo = Math.max(ancho, alto, 1);
  const corto = Math.max(Math.min(ancho, alto), 1);
  const razon = Math.abs(largo / corto / A4 - 1) < 0.1 ? A4 : largo / corto;
  const L = Math.round(Math.min(ladoMax, Math.max(dist(q[0], q[1]), dist(q[3], q[2]), dist(q[0], q[3]), dist(q[1], q[2]), 1)));
  const C = Math.max(1, Math.round(L / razon));
  return vertical ? { w: C, h: L } : { w: L, h: C };
}

/** Transformación que lleva el rectángulo w×h a las cuatro esquinas (8 coeficientes). */
export function proyeccion(q: Esquinas, w: number, h: number): number[] {
  const [a, b, c, d] = q;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  const dx1 = b.x - c.x;
  const dy1 = b.y - c.y;
  const dx2 = d.x - c.x;
  const dy2 = d.y - c.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const i = (dx1 * sy - sx * dy1) / den;
  return [(b.x - a.x + g * b.x) / w, (d.x - a.x + i * d.x) / h, a.x, (b.y - a.y + g * b.y) / w, (d.y - a.y + i * d.y) / h, a.y, g / w, i / h];
}

/** Recorta la hoja y la pone recta, como si se hubiera fotografiado justo desde arriba. */
export function enderezar(img: Imagen, q: Esquinas, ladoMax: number): Imagen {
  const { w, h } = tamanoRecto(q, ladoMax);
  const m = proyeccion(q, w, h);
  const out = new Uint8ClampedArray(w * h * 4);
  const s = img.data;
  const W = img.width;
  const maxX = img.width - 1;
  const maxY = img.height - 1;
  let o = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      const u = x + 0.5;
      const v = y + 0.5;
      const z = m[6] * u + m[7] * v + 1;
      const fx = Math.min(maxX, Math.max(0, (m[0] * u + m[1] * v + m[2]) / z - 0.5));
      const fy = Math.min(maxY, Math.max(0, (m[3] * u + m[4] * v + m[5]) / z - 0.5));
      const x0 = fx | 0;
      const y0 = fy | 0;
      const tx = fx - x0;
      const ty = fy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i10 = x0 < maxX ? i00 + 4 : i00;
      const i01 = y0 < maxY ? i00 + W * 4 : i00;
      const i11 = i01 + (i10 - i00);
      const p00 = (1 - tx) * (1 - ty);
      const p10 = tx * (1 - ty);
      const p01 = (1 - tx) * ty;
      const p11 = tx * ty;
      out[o] = s[i00] * p00 + s[i10] * p10 + s[i01] * p01 + s[i11] * p11;
      out[o + 1] = s[i00 + 1] * p00 + s[i10 + 1] * p10 + s[i01 + 1] * p01 + s[i11 + 1] * p11;
      out[o + 2] = s[i00 + 2] * p00 + s[i10 + 2] * p10 + s[i01 + 2] * p01 + s[i11 + 2] * p11;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

// ---------- limpiar ----------

/**
 * Quita sombras y deja el papel blanco, sin perder el color de sellos y firmas: calcula cómo es el papel en cada zona
 * (lo más claro de su alrededor) y divide la imagen entre él.
 */
export function limpiar(img: Imagen): Imagen {
  const { width: w, height: h, data: s } = img;
  const B = Math.max(8, Math.round(Math.max(w, h) / 64));
  const bw = Math.ceil(w / B);
  const bh = Math.ceil(h / B);
  const papel: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    let f: Float32Array = new Float32Array(bw * bh);
    const hist = new Uint32Array(256);
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        hist.fill(0);
        let n = 0;
        for (let y = by * B; y < Math.min(h, (by + 1) * B); y += 2) {
          for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x += 2) {
            hist[s[(y * w + x) * 4 + c]]++;
            n++;
          }
        }
        // Percentil 85: el papel, aunque haya bastante texto, sin hacer caso de un brillo suelto.
        let v = 255;
        for (let acc = 0; v > 0 && acc + hist[v] < n * 0.15; v--) acc += hist[v];
        f[by * bw + bx] = v;
      }
    }
    // Tapa los bloques llenos de tinta con el papel de alrededor, y suaviza.
    f = vecinos(f, bw, bh, 2, true);
    f = vecinos(f, bw, bh, 2, false);
    papel.push(f);
  }
  const out = new Uint8ClampedArray(s.length);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / B - 0.5));
    const y0 = fy | 0;
    const y1 = Math.min(bh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / B - 0.5));
      const x0 = fx | 0;
      const x1 = Math.min(bw - 1, x0 + 1);
      const tx = fx - x0;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const f = papel[c];
        const p = (f[y0 * bw + x0] * (1 - tx) + f[y0 * bw + x1] * tx) * (1 - ty) + (f[y1 * bw + x0] * (1 - tx) + f[y1 * bw + x1] * tx) * ty;
        // Por debajo de 40 no es papel en sombra: es una zona negra, y aclararla solo daría ruido.
        const v = s[i + c] / Math.max(40, p);
        // Un poco más de contraste: casi blanco → blanco; la tinta, más oscura.
        out[i + c] = ((v - 0.12) / 0.8) * 255;
      }
      out[i + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

function vecinos(f: Float32Array, w: number, h: number, r: number, maximo: boolean): Float32Array {
  const out = new Float32Array(f.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let a = 0;
      let n = 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) {
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) {
          const v = f[yy * w + xx];
          a = maximo ? Math.max(a, v) : a + v;
          n++;
        }
      }
      out[y * w + x] = maximo ? a : a / n;
    }
  }
  return out;
}

/** Gira un cuarto de vuelta a la derecha. */
export function girar(img: Imagen): Imagen {
  const { width: w, height: h } = img;
  const src = new Uint32Array(img.data.buffer, img.data.byteOffset, w * h);
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = src[y * w + x];
  return { data: new Uint8ClampedArray(out.buffer), width: h, height: w };
}
