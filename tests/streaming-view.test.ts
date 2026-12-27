import { type InstancedMesh, Matrix4, ShaderLib, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDINGS, CITY, CONTAINERS, DISTRICTS, HOLES, LAMPS, LANDMARKS, XS, ZS, blockColourIndex, hasEast, hasSouth, heightAt } from '@/game/world/city';
import {
  LAMP_REACH, MOON_REACH, bigBoxes, blockMap, cityMaterial, createCityMeshes, groundShape, lampMap, landmarkBoxes, lanternBoxes, nearBoxes, shadowCentre,
} from '@/game/world/cityMeshes';

describe('ground', () => {
  it('covers the whole city once, except the ramps, and faces up', () => {
    const g = groundShape();
    const p = g.getAttribute('position');
    const index = g.getIndex()!;
    let area = 0;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      b.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
      const up = b.z * c.x - b.x * c.z;
      expect(up).toBeGreaterThan(0);
      area += up / 2;
      for (const h of HOLES) {
        const mid = [0, 1, 2].map((k) => [p.getX(index.getX(i + k)), p.getZ(index.getX(i + k))]);
        const inside = mid.every(([x, z]) => x! > h.x0 + 0.1 && x! < h.x1 - 0.1 && z! > h.z0 + 0.1 && z! < h.z1 - 0.1);
        expect(inside).toBe(false);
      }
    }
    const holes = HOLES.reduce((n, h) => n + (h.x1 - h.x0) * (h.z1 - h.z0), 0);
    const whole = (CITY.x1 - CITY.x0) * (CITY.z1 - CITY.z0) - holes;
    expect(area).toBeGreaterThanOrEqual(whole - 0.1);
    expect(area).toBeLessThan(whole + 200);
  });

  it('gives the road painter the same roads as the city plan', () => {
    // The painter counts on evenly spaced roads.
    for (const lines of [XS, ZS]) lines.forEach((v, i) => expect(v).toBe(lines[0] + i * (lines[1] - lines[0])));
    const { data, width } = blockMap().image as { data: Uint8Array; width: number };
    for (let j = -1; j < ZS.length; j++) {
      for (let i = 0; i < XS.length; i++) {
        const at = ((j + 1) * width + i) * 4;
        expect(data[at]! > 0).toBe(j >= 0 && hasSouth(i, j));
        expect(data[at + 1]! > 0).toBe(j >= 0 && hasEast(i, j));
        if (i < XS.length - 1 && j < ZS.length - 1) expect(data[at + 2]).toBe(blockColourIndex(i, j));
      }
    }
  });

  it('lights the ground under every lamp', () => {
    const { data, width } = lampMap().image as { data: Uint8Array; width: number };
    const read = (x: number, z: number) => {
      const i = Math.floor(((x - CITY.x0) / (CITY.x1 - CITY.x0)) * width);
      const j = Math.floor(((z - CITY.z0) / (CITY.z1 - CITY.z0)) * width);
      return data[(j * width + i) * 2]!;
    };
    for (const l of LAMPS) expect(read(l.x + l.dx * LAMP_REACH, l.z + l.dz * LAMP_REACH)).toBeGreaterThan(200);
    expect(read(-240, 100)).toBe(0);
  });
});

describe('meshes', () => {
  it('draws every building, container and landmark, and stays far inside the limits', () => {
    const big = DISTRICTS.flatMap(bigBoxes);
    expect(big.length).toBe(BUILDINGS.length + CONTAINERS.length);
    for (const id of DISTRICTS) expect(nearBoxes(id).slice(0, bigBoxes(id).length)).toEqual(bigBoxes(id));
    expect(landmarkBoxes().length).toBe(LANDMARKS.reduce((n, l) => n + l.parts.length, 0));
    lanternBoxes().forEach((b, i) => {
      const l = LANDMARKS[i]!;
      expect([b.at[1], b.colour]).toEqual([l.light.y, l.light.colour]);
    });
    const meshes = createCityMeshes();
    const boxes = meshes.always.reduce((n, m) => n + m.count, 0) + DISTRICTS.reduce((n, d) => n + nearBoxes(d).length, 0);
    const triangles = boxes * 12 + meshes.ground.shape.getIndex()!.count / 3;
    console.log(`at most ${triangles} triangles in ${meshes.always.length + DISTRICTS.length + 2} meshes`);
    expect(triangles).toBeLessThan(150_000);
    meshes.dispose();
  });

  it('puts instances exactly where the plan says', () => {
    const meshes = createCityMeshes();
    let made: InstancedMesh | null = null;
    const work = meshes.loader((m) => void (made = m))('heights');
    while (!work.next().done);
    const m = new Matrix4();
    nearBoxes('heights').forEach((b, i) => {
      made!.getMatrixAt(i, m);
      const e = m.elements;
      expect([e[12], e[13], e[14], e[0], e[5], e[10]].every((v, k) => Math.abs(v! - [...b.at, ...b.size][k]!) < 0.001)).toBe(true);
    });
    meshes.dispose();
  });

  it('finds every place it changes in the shaders of this version of three', () => {
    for (const kind of ['ground', 'solid', 'landmark'] as const) {
      const lib = ShaderLib.standard;
      const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      cityMaterial(kind, lampMap(), blockMap()).onBeforeCompile(shader as never, null as never);
      expect(shader.vertexShader).toContain('vCity = (modelMatrix');
      expect(shader.fragmentShader).toContain('varying vec3 vCity');
      expect(shader.fragmentShader).toContain('float street');
      expect(shader.fragmentShader.includes('*= cityGround(')).toBe(kind === 'ground');
      expect(shader.fragmentShader.includes('float haze')).toBe(kind === 'landmark');
      expect(shader.fragmentShader).not.toMatch(/undefined|NaN|\[object/);
      for (const [open, close] of ['{}', '()']) expect(shader.fragmentShader.split(open!).length).toBe(shader.fragmentShader.split(close!).length);
      for (const [, name] of shader.fragmentShader.matchAll(/uniform (?:highp )?\w+ (tLamps|uLamps|tBlocks|tNoise);/g)) expect(shader.uniforms).toHaveProperty(name!);
    }
  });

  it('keeps shadows still while moving, and near the player', () => {
    const [out, first, delta] = [new Vector3(), new Vector3(), new Vector3()];
    const dot = (MOON_REACH * 2) / 2048;
    shadowCentre(0, 0, 100, 2048, first);
    for (let x = 0; x < 20; x += 0.137) {
      shadowCentre(x, heightAt(x, 100), 100, 2048, out);
      expect(out.distanceTo(new Vector3(x, heightAt(x, 100), 100))).toBeLessThan(dot);
      // Seen from the moon, it moves by whole dots.
      delta.copy(out).sub(first);
      const across = delta.dot(new Vector3(-44, 0, -38).normalize()) / dot;
      expect(Math.abs(across - Math.round(across))).toBeLessThan(0.01);
    }
  });
});
