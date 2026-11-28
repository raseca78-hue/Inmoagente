/** Modelo puro del trazo de firma (sin DOM), para poder probarlo. */
export interface Point {
  x: number;
  y: number;
}

export class SignatureModel {
  strokes: Point[][] = [];

  begin(p: Point) {
    this.strokes.push([p]);
  }

  extend(p: Point) {
    const s = this.strokes[this.strokes.length - 1];
    if (!s) return;
    const last = s[s.length - 1];
    if (last && last.x === p.x && last.y === p.y) return;
    s.push(p);
  }

  clear() {
    this.strokes = [];
  }

  /** Longitud total de tinta en px. */
  inkLength(): number {
    let total = 0;
    for (const s of this.strokes) {
      for (let i = 1; i < s.length; i++) total += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
    }
    return total;
  }

  /** Una firma válida necesita algo de trazo, no un toque accidental. */
  isValid(minLength = 60): boolean {
    return this.inkLength() >= minLength;
  }

  bounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const pts = this.strokes.flat();
    if (pts.length === 0) return null;
    return {
      minX: Math.min(...pts.map((p) => p.x)),
      minY: Math.min(...pts.map((p) => p.y)),
      maxX: Math.max(...pts.map((p) => p.x)),
      maxY: Math.max(...pts.map((p) => p.y)),
    };
  }
}
