'use client';

import { useGLTF } from '@react-three/drei';
import { type BufferGeometry, Color, Float32BufferAttribute, type Material, Matrix4, type Mesh, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Every Blender model is in one file, made by blender/make_models.py. */
const FILE = '/assets/models/harbour.glb';
useGLTF.preload(FILE, false, false);

export type Nodes = Record<string, Object3D>;
/** Material name from Blender, to colour. */
export type Palette = Record<string, string>;

export const PALETTE: Palette = {
  paint: '#ffffff', glass: '#0b1014', trim: '#15171a', chrome: '#a5abb0', headlight: '#fff3d6', taillight: '#7a0d0d',
  rubber: '#0f1011', boots: '#15110f', scrape: '#7a3a30', steel: '#59616a', wall: '#6a5a50', roof: '#33383d',
  hull: '#234a5e', cabin: '#b9b8ae', rust: '#7c4426', white: '#cfcfca', coat: '#3a3f47', trousers: '#22252a', skin: '#b98b6d', hair: '#2a1f18',
};

export function useModels(): Nodes {
  return useGLTF(FILE, false, false).nodes as Nodes;
}

export interface Piece {
  model: string;
  matrix?: Matrix4;
  palette?: Palette;
  /** Keep only these Blender materials, or everything except them. */
  only?: string[];
  without?: string[];
}

const cache = new WeakMap<Nodes, Map<string, BufferGeometry>>();

/** Joins pieces into one shape with its colours painted on, so a whole person or car is one draw call. */
export function bake(nodes: Nodes, key: string, pieces: Piece[]): BufferGeometry {
  const known = cache.get(nodes) ?? new Map<string, BufferGeometry>();
  cache.set(nodes, known);
  const ready = known.get(key);
  if (ready) return ready;
  const colour = new Color();
  const parts: BufferGeometry[] = [];
  for (const { model, matrix, palette, only, without } of pieces) {
    const node = nodes[model];
    if (!node) throw new Error(`Unknown model "${model}"`);
    node.traverse((child) => {
      const mesh = child as Mesh;
      if (!mesh.isMesh) return;
      const { name } = mesh.material as Material;
      if (only && !only.includes(name)) return;
      if (without?.includes(name)) return;
      const g = mesh.geometry.clone();
      for (const extra of Object.keys(g.attributes)) if (extra !== 'position' && extra !== 'normal') g.deleteAttribute(extra);
      if (matrix) g.applyMatrix4(matrix);
      colour.set(palette?.[name] ?? PALETTE[name] ?? '#ff00ff');
      const count = g.getAttribute('position').count;
      const colours = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) colour.toArray(colours, i * 3);
      g.setAttribute('color', new Float32BufferAttribute(colours, 3));
      parts.push(g);
    });
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error(`Could not build "${key}"`);
  known.set(key, merged);
  return merged;
}

export const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
