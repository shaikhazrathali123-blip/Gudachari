import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Vector2, Vector3 } from 'three';
import { SKIN, type Skin } from './dockSurfaces';
import { Parts } from './parts';

export type P = readonly [number, number, number];

export interface Hole {
  left: number;
  right: number;
  low: number;
  top: number;
}

export interface Wall extends Hole {
  z: number;
  colour: string;
  holes?: readonly Hole[];
  /** How far the wall goes back at the edges of its holes. */
  deep?: number;
  /** Real folds in the sheet. */
  folds?: { pitch: number; deep: number };
}

/** The place on each face in metres, so patterns follow the shape and not the world. */
export function places(g: BufferGeometry): Float32BufferAttribute {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const out = new Float32Array(p.count * 2);
  const flat = g.type === 'BoxGeometry' || g.userData.flat === true;
  if (!flat) g.computeBoundingSphere();
  const size = flat ? 1 : g.boundingSphere!.radius * 2;
  const [mx, my, mz] = flat ? [0, 0, 0] : g.boundingSphere!.center.toArray();
  for (let i = 0; i < p.count; i++) {
    if (!flat) {
      // Round things: along them and around them.
      out[i * 2] = uv.getX(i) * size * 0.35 + mx + mz;
      out[i * 2 + 1] = uv.getY(i) * size + my;
      continue;
    }
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = y > Math.max(x, z) ? [p.getX(i), p.getZ(i)] : x > z ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    out[i * 2] = u;
    out[i * 2 + 1] = v;
  }
  return new Float32BufferAttribute(out, 2);
}

/** Parts that also know what they are made of, and that can be put anywhere with `frame`. */
export class Kit extends Parts {
  skin: Skin = 'metal';
  frame: Matrix4 | null = null;

  override add(shape: BufferGeometry, colour: string): BufferGeometry {
    const n = shape.getAttribute('position').count;
    if (!shape.hasAttribute('place')) shape.setAttribute('place', places(shape));
    shape.setAttribute('skin', new Float32BufferAttribute(new Float32Array(n).fill(SKIN[this.skin]), 1));
    if (this.frame) shape.applyMatrix4(this.frame);
    return super.add(shape, colour);
  }

  /** Does something with one skin, then goes back to the old one. */
  with(skin: Skin, work: () => void) {
    const before = this.skin;
    this.skin = skin;
    work();
    this.skin = before;
  }

  /** Flat faces with four corners each. All are turned to face `out`. */
  faces(list: readonly (readonly [P, P, P, P])[], out: P, colour: string) {
    const position: number[] = [];
    const normal: number[] = [];
    const index: number[] = [];
    const [a, b, n, o] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(...out)];
    list.forEach((q, i) => {
      a.set(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]);
      b.set(q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]);
      n.crossVectors(a, b).normalize();
      const turn = n.dot(o) < 0;
      if (turn) n.negate();
      for (const c of q) {
        position.push(...c);
        normal.push(n.x, n.y, n.z);
      }
      const s = i * 4;
      index.push(...(turn ? [s, s + 2, s + 1, s, s + 3, s + 2] : [s, s + 1, s + 2, s, s + 2, s + 3]));
    });
    const g = new BufferGeometry();
    g.userData.flat = true;
    g.setAttribute('position', new Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    g.setIndex(index);
    this.add(g, colour);
  }

  /** A wall that faces north (-Z), with holes for doors and windows. */
  wall({ left, right, low, top, z, colour, holes = [], deep = 0.2, folds }: Wall) {
    const cuts = new Set([left, right]);
    for (const h of holes) cuts.add(h.left).add(h.right);
    const depth = new Map<number, number>();
    if (folds) {
      const count = Math.round((right - left) / folds.pitch);
      for (let i = 0; i < count; i++) {
        const x = left + (i * (right - left)) / count;
        for (const [part, back] of [[0, 0], [0.32, 0], [0.5, 1], [0.82, 1]] as const) {
          const at = x + part * folds.pitch;
          if (holes.some((h) => at > h.left && at < h.right)) continue;
          cuts.add(at);
          depth.set(at, back * folds.deep);
        }
      }
    }
    const xs = [...cuts].filter((x) => x >= left && x <= right).sort((a, b) => a - b);
    const faces: [P, P, P, P][] = [];
    for (let i = 1; i < xs.length; i++) {
      const [x1, x2] = [xs[i - 1]!, xs[i]!];
      if (x2 - x1 < 1e-4) continue;
      const mid = (x1 + x2) / 2;
      const [z1, z2] = [z + (depth.get(x1) ?? 0), z + (depth.get(x2) ?? 0)];
      let from = low;
      for (const h of holes.filter((o) => mid > o.left && mid < o.right).sort((a, b) => a.low - b.low)) {
        if (h.low > from) faces.push([[x1, from, z1], [x2, from, z2], [x2, h.low, z2], [x1, h.low, z1]]);
        from = h.top;
      }
      if (top > from) faces.push([[x1, from, z1], [x2, from, z2], [x2, top, z2], [x1, top, z1]]);
    }
    this.faces(faces, [0, 0, -1], colour);
    for (const h of holes) {
      const back = z + deep;
      this.faces([[[h.left, h.low, z], [h.left, h.low, back], [h.left, h.top, back], [h.left, h.top, z]]], [1, 0, 0], colour);
      this.faces([[[h.right, h.low, z], [h.right, h.low, back], [h.right, h.top, back], [h.right, h.top, z]]], [-1, 0, 0], colour);
      this.faces([[[h.left, h.top, z], [h.right, h.top, z], [h.right, h.top, back], [h.left, h.top, back]]], [0, -1, 0], colour);
      this.faces([[[h.left, h.low, z], [h.right, h.low, z], [h.right, h.low, back], [h.left, h.low, back]]], [0, 1, 0], colour);
    }
  }

  /** A square bar without ends: the cheapest strut. */
  beam(from: P, to: P, wide: number, colour: string, high = wide) {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const m = new Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > 0.95 * a.distanceTo(b) ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0));
    const [x, y] = [new Vector3().setFromMatrixColumn(m, 0), new Vector3().setFromMatrixColumn(m, 1)];
    const corner = (end: Vector3, sx: number, sy: number): P => end.clone().addScaledVector(x, (sx * wide) / 2).addScaledVector(y, (sy * high) / 2).toArray();
    for (const [s, out] of [[1, x], [-1, x], [1, y], [-1, y]] as const) {
      const [c, d] = out === x ? [[s, -1], [s, 1]] : [[-1, s], [1, s]];
      this.faces([[corner(a, c![0]!, c![1]!), corner(b, c![0]!, c![1]!), corner(b, d![0]!, d![1]!), corner(a, d![0]!, d![1]!)]], out.clone().multiplyScalar(s).toArray(), colour);
    }
  }

  /** A round body from pairs of [radius, height]. */
  turned(profile: readonly (readonly [number, number])[], at: P, colour: string, sides = 12) {
    // Lathes need their points from low to high, or they come out inside out.
    const up = profile[0]![1] > profile.at(-1)![1] ? [...profile].reverse() : profile;
    this.add(new LatheGeometry(up.map(([r, y]) => new Vector2(r, y)), sides).translate(...at), colour);
  }

  /** Two rails with rungs between them. `across` is the direction of the rungs. */
  ladder(from: P, to: P, across: P, wide: number, colour: string, step = 0.3) {
    const side = (p: P, s: number): P => [p[0] + (across[0] * wide * s) / 2, p[1] + (across[1] * wide * s) / 2, p[2] + (across[2] * wide * s) / 2];
    for (const s of [-1, 1]) this.beam(side(from, s), side(to, s), 0.05, colour);
    const n = Math.floor(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / step);
    for (let i = 1; i < n; i++) {
      const at = (k: 0 | 1 | 2) => from[k] + ((to[k] - from[k]) * i) / n;
      const mid: P = [at(0), at(1), at(2)];
      this.beam(side(mid, -1), side(mid, 1), 0.028, colour);
    }
  }

  /** Posts with two rails along a line of points. */
  railing(points: readonly P[], high: number, thick: number, colour: string, gap = 1.6) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const up = (p: P, y: number): P => [p[0], p[1] + y, p[2]];
      for (const y of [high * 0.52, high]) this.beam(up(a, y), up(b, y), thick, colour);
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / gap));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const p: P = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n];
        this.beam(p, up(p, high), thick, colour);
      }
    }
  }
}
