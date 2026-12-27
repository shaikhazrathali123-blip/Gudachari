'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, type DirectionalLight, Fog, type HemisphereLight, Mesh, type Object3D, PMREMGenerator, type PerspectiveCamera, type PointLight, Scene, ShaderMaterial, SphereGeometry, type SpotLight, Vector3 } from 'three';
import { damp } from '../core/cameraRig';
import { focus } from '../core/focus';
import { night } from '../core/night';
import { readout } from '../core/readout';
import { DAWN_GLSL, dawn } from './dawn';
import { LampCones } from './LampCones';
import { GLOW_LAYER, glowTime, pulseAt } from './Glows';
import { NOISE, getNoise } from './noise';
import { FLOOD_AIM, LAMPS, POLICE_CARS, WORK_LIGHT } from './pier9';

/** Rebuilding the night greys the world like Focus does, but the pier must stay easy to see. */
const NIGHT_FOCUS = 0.5;

const FOG = new Color('#4a5866');
const FOCUS_FOG = new Color('#0d141b');
const SUN = 0.85;
const AMBIENT = 1.05;
const LAMP = 34;
const FLOOD = 36;
const POLICE = 26;

/** Values for the clouds. */
const SKY = {
  /** How dark the thick parts of the clouds are, and how bright the thin parts. */
  thick: 0.42,
  thin: 1.35,
  /** The break in the clouds at the horizon. */
  break: 0.7,
  edges: 0.6,
  rain: 0.5,
  shore: 0.55,
};

/** Far lightning: one slow swell of light inside the clouds. It never flickers, so it is safe for people with photosensitive epilepsy. */
const LIGHTNING = { rise: 1.4, fall: 3.4, wait: 50, extra: 70, strength: 0.42 };

const FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform float uTime;
  uniform float uDim;
  uniform vec3 uBolt;
  ${NOISE}
  ${DAWN_GLSL}
  void main() {
    vec3 d = normalize(vDir);
    float up = max(0.0, d.y);
    vec2 h = normalize(d.xz + vec2(0.00001));
    float east = dawnSide(h);
    vec3 sky = dawnSky(up, east);

    // A slow high layer, and a lower one that moves faster. The third reading, nearer the dawn, finds the lit edges.
    vec2 p = d.xz / (up + 0.13);
    float high = fbm(p * 0.8 + uTime * vec2(0.006, 0.002));
    vec2 q = p * 1.7 + high * 1.2 + uTime * vec2(0.022, 0.009);
    float low = fbm(q);
    float ahead = fbm(q + DAWN * 0.5);
    float cover = smoothstep(0.0, 0.12, up);
    float thick = smoothstep(0.36, 0.62, high * 0.5 + low * 0.5);
    sky *= mix(${SKY.thin.toFixed(2)}, ${SKY.thick.toFixed(2)}, thick * cover);
    float side = max(0.0, dot(h, DAWN));
    float edge = clamp((low - ahead) * 2.8, 0.0, 1.0) * cover * ${SKY.edges.toFixed(2)};
    sky += edge * (vec3(0.34, 0.16, 0.08) * side * side * exp(-up * 3.0) + vec3(0.020, 0.026, 0.034) * exp(-up * 1.2));

    // The break in the clouds, with an uneven upper edge.
    float gap = smoothstep(0.008, 0.035, up) * (1.0 - smoothstep(0.05, 0.13, up + (low - 0.47) * 0.2)) * east;
    sky += gap * mix(vec3(1.0, 0.36, 0.12), vec3(1.0, 0.68, 0.36), gap) * (1.5 - low) * ${SKY.break.toFixed(2)};

    // Rain hanging under far clouds, leaning with the wind. The noise repeats exactly once round the horizon.
    float turn = atan(h.x, -h.y) * 5.09296;
    float veil = textureLod(tNoise, vec2(turn + up * 7.0 + uTime * 0.02, up * 2.0 + 7.0) / 32.0, 0.0).r;
    veil = smoothstep(0.44, 0.68, veil) * (1.0 - smoothstep(0.06, 0.3, up));
    sky = mix(sky, vec3(0.045, 0.062, 0.080), veil * ${SKY.rain.toFixed(2)} * (1.0 - east * 0.65));

    sky += vec3(0.20, 0.26, 0.40) * uBolt.z * exp((dot(h, uBolt.xy) - 1.0) * 9.0 - up * 3.0) * (0.25 + low);

    // Low hills and roofs of the far shore, fading into the mist at their feet.
    if (up < 0.06) {
      float far = smoothstep(-0.1, 0.5, -h.y);
      // Each roof is flat, on ground as high as the hill below it.
      float spot = floor(turn * 14.0) / 14.0;
      float hill = textureLod(tNoise, vec2(turn + 3.0, 0.5) / 32.0, 1.0).r;
      float ground = textureLod(tNoise, vec2(spot + 3.0, 0.5) / 32.0, 1.0).r;
      float block = textureLod(tNoise, vec2(spot * 8.54, 9.5) / 32.0, 0.0).r;
      float roof = 0.028 * smoothstep(0.36, 0.72, ground) + 0.015 * smoothstep(0.46, 0.7, block);
      float top = 0.004 + max(0.028 * smoothstep(0.36, 0.72, hill), roof) * far;
      float shore = (1.0 - smoothstep(top - 0.001, top + 0.001, up)) * smoothstep(0.0, 0.016, up);
      sky = mix(sky, vec3(0.022, 0.032, 0.042), shore * ${SKY.shore.toFixed(2)});
    }

    gl_FragColor = vec4(sky * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Eases from 0 to 1. */
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Rainy dawn over the bay: the sky, fog, and every light that shines on things. */
export function DawnSky({ light }: { light: boolean }) {
  const { gl, scene, camera } = useThree();
  const bolt = useRef({ wait: 25, age: 99 });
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
      uniforms: { tNoise: getNoise(), uTime: { value: 0 }, uDim: dawn.uDim, uBolt: { value: new Vector3() } },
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
    // Shiny things reflect this sky, at its normal brightness.
    dawn.uDim.value = 1;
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
      dome.mesh.geometry.dispose();
      dome.material.dispose();
    };
  }, [gl, scene, camera, dome]);

  useFrame((_, dt) => {
    focus.amount = damp(focus.amount, focus.held ? (night.on ? NIGHT_FOCUS : 1) : 0, 9, dt);
    const a = focus.amount;
    glowTime.value = (glowTime.value + dt) % 1400;
    dome.material.uniforms.uTime!.value = glowTime.value;
    dawn.uDim.value = 1 - 0.75 * a;
    const b = bolt.current;
    const flash = dome.material.uniforms.uBolt!.value as Vector3;
    b.age += dt;
    b.wait -= dt;
    if (b.wait <= 0) {
      b.wait = LIGHTNING.wait + Math.random() * LIGHTNING.extra;
      b.age = 0;
      const turn = (Math.random() - 0.5) * 2.4;
      flash.set(Math.sin(turn), -Math.cos(turn), 0);
    }
    flash.z = smooth(b.age / LIGHTNING.rise) * (1 - smooth((b.age - LIGHTNING.rise) / LIGHTNING.fall)) * LIGHTNING.strength;
    dome.mesh.position.set(camera.position.x, 0, camera.position.z);
    sun.current!.intensity = SUN * (1 - 0.85 * a);
    ambient.current!.intensity = AMBIENT * (1 - 0.6 * a);
    scene.environmentIntensity = 1.1 * (1 - 0.6 * a);
    scene.fog?.color.lerpColors(FOG, FOCUS_FOG, a);
    // Shadows cover the area around Riya. Moving in steps keeps their edges still.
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
    dawn.uPolice.value.forEach((p, i) => {
      p.w = pulseAt(glowTime.value, i % 2 ? -1 : 1);
    });
  });

  // Only the lamps in the yard and on the pier light real shapes. The rest are glows, which cost nothing.
  const lit = light ? LAMPS.slice(12, 13) : LAMPS.slice(12);
  const shadow = light ? 1024 : 2048;
  return (
    <>
      <primitive object={dome.mesh} />
      {!light && <LampCones />}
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
      <object3D ref={floodAim} position={FLOOD_AIM} />
      {(light ? POLICE_CARS.slice(0, 1) : POLICE_CARS).map((c, i) => (
        <pointLight key={i} ref={(p) => void (police.current[i] = p)} position={[c.x, 2.3, c.z]} color="#2f63ff" distance={22} decay={1.4} />
      ))}
    </>
  );
}
