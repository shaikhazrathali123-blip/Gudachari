import { Vector3, Vector4 } from 'three';
import { LAMPS, POLICE_CARS, WORK_LIGHT } from './pier9';

/** Values shared by everything the dawn sky and the harbour lamps shine on: sky, sea, rain and mist. */

/** Where the bulb of each street lamp hangs. */
export const LAMP_HEADS: readonly Vector3[] = LAMPS.map((l) => new Vector3(l.x - Math.sin(l.yaw) * 1.8, 6.9, l.z - Math.cos(l.yaw) * 1.8));

export const dawn = {
  /** 1 in normal view, darker in focus mode. */
  uDim: { value: 1 },
  uLamps: { value: [...LAMP_HEADS] },
  uFlood: { value: new Vector3(WORK_LIGHT.x, 1.9, WORK_LIGHT.z) },
  /** Place of each police light, and how bright it is now. */
  uPolice: { value: POLICE_CARS.map((c) => new Vector4(c.x, 1.9, c.z, 0)) },
};

/** How much lies low over the ground. Storm turns it on, and CinematicCamera draws it. */
export const mist = { amount: 0 };

/** Colours of the sky without clouds. `h` is a flat direction of length 1, and `up` the height of the view. */
export const DAWN_GLSL = /* glsl */ `
  const vec2 DAWN = vec2(0.5478, -0.8366);
  float dawnSide(vec2 h) {
    float d = max(0.0, dot(h, DAWN));
    float d2 = d * d;
    return d2 * d2 * d;
  }
  vec3 dawnSky(float up, float east) {
    vec3 sky = mix(vec3(0.068, 0.098, 0.133), vec3(0.018, 0.028, 0.044), pow(up, 0.55));
    return sky + (vec3(0.62, 0.27, 0.12) * exp(-up * 13.0) + vec3(0.17, 0.15, 0.17) * exp(-up * 4.0)) * east;
  }
`;

/** Light that falls on small things in the air, such as rain. Needs uLamps, uFlood and uPolice. */
export const LAMP_LIGHT = /* glsl */ `
  uniform vec3 uLamps[${LAMPS.length}];
  uniform vec3 uFlood;
  uniform vec4 uPolice[${POLICE_CARS.length}];
  vec3 lampLight(vec3 p) {
    float warm = 0.0;
    for (int i = 0; i < ${LAMPS.length}; i++) {
      vec3 d = uLamps[i] - p;
      float q = dot(d, d) + 0.01;
      // Mostly downwards, because each lamp has a hood.
      warm += (0.08 + 0.92 * smoothstep(0.2, 0.8, d.y / sqrt(q))) * 14.0 / (4.0 + q);
    }
    vec3 f = uFlood - p;
    vec3 sum = vec3(1.0, 0.5, 0.18) * warm + vec3(0.8, 0.9, 1.0) * 5.0 / (1.5 + dot(f, f));
    for (int i = 0; i < ${POLICE_CARS.length}; i++) {
      vec3 d = uPolice[i].xyz - p;
      sum += vec3(0.05, 0.15, 1.0) * uPolice[i].w * 9.0 / (2.0 + dot(d, d));
    }
    return sum;
  }
`;
