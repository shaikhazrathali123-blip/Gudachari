import type { Kit, P } from './dockKit';

/** Street lamps and bollards, built round their own middle. */

/** 7 metres high, as wide at the foot as its collider. The light hangs 1.8 m out to the north. */
export function streetLamp(k: Kit) {
  k.skin = 'metal';
  const POST = '#56605f';
  k.turned([[0.13, 0], [0.13, 0.035], [0.105, 0.05], [0.105, 0.95], [0.085, 1.02], [0.066, 1.08], [0.052, 4], [0.045, 6.3], [0.001, 6.32]], [0, 0, 0], POST, 9);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.box([0.03, 0.03, 0.03], [x * 0.083, 0.05, z * 0.083], '#8a5a3c');
  // Hatch for the fuse box, a band and the collar where the arm starts.
  k.box([0.1, 0.42, 0.02], [0, 0.55, 0.1], '#475150');
  k.box([0.02, 0.05, 0.012], [0.03, 0.55, 0.114], '#a3a8a5');
  k.turned([[0.075, 0], [0.075, 0.06]], [0, 2.35, 0], '#a3a8a5', 10);
  k.turned([[0.06, 0], [0.075, 0.03], [0.075, 0.16], [0.06, 0.19]], [0, 6.1, 0], POST, 10);
  // A curved arm and the lamp head.
  const arm: P[] = [[0, 6.25, 0], [0, 6.62, -0.07], [0, 6.86, -0.27], [0, 7, -0.6], [0, 7.05, -1], [0, 7.05, -1.5]];
  for (let i = 1; i < arm.length; i++) k.bar(arm[i - 1]!, arm[i]!, 0.034, POST, 6);
  k.box([0.17, 0.09, 0.34], [0, 7.05, -1.5], '#4a5453');
  k.box([0.29, 0.1, 0.62], [0, 7.05, -1.84], '#5f6968');
  k.box([0.19, 0.05, 0.46], [0, 7.12, -1.82], '#4a5453');
  k.with('glow', () => k.box([0.21, 0.035, 0.48], [0, 6.985, -1.82], '#ffd596'));
}

/** Cast iron, with a worn head where ropes have rubbed. */
export function bollard(k: Kit) {
  k.skin = 'metal';
  k.turned([[0.18, 0], [0.18, 0.035], [0.15, 0.055], [0.115, 0.1], [0.108, 0.3], [0.112, 0.48]], [0, 0, 0], '#33393b', 11);
  k.turned([[0.112, 0.48], [0.15, 0.53], [0.187, 0.57], [0.19, 0.64], [0.165, 0.69], [0.09, 0.725], [0.001, 0.735]], [0, 0, 0], '#8d7538', 12);
  k.turned([[0.114, 0], [0.118, 0.02], [0.118, 0.07], [0.114, 0.09]], [0, 0.16, 0], '#8f8c80', 11);
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI / 2);
    k.box([0.03, 0.025, 0.03], [Math.cos(a) * 0.155, 0.045, Math.sin(a) * 0.155], '#6d4128', [0, a, 0]);
  }
}
