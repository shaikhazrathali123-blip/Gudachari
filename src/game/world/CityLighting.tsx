'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, type DirectionalLight, Fog, type HemisphereLight, type PerspectiveCamera, ShaderMaterial, Vector3 } from 'three';
import { damp } from '../core/cameraRig';
import { focus } from '../core/focus';
import { readout } from '../core/readout';
import { LANDMARKS, LAMPS, TUNNEL_LIGHTS } from './city';
import { LAMP_REACH, MOON, MOON_REACH, cityUniforms, shadowCentre } from './cityMeshes';
import { type GlowPoint, Glows, glowTime } from './Glows';
import { weather } from './weather';

const SKY = new Color('#2b3947');
const FOCUS_SKY = new Color('#0b1118');
const TUNNEL_SKY = new Color('#0a0e10');
const MOONLIGHT = 1.3;
const AMBIENT = 1.9;
/** Far enough to see from one corner of the city to the other. */
const VIEW = 1300;
const MOON_AWAY = 150;

const LIGHTS: GlowPoint[] = [
  ...LAMPS.map((l) => ({ at: [l.x + l.dx * LAMP_REACH, l.y + 6.85, l.z + l.dz * LAMP_REACH] as const, size: 3.2, colour: '#ffb15c' })),
  ...TUNNEL_LIGHTS.map((at) => ({ at, size: 1.8, colour: '#d8ffe6' })),
];

const BEACON_VERTEX = /* glsl */ `
  attribute vec3 tint;
  uniform float uScale;
  varying vec3 vTint;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float d = length(view.xyz);
    vTint = tint * exp(-d * 0.0008);
    // Moved towards the eye, out of the tower that carries it. This does not change where it appears.
    gl_Position = projectionMatrix * vec4(view.xyz * max(0.2, 1.0 - 14.0 / d), 1.0);
    gl_PointSize = clamp(16.0 * uScale / max(0.1, -view.z), 14.0, 300.0);
  }
`;
const BEACON_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec3 vTint;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(0.0, 1.0 - r), 2.4) * 0.8 + (1.0 - smoothstep(0.0, 0.3, r)) * 0.9;
    gl_FragColor = vec4(vTint * glow * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The coloured lights on the landmarks, which shine through the rain from across the city. One draw call. */
function Beacons() {
  const { shape, material } = useMemo(() => {
    const c = new Color();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(LANDMARKS.flatMap((l) => [l.x, l.light.y, l.z])), 3));
    g.setAttribute('tint', new BufferAttribute(new Float32Array(LANDMARKS.flatMap((l) => c.set(l.light.colour).toArray())), 3));
    return {
      shape: g,
      material: new ShaderMaterial({
        vertexShader: BEACON_VERTEX,
        fragmentShader: BEACON_FRAGMENT,
        uniforms: { uScale: { value: 800 }, uDim: { value: 1 } },
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      shape.dispose();
      material.dispose();
    },
    [shape, material],
  );
  useFrame(({ gl, camera }) => {
    material.uniforms.uScale!.value = (gl.domElement.height / 2) * camera.projectionMatrix.elements[5]!;
    material.uniforms.uDim!.value = 1 - 0.6 * focus.amount;
  });
  return <points geometry={shape} material={material} frustumCulled={false} dispose={null} />;
}

/** A wet night over the city. One moon with shadows and soft light from the sky. All lamps are glows. */
export function CityLighting({ light }: { light: boolean }) {
  const { scene, camera } = useThree();
  const moon = useRef<DirectionalLight>(null);
  const ambient = useRef<HemisphereLight>(null);
  const centre = useMemo(() => new Vector3(), []);
  const dots = light ? 1024 : 2048;

  useEffect(() => {
    const lens = camera as PerspectiveCamera;
    const { far } = lens;
    lens.far = VIEW;
    lens.updateProjectionMatrix();
    scene.background = SKY.clone();
    scene.fog = new Fog(SKY.clone(), 30, 480);
    return () => {
      lens.far = far;
      lens.updateProjectionMatrix();
      scene.background = null;
      scene.fog = null;
      cityUniforms.uLamps.value = 1;
    };
  }, [scene, camera]);

  // After the player, so shadows are centred on where she is now.
  useFrame((_, dt) => {
    focus.amount = damp(focus.amount, focus.held ? 1 : 0, 9, dt);
    glowTime.value = (glowTime.value + dt) % 1400;
    const a = focus.amount;
    // 0 in the street and 1 on the tunnel floor.
    const under = Math.min(1, Math.max(0, (-readout.y - 1) / 5));
    moon.current!.intensity = MOONLIGHT * (1 - 0.85 * a) * (1 - under);
    ambient.current!.intensity = AMBIENT * (1 - 0.6 * a) * (1 - 0.35 * under);
    cityUniforms.uLamps.value = 1 - 0.7 * a;
    const { fog, background } = scene;
    if (fog instanceof Fog) {
      fog.color.lerpColors(SKY, TUNNEL_SKY, under).lerp(FOCUS_SKY, a);
      fog.far = 620 - 180 * weather.rain;
      if (background instanceof Color) background.copy(fog.color);
    }
    shadowCentre(readout.x, readout.y, readout.z, dots, centre);
    const m = moon.current!;
    m.target.position.copy(centre);
    m.target.updateMatrixWorld();
    m.position.copy(centre).addScaledVector(MOON, MOON_AWAY);
  });

  return (
    <>
      <hemisphereLight ref={ambient} args={['#9db4cc', '#45433f', AMBIENT]} />
      <directionalLight
        // A new size needs a new shadow map, so the light is made again.
        key={dots}
        ref={moon}
        color="#b9cbe6"
        intensity={MOONLIGHT}
        castShadow
        shadow-mapSize={[dots, dots]}
        shadow-bias={-0.0005}
        shadow-normalBias={light ? 0.14 : 0.07}
        shadow-camera-left={-MOON_REACH}
        shadow-camera-right={MOON_REACH}
        shadow-camera-top={MOON_REACH}
        shadow-camera-bottom={-MOON_REACH}
        shadow-camera-near={1}
        shadow-camera-far={300}
      />
      <Glows points={LIGHTS} />
      <Beacons />
    </>
  );
}
