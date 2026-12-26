'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, Color, ConeGeometry, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { focus } from '../core/focus';
import { LAMP_HEADS } from './dawn';
import { glowTime } from './Glows';
import { NOISE, getNoise } from './noise';
import { FLOOD_AIM, WORK_LIGHT } from './pier9';
import { NO_REFLECTION } from './Reflections';

const LOOK = {
  strength: 0.15,
  lamp: '#ffae5c',
  flood: '#b9cbe6',
  /** Width of the light on the ground, in metres from the middle. */
  radius: 3.5,
  height: 6.8,
};

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vOut;
  varying vec3 vTint;
  varying float vDown;
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vOut = normalize(mat3(instanceMatrix) * normal);
    vTint = instanceColor;
    vDown = 1.0 - uv.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const FRAGMENT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vOut;
  varying vec3 vTint;
  varying float vDown;
  uniform float uTime;
  uniform float uDim;
  ${NOISE}
  void main() {
    vec3 eye = cameraPosition - vWorld;
    float away = length(eye);
    // The light is deepest through the middle of the cone, so its sides are soft.
    float deep = abs(dot(normalize(vOut), eye / away));
    float fall = 1.0 - vDown;
    float light = deep * deep * fall * sqrt(fall) * smoothstep(0.0, 0.05, vDown);
    light *= 0.55 + 0.9 * fbm(vec2((vWorld.x - vWorld.z) * 9.0, vWorld.y * 0.9 + uTime * 8.0));
    light *= smoothstep(0.4, 4.0, away) * exp(-away * 0.012);
    gl_FragColor = vec4(vTint * light * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Beams of light in the rain under every street lamp and in front of the work light. One draw call. */
export function LampCones() {
  const { mesh, material } = useMemo(() => {
    // The tip is at the bulb.
    const shape = new ConeGeometry(LOOK.radius, LOOK.height, 28, 1, true).translate(0, -LOOK.height / 2, 0);
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { tNoise: getNoise(), uTime: glowTime, uDim: { value: 1 } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: 2,
    });
    const mesh = new InstancedMesh(shape, material, LAMP_HEADS.length + 1);
    const matrix = new Matrix4();
    const colour = new Color(LOOK.lamp).multiplyScalar(LOOK.strength);
    LAMP_HEADS.forEach((p, i) => {
      mesh.setMatrixAt(i, matrix.makeTranslation(p));
      mesh.setColorAt(i, colour);
    });
    const from = new Vector3(WORK_LIGHT.x, 1.95, WORK_LIGHT.z);
    const aim = new Vector3(...FLOOD_AIM).sub(from).normalize();
    matrix.compose(from, new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), aim), new Vector3(1, 1, 1));
    mesh.setMatrixAt(LAMP_HEADS.length, matrix);
    mesh.setColorAt(LAMP_HEADS.length, colour.set(LOOK.flood).multiplyScalar(LOOK.strength));
    mesh.frustumCulled = false;
    mesh.layers.set(NO_REFLECTION);
    mesh.renderOrder = 11;
    return { mesh, material };
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
    [mesh, material],
  );
  useFrame(() => {
    material.uniforms.uDim!.value = 1 - 0.75 * focus.amount;
  });
  return <primitive object={mesh} />;
}
