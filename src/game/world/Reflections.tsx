'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { HalfFloatType, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { GLOW_LAYER } from './Glows';
import { wet } from './wet';

/** Things on this layer are drawn normally but never appear in reflections: the ground itself, rain and splashes. */
export const NO_REFLECTION = 1;

/**
 * Draws the scene again as seen from under the ground, for the wet surfaces to mirror. All ground is at
 * height 0, so one picture serves the road, the yard and the pier. Light graphics mirror only sky and lamps.
 */
export function Reflections({ light }: { light: boolean }) {
  const { gl, scene, camera, size } = useThree();
  const target = useMemo(() => new WebGLRenderTarget(16, 16, { type: HalfFloatType, samples: 0 }), [light]);
  const work = useMemo(
    () => ({
      camera: new PerspectiveCamera(),
      rotation: new Matrix4(),
      eye: new Vector3(),
      aim: new Vector3(),
      up: new Vector3(),
      plane: new Plane(),
      ground: new Vector3(0, 1, 0),
      origin: new Vector3(0, 0, 0),
      clip: new Vector4(),
      q: new Vector4(),
    }),
    [],
  );

  useEffect(() => {
    const scale = light ? 0.35 : 0.5;
    target.setSize(Math.max(64, Math.round(size.width * scale)), Math.max(64, Math.round(size.height * scale)));
  }, [target, size, light]);
  useEffect(() => {
    wet.tReflect.value = target.texture;
    return () => {
      wet.tReflect.value = null;
      target.dispose();
    };
  }, [target]);
  useEffect(() => {
    camera.layers.enable(NO_REFLECTION);
    camera.layers.enable(GLOW_LAYER);
    if (light) work.camera.layers.set(GLOW_LAYER);
    else {
      work.camera.layers.set(0);
      work.camera.layers.enable(GLOW_LAYER);
    }
  }, [camera, light, work]);

  // After the player has moved the camera, because this component is mounted later.
  useFrame((_, dt) => {
    wet.uTime.value += dt;
    const w = work;
    const v = w.camera;
    camera.updateMatrixWorld();
    w.eye.setFromMatrixPosition(camera.matrixWorld);
    if (w.eye.y < 0.05) return;
    w.rotation.extractRotation(camera.matrixWorld);
    w.aim.set(0, 0, -1).applyMatrix4(w.rotation).add(w.eye);
    w.up.set(0, 1, 0).applyMatrix4(w.rotation);
    v.position.set(w.eye.x, -w.eye.y, w.eye.z);
    v.up.set(w.up.x, -w.up.y, w.up.z);
    v.lookAt(w.aim.x, -w.aim.y, w.aim.z);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);

    wet.uReflect.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(v.projectionMatrix)
      .multiply(v.matrixWorldInverse);

    // Cut away everything below the ground, so the mirror never looks through the sea bed.
    w.plane.setFromNormalAndCoplanarPoint(w.ground, w.origin).applyMatrix4(v.matrixWorldInverse);
    const p = v.projectionMatrix.elements;
    w.clip.set(w.plane.normal.x, w.plane.normal.y, w.plane.normal.z, w.plane.constant);
    w.q.set((Math.sign(w.clip.x) + p[8]!) / p[0]!, (Math.sign(w.clip.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    w.clip.multiplyScalar(2 / w.clip.dot(w.q));
    p[2] = w.clip.x;
    p[6] = w.clip.y;
    p[10] = w.clip.z + 1;
    p[14] = w.clip.w;

    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, v);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = shadows;
  });
  return null;
}
