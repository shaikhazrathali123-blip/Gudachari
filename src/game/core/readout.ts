/** Live numbers for the debug panel. A plain object, because it changes every frame and must not re-render React. */
export const readout = {
  x: 0,
  y: 0,
  z: 0,
  speed: 0,
  /** Direction faced by the camera, in radians. 0 is north. */
  yaw: 0,
  /** Damage to the vehicle being driven, from 0 to 1. */
  damage: 0,
  grounded: false,
  crouching: false,
  /** Goes up each time one of Riya's heels lands. */
  steps: 0,
  fps: 0,
  worstMs: 0,
  width: 0,
  height: 0,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
};
