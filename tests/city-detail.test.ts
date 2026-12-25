import { type InstancedMesh, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDINGS, CONTAINERS, DISTRICTS, HOLES, ROAD_HALF, XS, ZS, hasEast, hasSouth } from '@/game/world/city';
import { STYLE, buildingDetail } from '@/game/world/cityDetail';
import { bigBoxes, cityMaterial, createCityMeshes, lampMap, nearBoxes } from '@/game/world/cityMeshes';

const parts = BUILDINGS.flatMap(buildingDetail);
const hits = (b: (typeof parts)[number], x0: number, x1: number, z0: number, z1: number) =>
  b.at[0] + b.size[0] / 2 > x0 && b.at[0] - b.size[0] / 2 < x1 && b.at[2] + b.size[2] / 2 > z0 && b.at[2] - b.size[2] / 2 < z1;

describe('building detail', () => {
  it('keeps off the roads and out of the tunnel ramps', () => {
    expect(parts.length).toBeGreaterThan(BUILDINGS.length * 4);
    const roads: [number, number, number, number][] = [];
    XS.forEach((x, i) => ZS.forEach((z, j) => {
      if (hasSouth(i, j)) roads.push([x - ROAD_HALF, x + ROAD_HALF, z, ZS[j + 1]!]);
      if (hasEast(i, j)) roads.push([x, XS[i + 1]!, z - ROAD_HALF, z + ROAD_HALF]);
    }));
    for (const h of HOLES) roads.push([h.x0, h.x1, h.z0, h.z1]);
    expect(parts.filter((b) => roads.some((r) => hits(b, ...r)))).toEqual([]);
    for (const b of parts) expect([...b.at, ...b.size].every(Number.isFinite) && Math.min(...b.size) > 0).toBe(true);
  });

  it('is the same every time', () => {
    expect(BUILDINGS.flatMap(buildingDetail)).toEqual(parts);
  });

  it('marks buildings the same near and far, leaves tunnels and lamps plain, and stays in budget', () => {
    const meshes = createCityMeshes();
    const styles = (m: InstancedMesh) => Array.from(m.geometry.getAttribute('aStyle').array);
    let boxes = meshes.always.reduce((n, m) => n + m.count, 0);
    for (const id of DISTRICTS) {
      let made: InstancedMesh | null = null;
      const work = meshes.loader((m) => void (made = m))(id);
      while (!work.next().done);
      const near = styles(made!);
      boxes += near.length;
      expect(near).toEqual(nearBoxes(id).map((b) => b.style ?? 0));
      const far = meshes.far.get(id);
      if (far) expect(near.slice(0, bigBoxes(id).length)).toEqual(styles(far));
    }
    expect(styles(meshes.always[0]!).every((s) => s === STYLE.plain)).toBe(true);
    expect(nearBoxes('tunnels').every((b) => !b.style)).toBe(true);
    expect(DISTRICTS.flatMap(bigBoxes).filter((b) => b.style === STYLE.container).length).toBe(CONTAINERS.length);
    const triangles = boxes * 12 + meshes.ground.shape.getIndex()!.count / 3;
    console.log(`${parts.length} detail boxes, ${triangles} triangles`);
    expect(triangles).toBeLessThan(300_000);
    meshes.dispose();
  });

  it('declares every varying in both shaders', () => {
    for (const kind of ['solid', 'landmark'] as const) {
      const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
      cityMaterial(kind, lampMap()).onBeforeCompile(shader as never, null as never);
      for (const v of ['varying vec3 vLocal;', 'flat varying vec3 vFace;', 'flat varying vec3 vBoxSize;', 'flat varying vec4 vBox;']) {
        expect(shader.vertexShader.split(v).length).toBe(2);
        expect(shader.fragmentShader.split(v).length).toBe(2);
      }
      expect(shader.fragmentShader).toContain('facade(diffuseColor.rgb, windowGlow)');
      expect(shader.fragmentShader).toContain('+= windowGlow');
    }
  });
});
