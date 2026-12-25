import { expect, it, vi } from 'vitest';
import { LOOKS, dent, vehicleShapes } from '@/game/vehicles/shapes';
import { SPECS } from '@/game/vehicles/specs';

// The Blender file is not needed: the van and the coupe are built from code.
vi.mock('@react-three/drei', () => ({ useGLTF: Object.assign(() => ({ nodes: {} }), { preload: () => {} }) }));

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
  const triangles = Object.values(shapes).reduce((n, g) => n + (g.index?.count ?? g.getAttribute('position').count) / 3, 0);
  expect(triangles).toBeLessThan(8000);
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
