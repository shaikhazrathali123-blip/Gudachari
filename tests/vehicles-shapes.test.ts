import { beforeAll, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Box3, type BufferGeometry, DoubleSide, MeshBasicMaterial, Mesh, Raycaster, Vector3 } from 'three';
import { MIX } from '@/game/ai/trafficSim';
import { GLOWING, SEE_THROUGH, only, take } from '@/game/vehicles/carModel';
import { GLASS, LOOKS, dent, detailedShapes, lightWheel, vehicleShapes } from '@/game/vehicles/shapes';
import { SPECS } from '@/game/vehicles/specs';

// The van and the coupe are built from code. The saloon is read from its real file, as a browser would.
vi.mock('@react-three/drei', () => ({ useGLTF: Object.assign(() => ({ nodes: {} }), { preload: () => {} }) }));
vi.hoisted(() => vi.stubGlobal('window', globalThis));
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', async (original) => {
  const { GLTFLoader } = await original<typeof import('three/examples/jsm/loaders/GLTFLoader.js')>();
  return {
    GLTFLoader: class extends GLTFLoader {
      override loadAsync(url: string) {
        const file = readFileSync(`public${url}`);
        return this.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
      }
    },
  };
});
beforeAll(() => vi.waitFor(() => take('car', only('paint'))));

it.each(['van', 'coupe'] as const)('draws the %s the same size as its solid box, with its lamps on the front', (kind) => {
  const shapes = vehicleShapes({}, kind);
  expect(vehicleShapes({}, kind)).toBe(shapes);
  const { half, y } = SPECS[kind].chassis;
  shapes.paint.computeBoundingBox();
  const { min, max } = shapes.paint.boundingBox!;
  expect(Math.abs(min.z + half[2])).toBeLessThan(0.15);
  expect(Math.abs(max.z - half[2])).toBeLessThan(0.15);
  expect(max.y).toBeGreaterThan(y + half[1] - 0.05);
  shapes.head.computeBoundingBox();
  expect(shapes.head.boundingBox!.min.z).toBeLessThan(min.z + 0.05);
  expect(LOOKS[kind].rightLamp[0]).toBeGreaterThan(0);
  expect(size(shapes)).toBeLessThanOrEqual(6000);
});

const count = (g: BufferGeometry) => (g.index?.count ?? g.getAttribute('position').count) / 3;
const size = (shapes: object) => (Object.values(shapes) as BufferGeometry[]).reduce((n, g) => n + count(g), 0);

const all = (name: Parameters<typeof take>[0]) => take(name, () => true);
const sum = (parts: BufferGeometry[]) => parts.reduce((n, g) => n + count(g), 0);

it('keeps the saloon and its wheels within their limits', () => {
  expect(sum(all('car'))).toBeLessThanOrEqual(22000);
  expect(sum(all('wheel'))).toBeLessThanOrEqual(2500);
  expect(size(detailedShapes({}, 'saloon'))).toBe(sum(all('car')));
  expect(size(vehicleShapes({}, 'saloon')) + count(lightWheel()) * 4).toBeLessThanOrEqual(5000);
});

it('keeps all traffic light', () => {
  const wheel = lightWheel();
  wheel.computeBoundingBox();
  expect(wheel.boundingBox!.max.y).toBeCloseTo(SPECS.saloon.wheelRadius, 2);
  const total = MIX.reduce((n, kind) => n + size(vehicleShapes({}, kind)) + count(wheel) * 4, 0);
  expect(total).toBeLessThan(MIX.length * 5500);
});

it.each(['car', 'carLight'] as const)('draws the %s the size of its solid box, on its wheels, with its lamps where they shine', (name) => {
  const bounds = (parts: BufferGeometry[]) => parts.reduce((box, g) => box.expandByObject(new Mesh(g)), new Box3());
  const { half } = SPECS.saloon.chassis;
  const { min, max } = bounds(take(name, only('paint')));
  expect(Math.abs(min.z + half[2])).toBeLessThan(0.15);
  expect(Math.abs(max.z - half[2])).toBeLessThan(0.15);
  expect(max.y).toBeCloseTo(1.44, 1);
  expect(bounds(all(name)).min.y).toBeGreaterThan(0.12);
  const wheel = bounds(all('wheel'));
  expect(wheel.max.y).toBeCloseTo(SPECS.saloon.wheelRadius, 2);
  const [x, y, z] = LOOKS.saloon.rightLamp;
  expect(bounds(take(name, only('headlight'))).containsPoint(new Vector3(x, y, z))).toBe(true);
  expect(bounds(take(name, only('taillight'))).max.z).toBeGreaterThan(half[2] - 0.15);
});

it('covers the right headlight of the saloon, and only that', () => {
  const cover = new Box3().setFromObject(new Mesh(all('lampCover')[0]));
  const [x, y, z] = LOOKS.saloon.rightLamp;
  expect(cover.containsPoint(new Vector3(x, y, z))).toBe(true);
  expect(cover.min.x).toBeGreaterThan(0.3);
});

it('has every part of the light bar and the lettering', () => {
  expect(take('lightbar', only(...GLOWING)).length).toBe(1);
  expect(take('lightbar', only(...SEE_THROUGH)).length).toBe(1);
  expect(take('police', only('ink')).length).toBe(1);
});

it.each([
  ['van', [0.42, 1.6, -4], [0, 0, 1]],
  ['van', [-3, 1.6, -0.84], [1, 0, 0]],
  ['coupe', [0.34, 1.6, -1.1], [0, -0.38, 1]],
  ['coupe', [-3, 1.02, 0.45], [1, 0, 0]],
  ['saloon', [0.37, 1.2, -3], [0, -0.02, 1]],
  ['saloon', [-3, 1.05, 0.4], [1, 0, 0]],
] as const)('shows a seat behind the glass of the %s from %j', (kind, from, way) => {
  const shapes = detailedShapes({}, kind);
  const ray = new Raycaster(new Vector3(...from), new Vector3(...way).normalize());
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const first = (g: BufferGeometry) => ray.intersectObject(new Mesh(g, material))[0];
  const seat = first(shapes.rest)!;
  expect(first(shapes.glass)!.distance).toBeLessThan(seat.distance);
  expect(first(shapes.paint)?.distance ?? Infinity).toBeGreaterThan(seat.distance);
  // The seats are the only parts of this colour.
  const seats = kind === 'saloon' ? [0.0284, 0.0273] : [0.0242, 0.0232];
  const colour = shapes.rest.getAttribute('color');
  expect([colour.getX(seat.face!.a), colour.getY(seat.face!.a)]).toEqual(seats.map((c) => expect.closeTo(c, 3)));
  expect(GLASS.depthWrite).toBe(false);
});

it('dents grow with damage, stay small, and start from the undamaged shape each time', () => {
  const { paint } = vehicleShapes({}, 'coupe');
  const hurt = paint.clone();
  const furthest = () => {
    const a = paint.getAttribute('position').array;
    const b = hurt.getAttribute('position').array;
    let most = 0;
    for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
    return most;
  };
  dent(paint, hurt, 0.3, 2.14);
  const little = furthest();
  dent(paint, hurt, 1, 2.14);
  const lots = furthest();
  dent(paint, hurt, 0, 2.14);
  expect(little).toBeGreaterThan(0.01);
  expect(lots).toBeGreaterThan(little * 2);
  expect(lots).toBeLessThan(0.35);
  expect(furthest()).toBe(0);
});
