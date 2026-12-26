import { type BufferGeometry, Color, Float32BufferAttribute, type Material, type Matrix4, type Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The saloon and everything that belongs to it, made by blender/make_car.py. */
const FILE = '/assets/models/car.glb';

export type CarPart = 'car' | 'carLight' | 'lampCover' | 'wheel' | 'lightbar' | 'police';

/**
 * Each Blender material: its colour, and one number more. For solid parts that is 1, or 0 for bare metal.
 * For see-through parts it is how much of the colour shows.
 */
const COLOURS: Record<string, readonly [colour: string, extra: number]> = {
  paint: ['#1c2c3a', 1], trim: ['#17191b', 1], gap: ['#050506', 1], lining: ['#1b1d20', 1], seat: ['#2f2e31', 1], rubber: ['#161718', 1], ink: ['#0b0c0e', 1],
  white: ['#d9d9d2', 1], yellow: ['#d8a417', 1], amber: ['#b4530c', 1], chrome: ['#c3c8cc', 0], alloy: ['#8f969b', 0], disc: ['#77797a', 0],
  glass: ['#0b1014', 1], lens: ['#c3ced6', 0.22], redlens: ['#6d0808', 1], bluelens: ['#0b2fb4', 1],
  headlight: ['#fff3d6', 1], taillight: ['#ff2a14', 1], blue: ['#2f62ff', 1],
};
export const SEE_THROUGH = ['glass', 'lens', 'redlens', 'bluelens'] as const;
export const GLOWING = ['headlight', 'taillight', 'blue'] as const;

let scene: Object3D | null = null;
let failure: unknown = null;
/** Begins as soon as this file is read, but only in a browser. */
const loading =
  typeof window === 'undefined'
    ? null
    : new GLTFLoader().loadAsync(FILE).then(
        (file) => void (scene = file.scene),
        (error: unknown) => void (failure = error),
      );

/** The loaded model. Until it is there, the nearest Suspense waits, as it does for the other models. */
function model(name: CarPart): Object3D {
  if (failure) throw failure;
  if (!scene) throw loading;
  const found = scene.getObjectByName(name);
  if (!found) throw new Error(`Unknown car part "${name}"`);
  return found;
}

/** Copies the pieces of a model that are made of the chosen materials, with their colours painted on. */
export function take(name: CarPart, wanted: (material: string) => boolean, matrix?: Matrix4): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const colour = new Color();
  model(name).traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = (mesh.material as Material).name;
    if (!wanted(material)) return;
    const [hex, extra] = COLOURS[material]!;
    const g = mesh.geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    colour.set(hex);
    const count = g.getAttribute('position').count;
    const colours = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      colour.toArray(colours, i * 4);
      colours[i * 4 + 3] = extra;
    }
    g.setAttribute('color', new Float32BufferAttribute(colours, 4));
    parts.push(g);
  });
  return parts;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Could not build a car');
  for (const p of parts) p.dispose();
  return merged;
}

export const only = (...names: readonly string[]) => (material: string) => names.includes(material);
/** Everything that is not paint, glass or a light. */
export const solid = (material: string) => material !== 'paint' && !only(...SEE_THROUGH, ...GLOWING)(material);
