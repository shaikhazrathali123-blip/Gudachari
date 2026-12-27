'use client';

import { useEffect, useMemo } from 'react';
import { Mesh, ShaderMaterial } from 'three';
import { DAWN_GLSL, dawn } from './dawn';
import { GLOW_LAYER, glowTime } from './Glows';
import { NOISE, getNoise } from './noise';
import { vizagShape, useVizag } from './vizag';

/** Moves with the camera as much as the near ring of Skyline, so the lighthouse stays under its light. */
const FOLLOW = 0.88;

const VERTEX = /* glsl */ `
  attribute float shines;
  varying vec3 vColour;
  varying vec3 vNormal2;
  varying vec3 vAt;
  varying vec3 vDir;
  varying float vShines;
  void main() {
    vec3 at = position;
    at.xz += cameraPosition.xz * ${FOLLOW};
    vColour = color;
    vNormal2 = normal;
    vAt = position;
    vDir = at - cameraPosition;
    vShines = shines;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying vec3 vNormal2;
  varying vec3 vAt;
  varying vec3 vDir;
  varying float vShines;
  uniform float uTime;
  uniform float uDim;
  ${NOISE}
  ${DAWN_GLSL}
  void main() {
    vec3 d = normalize(vDir);
    float up = max(0.0, d.y);
    vec3 sky = dawnSky(up, dawnSide(normalize(d.xz)));
    // Treetops: light above and dark between them.
    vec2 p = vec2(vAt.x + vAt.z * 0.6, vAt.y * 1.6 + vAt.z * 0.35);
    float tops = fbm(p * 0.34) * 0.6 + fbm(p * 1.1) * 0.4;
    vec3 n = normalize(vNormal2);
    float light = 0.34 + 0.3 * max(0.0, n.y) + 0.55 * max(0.0, dot(n, normalize(vec3(DAWN.x, 0.35, DAWN.y))));
    vec3 wall = vColour * light * (0.2 + 1.35 * tops);
    // Mist lies thickest over the water.
    float mist = clamp(0.44 + 0.38 * exp(-up * 22.0) + (fbm(d.xz * 9.0 + uTime * 0.01) - 0.5) * 0.3 * exp(-up * 12.0), 0.0, 0.92);
    vec3 c = mix(wall, sky, mist);
    if (vShines > 0.5) c = vColour * 1.5;
    gl_FragColor = vec4(c * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Dolphin's Nose, the hill at the harbour mouth, with its lighthouse. Built in Blender. One draw call. */
export function Headland() {
  const nodes = useVizag();
  const mesh = useMemo(() => {
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { tNoise: getNoise(), uTime: glowTime, uDim: dawn.uDim },
      vertexColors: true,
      side: 2,
    });
    const made = new Mesh(vizagShape(nodes, 'headland'), material);
    made.frustumCulled = false;
    // Like the sky, it also shows in reflections when graphics are light.
    made.layers.enable(GLOW_LAYER);
    return made;
  }, [nodes]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} dispose={null} />;
}
