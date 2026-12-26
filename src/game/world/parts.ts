import { BoxGeometry, type BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type P = readonly [number, number, number];

/** Collects simple shapes, each with its own colour, and joins them into one shape: one draw call. */
export class Parts {
  private readonly list: BufferGeometry[] = [];

  add(shape: BufferGeometry, colour: string): BufferGeometry {
    const c = new Color(colour);
    const n = shape.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
    shape.setAttribute('color', new Float32BufferAttribute(colours, 3));
    shape.deleteAttribute('uv');
    this.list.push(shape);
    return shape;
  }

  box(size: P, at: P, colour: string, turn: P = [0, 0, 0]) {
    this.add(new BoxGeometry(...size).rotateX(turn[0]).rotateZ(turn[2]).rotateY(turn[1]).translate(...at), colour);
  }

  /** A round bar from one point to another. */
  bar(from: P, to: P, radius: number, colour: string, sides = 8) {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const g = new CylinderGeometry(radius, radius, a.distanceTo(b), sides).rotateX(Math.PI / 2);
    g.lookAt(b.clone().sub(a));
    this.add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour);
  }

  ring(radius: number, thick: number, at: P, colour: string, turn: P = [0, 0, 0], sides = 8, steps = 24, arc = Math.PI * 2) {
    this.add(new TorusGeometry(radius, thick, sides, steps, arc).rotateX(turn[0]).rotateZ(turn[2]).rotateY(turn[1]).translate(...at), colour);
  }

  rope(points: P[], radius: number, colour: string) {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    this.add(new TubeGeometry(curve, points.length * 8, radius, 6), colour);
  }

  join(): BufferGeometry {
    return mergeGeometries(this.list)!;
  }
}
