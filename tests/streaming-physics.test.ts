import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { BUILDINGS, CITY_BOXES, DISTRICTS, DISTRICT_BOXES, type DistrictId, TERRAIN, XS, ZS, distanceTo } from '@/game/world/city';
import { addBox, districtLoader, noticeColliders, removeAll } from '@/game/world/cityLoader';
import { createCityMeshes } from '@/game/world/cityMeshes';
import { LOAD_DISTANCE, Streamer } from '@/game/world/streaming';

await RAPIER.init();

const count = (world: RAPIER.World) => [world.colliders.len(), world.bodies.len()] as const;
const solidsNear = (streamer: Streamer) => DISTRICTS.filter((d) => streamer.has(d)).reduce((n, d) => n + DISTRICT_BOXES[d].length, 0);

function city() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const always = CITY_BOXES.map((b) => addBox(world, RAPIER, b));
  always.push(world.createCollider(RAPIER.ColliderDesc.trimesh(TERRAIN.vertices, TERRAIN.indices)));
  const meshes = createCityMeshes();
  const drawn = new Set<object>();
  const loader = meshes.loader((mesh) => {
    drawn.add(mesh);
    mesh.addEventListener('dispose', () => drawn.delete(mesh));
  });
  return { world, always, meshes, drawn, streamer: new Streamer(districtLoader(world, RAPIER, loader)) };
}

/** Round the outer roads, at 30 m/s. */
function lap(each: (x: number, z: number) => void) {
  const [w, e, n, s] = [XS[0], XS[8], ZS[0], ZS[8]];
  const corners = [[w, n], [e, n], [e, s], [w, s], [w, n]] as const;
  for (let i = 1; i < corners.length; i++) {
    const [ax, az] = corners[i - 1]!;
    const [bx, bz] = corners[i]!;
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 1; k <= steps; k++) each(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps);
  }
}

describe('districts in real physics', () => {
  it('removes every collider it added, and nothing else', () => {
    const { world, always, streamer, drawn, meshes } = city();
    const empty = count(world);
    expect(empty).toEqual([CITY_BOXES.length + 1, 0]);
    for (const [x, z] of [[0, 90], [380, 778], [-380, 778]] as const) {
      streamer.settle(x, z);
      expect(world.colliders.len()).toBe(empty[0] + solidsNear(streamer));
      expect(drawn.size).toBe(streamer.count);
      // A district is drawn by its near mesh or its far one, never both and never neither.
      for (const [id, far] of meshes.far) expect(far.visible).toBe(!streamer.has(id as DistrictId));
    }
    streamer.dispose();
    expect(count(world)).toEqual(empty);
    expect(drawn.size).toBe(0);
    removeAll(world, always);
    expect(count(world)).toEqual([0, 0]);
    meshes.dispose();
  });

  it('returns to the same counts after each of three laps, without long frames', () => {
    const { world, streamer } = city();
    streamer.settle(XS[0], ZS[0]);
    world.step();
    const seen: string[] = [];
    let missing = Infinity;
    const times: number[] = [];
    for (let i = 0; i < 4; i++) {
      lap((x, z) => {
        const before = performance.now();
        streamer.update(x, z, 2.5);
        world.step();
        times.push(performance.now() - before);
        for (const id of DISTRICTS) if (!streamer.has(id)) missing = Math.min(missing, distanceTo(id, x, z));
      });
      seen.push([...count(world), streamer.count].join());
    }
    // The first lap leaves behind what lies between the loading and unloading distances.
    expect(new Set(seen).size).toBe(1);
    expect(streamer.loads).toBeGreaterThan(10);
    expect(missing).toBeGreaterThan(LOAD_DISTANCE - 10);
    times.sort((a, b) => b - a);
    console.log(`counts ${seen[0]}, loads ${streamer.loads}, slowest loading and physics: ${times.slice(0, 3).map((t) => t.toFixed(1)).join(', ')} ms`);
    expect(times[0]).toBeLessThan(100);
  });

  it('is solid straight after settling, without moving anything', () => {
    const { world, streamer } = city();
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.5, 90));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
    for (let i = 0; i < 60; i++) world.step();
    const at = { ...body.translation() };
    const b = BUILDINGS.find((o) => o.district === 'harbour')!;
    const ray = new RAPIER.Ray({ x: b.x, y: 80, z: b.z }, { x: 0, y: -1, z: 0 });
    const top = () => 80 - world.castRay(ray, 200, true)!.timeOfImpact;
    expect(top()).toBeLessThan(1);
    const usual = world.timestep;
    streamer.settle(0, 90);
    noticeColliders(world);
    expect(top()).toBeCloseTo(b.y + b.h, 3);
    expect(world.timestep).toBe(usual);
    const now = body.translation();
    expect(Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z)).toBeLessThan(0.001);
    const v = body.linvel();
    expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.01);
  });

  it('removes nothing from a new world when the old one is gone', () => {
    const { world, always } = city();
    const other = new RAPIER.World({ x: 0, y: 0, z: 0 });
    other.createCollider(RAPIER.ColliderDesc.ball(1));
    removeAll(other, always);
    expect(other.colliders.len()).toBe(1);
    world.free();
  });
});
