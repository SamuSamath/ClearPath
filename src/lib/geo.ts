export type LatLng = [number, number];

const R = 6371000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(toRad(b[1] - a[1])) * Math.cos(toRad(b[0]));
  const x =
    Math.cos(toRad(a[0])) * Math.sin(toRad(b[0])) -
    Math.sin(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.cos(toRad(b[1] - a[1]));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Local east/north offset in metres of b relative to a (equirectangular, fine at corridor scale). */
export function enuOffset(a: LatLng, b: LatLng): [number, number] {
  const east = toRad(b[1] - a[1]) * R * Math.cos(toRad((a[0] + b[0]) / 2));
  const north = toRad(b[0] - a[0]) * R;
  return [east, north];
}

/** Dot product of the heading unit vector with the vector from origin to target. Negative => target is behind. */
export function headingDot(origin: LatLng, headingDeg: number, target: LatLng): number {
  const [e, n] = enuOffset(origin, target);
  const h = toRad(headingDeg);
  return e * Math.sin(h) + n * Math.cos(h);
}

/** Point `m` metres from `p` along compass bearing `deg`. */
export function offsetPoint(p: LatLng, deg: number, m: number): LatLng {
  const h = toRad(deg);
  const dn = m * Math.cos(h);
  const de = m * Math.sin(h);
  return [p[0] + toDeg(dn / R), p[1] + toDeg(de / (R * Math.cos(toRad(p[0]))))];
}

export class Polyline {
  readonly pts: LatLng[];
  readonly cum: number[];
  readonly length: number;

  constructor(pts: LatLng[]) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + haversine(pts[i - 1], pts[i]));
    this.length = this.cum[this.cum.length - 1];
  }

  private legAt(s: number): number {
    const c = Math.max(0, Math.min(this.length, s));
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < c) i++;
    return i;
  }

  pointAt(s: number): LatLng {
    const c = Math.max(0, Math.min(this.length, s));
    const i = this.legAt(c);
    const a = this.pts[i - 1];
    const b = this.pts[i];
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const t = (c - this.cum[i - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  headingAt(s: number): number {
    const i = this.legAt(s);
    return bearing(this.pts[i - 1], this.pts[i]);
  }

  slice(from: number, to: number): LatLng[] {
    const a = Math.max(0, Math.min(this.length, from));
    const b = Math.max(0, Math.min(this.length, to));
    if (b <= a) return [];
    const out: LatLng[] = [this.pointAt(a)];
    for (let i = 0; i < this.pts.length; i++) if (this.cum[i] > a && this.cum[i] < b) out.push(this.pts[i]);
    out.push(this.pointAt(b));
    return out;
  }

  /** Distance along the line of the closest projection of p. */
  project(p: LatLng): number {
    return this.locate(p).s;
  }

  /**
   * Closest projection of p: along-line distance `s` and signed `offset` in metres
   * (positive = left of the direction of travel, negative = right).
   */
  locate(p: LatLng): { s: number; offset: number } {
    let best = 0;
    let bestOff = 0;
    let bestD = Infinity;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1];
      const b = this.pts[i];
      const [bx, by] = enuOffset(a, b);
      const [px, py] = enuOffset(a, p);
      const len2 = bx * bx + by * by || 1;
      const t = Math.max(0, Math.min(1, (px * bx + py * by) / len2));
      const dx = px - bx * t;
      const dy = py - by * t;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = this.cum[i - 1] + (this.cum[i] - this.cum[i - 1]) * t;
        const cross = bx * py - by * px; // z of (b x p): > 0 when p is left of a->b
        bestOff = Math.sign(cross) * Math.sqrt(d);
      }
    }
    return { s: best, offset: bestOff };
  }
}

export function fmtMeters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)}m`;
}
