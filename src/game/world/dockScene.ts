import { type BufferGeometry, Color, InstancedMesh, type Material, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { STACK_LIGHTS, background, backgroundWindows, trees } from './dockBackground';
import { DECK_LAMPS, trawler, trawlerPictures } from './dockBoat';
import { LAMPS_ON_WALL, type Style, container, containerPictures, warehouse, warehousePictures } from './dockBuildings';
import { Kit } from './dockKit';
import { bollard, crane, streetLamp } from './dockMachines';
import { COMPANIES, LINES, Pictures, cellShape, northFace, pictureTexture } from './dockPictures';
import { type WallLamp, dockMaterial, pictureMaterial } from './dockSurfaces';
import type { GlowPoint } from './Glows';
import { BOAT, BOLLARDS, CONTAINER, CONTAINERS, CRANES, LAMPS, type Placed, WAREHOUSES, WATER_LEVEL } from './pier9';
import { NO_REFLECTION } from './Reflections';

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
const placed = (p: Placed, y = 0) => new Matrix4().compose(new Vector3(p.x, y, p.z), new Quaternion().setFromAxisAngle(UP, p.yaw), ONE);

const build = (work: (k: Kit) => void): BufferGeometry => {
  const k = new Kit();
  work(k);
  return k.join();
};

/** The two warehouses beside the yard come first in the list. The rest stand along the road. */
const YARD_HOUSES = 2;
const styleOf = (i: number): Style => (i % 2 ? 'iron' : 'brick');
/** Which warehouses are open, with light in the middle bay. */
const isOpen = (i: number) => i === 0 || (i >= YARD_HOUSES && styleOf(i) === 'brick');

/** Builds the whole dock as plain three.js objects. Dockside puts them in the scene. */
export function makeDockside() {
  const bin: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => (bin.push(thing), thing);
  const objects: Mesh[] = [];
  const show = (shape: BufferGeometry, material: Material, { shadow = false, mirror = true }: { shadow?: boolean; mirror?: boolean } = {}) => {
    const mesh = new Mesh(keep(shape), material);
    mesh.castShadow = mesh.receiveShadow = shadow;
    if (!mirror) mesh.layers.set(NO_REFLECTION);
    objects.push(mesh);
    return mesh;
  };
  const copies = (shape: BufferGeometry, material: Material, places: readonly Matrix4[], colours?: readonly string[], options: { shadow?: boolean; mirror?: boolean } = {}) => {
    const mesh = keep(new InstancedMesh(keep(shape), material, places.length));
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    colours?.forEach((c, i) => mesh.setColorAt(i, new Color(c)));
    mesh.castShadow = mesh.receiveShadow = options.shadow ?? false;
    if (options.mirror === false) mesh.layers.set(NO_REFLECTION);
    mesh.computeBoundingSphere();
    objects.push(mesh);
  };

  const plain = keep(dockMaterial());
  const glass = new Pictures();
  const paint = new Pictures();
  const glows: GlowPoint[] = [];

  // Warehouses.
  const houses = WAREHOUSES.map((w) => placed(w));
  const inWorld = (l: WallLamp, frame: Matrix4): WallLamp => ({ ...l, at: new Vector3(...l.at).applyMatrix4(frame).toArray() });
  const yard = houses.slice(0, YARD_HOUSES);
  show(
    build((k) => yard.forEach((frame, i) => {
      k.frame = frame;
      warehouse(k, styleOf(i), true, isOpen(i));
    })),
    keep(dockMaterial({ lamps: yard.flatMap((frame) => LAMPS_ON_WALL.map((l) => inWorld(l, frame))) })),
  );
  const lamplit = keep(dockMaterial({ lamps: LAMPS_ON_WALL }));
  const tints = ['#ffffff', '#d9cfc6', '#fff0dc', '#c9c4c4', '#f2dccb'];
  for (const style of ['brick', 'iron'] as const) {
    const mine = houses.map((frame, i) => ({ frame, i })).filter(({ i }) => i >= YARD_HOUSES && styleOf(i) === style);
    copies(build((k) => warehouse(k, style, false, isOpen(mine[0]!.i))), lamplit, mine.map((m) => m.frame), mine.map((m) => tints[m.i % tints.length]!));
  }
  houses.forEach((frame, i) => {
    warehousePictures(glass, paint, frame, styleOf(i), COMPANIES[(i * 5 + 1) % COMPANIES.length]!, i, isOpen(i));
    for (const l of LAMPS_ON_WALL) glows.push({ at: inWorld({ ...l, at: [l.at[0], l.at[1] - 0.02, l.at[2] - 0.03] }, frame).at, size: 1.5, colour: '#ffb765' });
  });

  // Containers. Only the few inside the yard have every bar and fold.
  const boxes = CONTAINERS.map((c) => ({ ...c, frame: placed(c, c.level * CONTAINER.height) }));
  for (const near of [true, false]) {
    const mine = boxes.filter((c) => c.solid === near);
    copies(build((k) => container(k, near)), plain, mine.map((c) => c.frame), mine.map((c) => c.colour), { shadow: near, mirror: near });
  }
  boxes.forEach((c, i) => containerPictures(paint, c.frame, i, LINES[(i * 5 + 2) % LINES.length]!, c.solid));

  // Cranes, with their numbers and signs.
  const cranes = CRANES.map((c) => placed(c));
  copies(build(crane), plain, cranes);
  cranes.forEach((frame, i) => {
    for (const [z, turn] of [[-5.42, 0], [5.42, Math.PI]] as const) {
      paint.put('harbour', 9, 9 / cellShape('harbour') / 1.35, northFace(frame, 0, 21.5, z, turn), { age: 0.3, tint: '#33302a' });
      for (const x of [-6, 6]) paint.put(`n${i + 2}`, 0.8, 1.2, northFace(frame, x, 5.4, z * 1.012, turn), { age: 0.2, tint: '#2a2823' });
    }
    for (const s of [-1, 1]) {
      const face = frame.clone().multiply(new Matrix4().makeRotationY((-s * Math.PI) / 2));
      paint.put('load', 2.2, 1.08, northFace(face, 0, 8, -6.4), { age: 0.25 });
      paint.put('danger', 1.9, 0.81, northFace(face, 5 * s, 2.6, -6.5), { age: 0.2 });
      paint.put('harbour', 4.8, 0.72, northFace(face, 9 * s, 26.75, -2.02), { age: 0.2, tint: '#39464c' });
    }
    // The cab: glass on every side, with a light left on.
    for (const [x, z, w, yaw] of [[2.35, -15.02, 1.5, 0], [2.35, -12.98, 1.5, Math.PI], [1.52, -14, 1.9, Math.PI / 2], [3.18, -14, 1.9, -Math.PI / 2]] as const) {
      glass.put('pane', w, 1.7, frame.clone().multiply(new Matrix4().makeRotationY(Math.PI + yaw).setPosition(x, 21.12, z)), { age: 1.3 });
    }
    for (const z of [-8, -22]) glows.push({ at: new Vector3(-1.6, 22.45, z).applyMatrix4(frame).toArray(), size: 3.4, colour: '#cfdcf5' });
    glows.push({ at: new Vector3(2.35, 21.1, -15.1).applyMatrix4(frame).toArray(), size: 2.4, colour: '#ffbf72' });
  });

  // Street lamps and bollards.
  copies(build(streetLamp), plain, LAMPS.map((l) => placed(l)), undefined, { shadow: true });
  copies(build(bollard), plain, BOLLARDS.map((b) => placed(b)), undefined, { shadow: true });
  LAMPS.forEach((l, i) => {
    const frame = placed(l);
    // The number faces the light; a small notice is on the other side of a few posts.
    paint.put(`plate${i % 6}`, 0.15, 0.1, northFace(frame, 0, 1.75, -0.07), { age: 0.1 });
    if (i % 3 === 1) paint.put(i % 2 ? 'deep' : 'smoking', 0.42, 0.24, northFace(frame, 0, 2.38, -0.082), { age: 0.12 });
  });

  // The trawler.
  const boat = placed(BOAT, WATER_LEVEL);
  show(build((k) => {
    k.frame = boat;
    trawler(k);
  }), keep(dockMaterial({ roughness: 0.5, lamps: DECK_LAMPS.map((l) => inWorld(l, boat)) })), { shadow: true });
  trawlerPictures(glass, paint, boat);
  for (const l of DECK_LAMPS) glows.push({ at: inWorld(l, boat).at, size: 1.3, colour: '#ffca80' });
  for (const [x, colour] of [[-0.5, '#ff2a14'], [0.5, '#18c46a']] as const) glows.push({ at: new Vector3(x, 5.18, 2.12).applyMatrix4(boat).toArray(), size: 0.7, colour });

  // Behind it all.
  show(build(background), plain, { mirror: false });
  backgroundWindows(glass);
  for (const at of STACK_LIGHTS) glows.push({ at, size: 5, colour: '#ff2a14' });
  const wild = trees();
  keep(wild.material);
  keep(wild.map);
  show(wild.shape, wild.material, { mirror: false });

  // Every window in one mesh, and everything painted or stuck on in another.
  const map = keep(pictureTexture());
  show(glass.join(), keep(pictureMaterial({ map, emissiveMap: map, emissive: '#ffffff', roughness: 0.14, metalness: 0 }, true)));
  const marks = show(
    paint.join(),
    keep(pictureMaterial({ map, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, false)),
  );
  marks.renderOrder = -2;

  return { objects, glows, dispose: () => bin.forEach((b) => b.dispose()) };
}
