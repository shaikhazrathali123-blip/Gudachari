'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, type DirectionalLight, Fog, type HemisphereLight, Mesh, type Object3D, PMREMGenerator, type PerspectiveCamera, type PointLight, Scene, ShaderMaterial, SphereGeometry, type SpotLight } from 'three';
import { damp } from '../core/cameraRig';
import { focus } from '../core/focus';
import { readout } from '../core/readout';
import { GLOW_LAYER, glowTime, pulseAt } from './Glows';
import { NOISE, getNoise } from './noise';
import { LAMPS, POLICE_CARS, WORK_LIGHT } from './pier9';

const FOG = new Color('#4a5866');
const FOCUS_FOG = new Color('#0d141b');
const SUN = 0.85;
const AMBIENT = 1.05;
const LAMP = 34;
const FLOOD = 90;
const POLICE = 26;

const FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform float uTime;
  uniform float uDim;
  ${NOISE}
  void main() {
    vec3 d = normalize(vDir);
    float up = max(0.0, d.y);
    vec3 sky = mix(vec3(0.068, 0.098, 0.133), vec3(0.018, 0.028, 0.044), pow(up, 0.55));
    // First light in the east, low under the cloud.
    float east = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(0.55, 0.0, -0.84)))), 5.0);
    vec3 glow = vec3(0.62, 0.27, 0.12) * exp(-up * 13.0) + vec3(0.17, 0.15, 0.17) * exp(-up * 4.0);
    sky += glow * east;
    vec2 p = d.xz / (up + 0.13);
    float cloud = fbm(p * 1.1 + vec2(uTime * 0.012, uTime * 0.005));
    float dark = smoothstep(0.32, 0.72, cloud);
    sky *= mix(1.25, 0.5, dark * smoothstep(0.0, 0.12, up));
    sky += vec3(0.1, 0.05, 0.03) * east * smoothstep(0.55, 0.38, cloud) * exp(-up * 5.0);
    gl_FragColor = vec4(sky * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Rainy dawn over the bay: the sky, fog, and every light that shines on things. */
export function DawnSky({ light }: { light: boolean }) {
  const { gl, scene, camera } = useThree();
  const sun = useRef<DirectionalLight>(null);
  const ambient = useRef<HemisphereLight>(null);
  const lamps = useRef<(PointLight | null)[]>([]);
  const police = useRef<(PointLight | null)[]>([]);
  const flood = useRef<SpotLight>(null);
  const floodAim = useRef<Object3D>(null);

  const dome = useMemo(() => {
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { tNoise: getNoise(), uTime: { value: 0 }, uDim: { value: 1 } },
      // Always at the furthest depth. Otherwise the slanted clipping used for reflections cuts part of the sky away.
      vertexShader:
        'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: FRAGMENT,
    });
    const mesh = new Mesh(new SphereGeometry(500, 32, 20), material);
    mesh.frustumCulled = false;
    // After the solid things, so hidden sky costs nothing.
    mesh.renderOrder = 10;
    mesh.layers.enable(GLOW_LAYER);
    return { mesh, material };
  }, []);

  useEffect(() => {
    const lens = camera as PerspectiveCamera;
    const far = lens.far;
    lens.far = 700;
    lens.updateProjectionMatrix();
    scene.fog = new Fog(FOG.clone(), 12, 260);
    // Shiny things reflect this sky.
    const room = new Scene();
    const copy = new Mesh(dome.mesh.geometry, dome.material);
    room.add(copy);
    const maker = new PMREMGenerator(gl);
    const sky = maker.fromScene(room, 0, 0.1, 1000);
    maker.dispose();
    scene.environment = sky.texture;
    scene.environmentIntensity = 1.1;
    flood.current!.target = floodAim.current!;
    return () => {
      lens.far = far;
      lens.updateProjectionMatrix();
      scene.fog = null;
      scene.environment = null;
      scene.environmentIntensity = 1;
      sky.dispose();
    };
  }, [gl, scene, camera, dome]);

  useFrame((_, dt) => {
    focus.amount = damp(focus.amount, focus.held ? 1 : 0, 9, dt);
    const a = focus.amount;
    glowTime.value = (glowTime.value + dt) % 1400;
    dome.material.uniforms.uTime!.value = glowTime.value;
    dome.material.uniforms.uDim!.value = 1 - 0.75 * a;
    dome.mesh.position.set(camera.position.x, 0, camera.position.z);
    sun.current!.intensity = SUN * (1 - 0.85 * a);
    ambient.current!.intensity = AMBIENT * (1 - 0.6 * a);
    scene.environmentIntensity = 1.1 * (1 - 0.6 * a);
    scene.fog?.color.lerpColors(FOG, FOCUS_FOG, a);
    // Shadows cover the area around Rhea. Moving in steps keeps their edges still.
    const x = Math.round(readout.x / 4) * 4;
    const z = Math.round(readout.z / 4) * 4;
    sun.current!.position.set(x + 22, 30, z - 26);
    sun.current!.target.position.set(x, 0, z);
    sun.current!.target.updateMatrixWorld();
    for (const lamp of lamps.current) if (lamp) lamp.intensity = LAMP * (1 - 0.7 * a);
    flood.current!.intensity = FLOOD * (1 - 0.7 * a);
    police.current.forEach((p, i) => {
      if (p) p.intensity = POLICE * pulseAt(glowTime.value, i % 2 ? -1 : 1) * (1 - 0.7 * a);
    });
  });

  // Only the lamps in the yard and on the pier light real shapes. The rest are glows, which cost nothing.
  const lit = light ? LAMPS.slice(12, 13) : LAMPS.slice(12);
  const shadow = light ? 1024 : 2048;
  return (
    <>
      <primitive object={dome.mesh} />
      <hemisphereLight ref={ambient} args={['#8ca3bb', '#2b2a2b', AMBIENT]} />
      <directionalLight
        key={shadow}
        ref={sun}
        color="#a9bcd6"
        castShadow
        shadow-mapSize={[shadow, shadow]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-camera-far={90}
      />
      {lit.map((l, i) => (
        <pointLight
          key={`${light}-${i}`}
          ref={(p) => void (lamps.current[i] = p)}
          position={[l.x - Math.sin(l.yaw) * 1.8, 6.7, l.z - Math.cos(l.yaw) * 1.8]}
          color="#ffb566"
          distance={26}
          decay={1.5}
        />
      ))}
      <spotLight ref={flood} position={[WORK_LIGHT.x, 1.95, WORK_LIGHT.z]} color="#e8f0ff" angle={0.95} penumbra={0.8} distance={22} decay={1.5} />
      <object3D ref={floodAim} position={[1.2, 0, -35.5]} />
      {(light ? POLICE_CARS.slice(0, 1) : POLICE_CARS).map((c, i) => (
        <pointLight key={i} ref={(p) => void (police.current[i] = p)} position={[c.x, 2.3, c.z]} color="#2f63ff" distance={22} decay={1.4} />
      ))}
    </>
  );
}
