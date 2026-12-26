import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Keeps only position, normal and one plain grey, to match the shapes baked from the Blender file. */
function grey(g: BufferGeometry, value: number): BufferGeometry {
  g.deleteAttribute('uv');
  g.setAttribute('color', new Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(value), 3));
  return g;
}

/** A rounded post, one metre in every direction. Stretched, it is a far-away limb or head, or part of a hat. */
export function roundedPost(): BufferGeometry {
  const g = grey(new SphereGeometry(0.5, 12, 5), 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r < 0.01) continue;
    const outer = Math.abs(y) > 0.3;
    const wide = (outer ? 0.4 : 0.5) / r;
    p.setXYZ(i, p.getX(i) * wide, Math.sign(y) * (outer ? 0.46 : 0.32), p.getZ(i) * wide);
  }
  return g;
}

/** An open umbrella. The origin is where it is held, and the top is 1.1 m above. */
export function umbrella(): BufferGeometry {
  const radius = 0.776;
  const dome = (r: number) => new SphereGeometry(r, 10, 3, 0, Math.PI * 2, 0, 0.734).translate(0, 1.1 - radius, 0);
  const outside = grey(dome(radius), 1);
  // Seen from below: the same cloth, facing the other way and a little darker.
  const inside = grey(dome(radius - 0.006), 0.6);
  const index = inside.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  const normal = inside.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  const shaft = grey(new CylinderGeometry(0.009, 0.009, 1.16, 5, 1, true).translate(0, 0.51, 0), 0.08);
  const all = [outside, inside, shaft];
  const merged = mergeGeometries(all);
  for (const g of all) g.dispose();
  return merged;
}

/** The same shape with far fewer triangles: all points inside one small cube of side `cell` become one point. */
export function simplify(from: BufferGeometry, cell: number): BufferGeometry {
  const position = from.getAttribute('position');
  const colour = from.getAttribute('color');
  const index = from.getIndex();
  const cells = new Map<string, number>();
  const sums: number[][] = [];
  const target: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const at = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = at.map((v) => Math.round(v / cell)).join();
    let n = cells.get(key);
    if (n === undefined) {
      n = sums.length;
      cells.set(key, n);
      sums.push([0, 0, 0, 0, 0, 0, 0]);
    }
    target.push(n);
    [...at, colour.getX(i), colour.getY(i), colour.getZ(i), 1].forEach((v, k) => { sums[n]![k]! += v; });
  }
  const triangles: number[] = [];
  const seen = new Set<string>();
  const count = index ? index.count : position.count;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => target[index ? index.getX(i + k) : i + k]!) as [number, number, number];
    if (a === b || b === c || a === c) continue;
    const key = (a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b]).join();
    if (seen.has(key)) continue;
    seen.add(key);
    triangles.push(a, b, c);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(sums.flatMap((s) => [s[0]! / s[6]!, s[1]! / s[6]!, s[2]! / s[6]!]), 3));
  g.setAttribute('color', new Float32BufferAttribute(sums.flatMap((s) => [s[3]! / s[6]!, s[4]! / s[6]!, s[5]! / s[6]!]), 3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}
