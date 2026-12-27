'use client';

import { useGLTF } from '@react-three/drei';
import { type BufferGeometry, Color, Float32BufferAttribute, type Material, type Mesh, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { places } from './dockKit';
import { SKIN, type Skin } from './dockSurfaces';

/** The models of Visakhapatnam harbour, made by blender/make_vizag.py. */
const FILE = '/assets/models/vizag.glb';
useGLTF.preload(FILE, false, false);

export type VizagModel =
  | 'trawler-a' | 'trawler-b' | 'trawler-c' | 'fibre-boat' | 'ship' | 'quay-crane' | 'quay-crane-far' | 'yard-crane'
  | 'tank' | 'chimney' | 'flare' | 'water-tower' | 'gateway' | 'lorry' | 'palm' | 'headland' | 'ross-hill';
export type VizagNodes = Record<VizagModel, Object3D>;

export const useVizag = () => useGLTF(FILE, false, false).nodes as unknown as VizagNodes;

/**
 * Joins a model into one shape. Each Blender material is named after a skin and a colour, for example "wood-8a6a44".
 * The hill has two skins of its own: "land", and "lamp" for lights. They only set `shines`.
 */
export function vizagShape(nodes: VizagNodes, name: VizagModel): BufferGeometry {
  const parts: BufferGeometry[] = [];
  nodes[name].traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const [skin, hex] = (mesh.material as Material).name.split('-') as [Skin | 'land' | 'lamp', string];
    const g = mesh.geometry.clone();
    for (const extra of Object.keys(g.attributes)) if (extra !== 'position' && extra !== 'normal') g.deleteAttribute(extra);
    const n = g.getAttribute('position').count;
    const colour = new Color(`#${hex}`);
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour.toArray(colours, i * 3);
    g.setAttribute('color', new Float32BufferAttribute(colours, 3));
    if (skin === 'land' || skin === 'lamp') {
      g.setAttribute('shines', new Float32BufferAttribute(new Float32Array(n).fill(skin === 'lamp' ? 1 : 0), 1));
    } else {
      g.userData.flat = true;
      g.setAttribute('skin', new Float32BufferAttribute(new Float32Array(n).fill(SKIN[skin]), 1));
      g.setAttribute('place', places(g));
    }
    parts.push(g);
  });
  const joined = mergeGeometries(parts);
  if (!joined) throw new Error(`Could not build "${name}"`);
  return joined;
}
