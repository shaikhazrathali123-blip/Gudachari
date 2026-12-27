import { type BufferGeometry, Color, InstancedMesh, type Material, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { LANDMARKS, STACK_LIGHTS, background, backgroundWindows, palms, trees } from './dockBackground';
import { LAMPS_ON_WALL, type Style, container, containerPictures, warehouse, warehousePictures } from './dockBuildings';
import { Kit } from './dockKit';
import { bollard, streetLamp } from './dockMachines';
import { COMPANIES, LINES, Pictures, cellShape, northFace, pictureTexture } from './dockPictures';
import { type WallLamp, dockMaterial, pictureMaterial } from './dockSurfaces';
import type { GlowPoint } from './Glows';
import { BOAT, BOLLARDS, CONTAINER, CONTAINERS, CRANES, FIBRE_BOATS, FLEET, GATEWAY, LAMPS, LORRIES, type Placed, WAREHOUSES, WATER_LEVEL } from './pier9';
import { NO_REFLECTION } from './Reflections';
import { type VizagModel, type VizagNodes, vizagShape } from './vizag';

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
const styleOf = (i: number): Style => (i % 2 ? 'iron' : 'plaster');
/** Which warehouses are open, with light in the middle bay. */
const isOpen = (i: number) => i === 0 || (i >= YARD_HOUSES && styleOf(i) === 'plaster');

/** Lamps on a trawler: over the after deck, and under the gallows. */
const DECK_LAMPS: readonly WallLamp[] = [
  { at: [0, 2.95, 0.1], power: 1.9 },
  { at: [0, 3.5, 3.5], power: 1.5 },
];

/** The container terminal across the water. It is a little more than half its true size, so it looks further away. */
const TERMINAL = { x: -96, z: -236, wide: 190, deep: 90, size: 0.56 } as const;

/** Builds the whole dock as plain three.js objects. Dockside puts them in the scene. */
export function makeDockside(nodes: VizagNodes) {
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
  const tints = ['#ffffff', '#e4c9b4', '#fff0c8', '#bcd0d6', '#cfdcc0'];
  for (const style of ['plaster', 'iron'] as const) {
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

  // The two cranes beside the yard.
  const models = (name: VizagModel, places: readonly Matrix4[], colours?: readonly string[], options?: { shadow?: boolean; mirror?: boolean }) =>
    copies(vizagShape(nodes, name), plain, places, colours, options);
  const cranes = CRANES.map((c) => placed(c));
  models('quay-crane', cranes);
  cranes.forEach((frame, i) => {
    for (const [z, turn] of [[-5.58, 0], [5.58, Math.PI]] as const) {
      for (const x of [-6, 6]) paint.put(`n${i + 2}`, 0.8, 1.2, northFace(frame, x, 5.4, z, turn), { age: 0.2, tint: '#e8e2d0' });
      paint.put('danger', 2.2, 0.94, northFace(frame, 0, 9, z * 0.985, turn), { age: 0.2 });
      for (const x of [-4, 4]) glows.push({ at: new Vector3(x, 31.4, z).applyMatrix4(frame).toArray(), size: 3.6, colour: '#ffc27a' });
    }
    glows.push({ at: new Vector3(3.4, 32.1, -2.5).applyMatrix4(frame).toArray(), size: 2.2, colour: '#ffbf72' });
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

  // The trawler beside the pier, and the rest of the fleet.
  const boat = placed(BOAT, WATER_LEVEL);
  const wet = keep(dockMaterial({ roughness: 0.5, lamps: DECK_LAMPS }));
  copies(vizagShape(nodes, 'trawler-a'), wet, [boat], undefined, { shadow: true });
  const fleet = FLEET.map((f) => ({ kind: f.kind, frame: placed(f, WATER_LEVEL) }));
  for (const kind of ['trawler-a', 'trawler-b', 'trawler-c'] as const) copies(vizagShape(nodes, kind), wet, fleet.filter((f) => f.kind === kind).map((f) => f.frame));
  for (const frame of [boat, ...fleet.map((f) => f.frame)]) for (const l of DECK_LAMPS) glows.push({ at: inWorld(l, frame).at, size: 1.3, colour: '#ffca80' });
  // Only she is ready to sail, so only she shows red and green.
  for (const [x, colour] of [[-0.5, '#ff2a14'], [0.5, '#18c46a']] as const) glows.push({ at: new Vector3(x, 5.18, 2.12).applyMatrix4(boat).toArray(), size: 0.7, colour });
  // Her name and number are on boards along the cabin.
  for (const s of [-1, 1]) {
    const board = boat.clone().multiply(new Matrix4().makeRotationY((-s * Math.PI) / 2));
    paint.put('boat', 1.9, 1.9 / cellShape('boat'), northFace(board, 0, 1.36, -1.036).multiply(new Matrix4().makeTranslation(s * 1.45, 0, 0)), { age: 0.12, tint: '#2b3a40' });
    paint.put('boatnumber', 0.9, 0.9 / cellShape('boatnumber'), northFace(board, 0, 2.56, -1.036).multiply(new Matrix4().makeTranslation(s * 1.7, 0, 0)), { age: 0.12, tint: '#2b3a40' });
  }
  paint.put('port', 1.5, 1.5 / cellShape('port'), boat.clone().multiply(new Matrix4().setPosition(0, 0.68, 5.515)), { age: 0.12 });
  models('fibre-boat', FIBRE_BOATS.map((f) => placed(f, WATER_LEVEL)), FIBRE_BOATS.map((f) => f.colour));

  // Two supply ships at anchor before the hill.
  const ships = [placed({ x: 104, z: -96, yaw: 1.9 }, WATER_LEVEL), placed({ x: 150, z: -62, yaw: 1.72 }, WATER_LEVEL)];
  models('ship', ships);
  for (const frame of ships) for (const [x, y, z] of [[0, 21, -11], [0, 14, -9], [-5.2, 4.6, 23], [5.2, 4.6, 23], [0, 8.8, -22.6]] as const) glows.push({ at: new Vector3(x, y, z).applyMatrix4(frame).toArray(), size: 3, colour: '#ffe0a8' });

  // The container terminal.
  const { x: tx, z: tz, wide, deep, size } = TERMINAL;
  const small = (x: number, z: number, yaw: number) => new Matrix4().compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(size, size, size));
  const front = tz + deep / 2;
  const row = [0, 1, 2, 3].map((i) => small(tx + 66 - i * 25, front - 6, Math.PI));
  models('quay-crane-far', row);
  for (const frame of row) for (const [y, z] of [[73.6, -13.6], [52.8, -3.2]] as const) glows.push({ at: new Vector3(0, y, z).applyMatrix4(frame).toArray(), size: 5, colour: '#ff2a14' });
  models('yard-crane', [-2, -1, 0, 1, 2, 3].map((i) => small(tx + 6 + i * 27, tz + 14 - (i % 2) * 17, 0.02 * i)));
  show(build((k) => {
    k.with('concrete', () => k.box([wide, 4, deep], [tx, -2.6, tz], '#77766e'));
    let luck = 23;
    const next = () => (luck = (luck * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) for (let j = 0; j < 4; j++) {
      const high = Math.ceil(next() * 4.4);
      for (let level = 0; level < high; level++) {
        k.with('ribs', () => k.box([5.9, 1.42, 2.6], [tx - wide / 2 + 14 + i * 6.4, 0.75 + level * 1.46, tz + 22 - j * 9], ['#7d3322', '#28557a', '#a86a24', '#3f6a52', '#8b8c88', '#7a2f3a'][Math.floor(next() * 6)]!));
      }
    }
  }), plain);
  for (let i = 0; i < 14; i++) glows.push({ at: [tx - wide / 2 + 8 + i * 13.4, 13 + (i % 3) * 2, i % 2 ? front - 4 : tz - 6], size: 7, colour: i % 4 === 3 ? '#e8f0ff' : '#ffb050' });

  // The gateway, floodlit from below, and lorries that wait behind the walls.
  const gate = placed(GATEWAY);
  const feet = ([[-7.2, 1.7], [7.2, 1.7], [-7.2, -1.7], [7.2, -1.7]] as const).map(([x, z]): WallLamp => ({ at: [x, 0.6, z], power: 9 }));
  const beam = ([[-4, 1.9], [0, 2], [4, 1.9], [-4, -1.9], [0, -2], [4, -1.9]] as const).map(([x, z]): WallLamp => ({ at: [x, 6.7, z], power: 5 }));
  copies(vizagShape(nodes, 'gateway'), keep(dockMaterial({ lamps: [...feet, ...beam] })), [gate]);
  for (const l of feet) glows.push({ at: inWorld(l, gate).at, size: 1.4, colour: '#ffe9c4' });
  models('lorry', LORRIES.map((l) => placed(l, -0.35)), LORRIES.map((l) => l.colour));

  // Behind it all.
  show(build(background), plain, { mirror: false });
  backgroundWindows(glass);
  const on = ([x, z]: readonly [number, number], yaw = 0) => placed({ x, z, yaw }, -0.35);
  models('tank', LANDMARKS.tanks.map((t, i) => on(t, i)), undefined, { mirror: false });
  models('chimney', LANDMARKS.chimneys.map((t) => on(t)), undefined, { mirror: false });
  models('flare', LANDMARKS.flares.map((t) => on(t)), undefined, { mirror: false });
  models('water-tower', [on(LANDMARKS.tower)], undefined, { mirror: false });
  models('ross-hill', [on(LANDMARKS.rossHill, 0.5)], undefined, { mirror: false });
  for (const [x, z] of LANDMARKS.flares) glows.push({ at: [x, 46.4, z], size: 13, colour: '#ff8a30' });
  models('palm', palms(), undefined, { mirror: false });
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
