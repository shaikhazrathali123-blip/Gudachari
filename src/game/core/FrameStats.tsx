'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { readout } from './readout';
import { adjust, sharpest } from './resolution';
import { useGame } from './store';

const WINDOW_SECONDS = 0.5;

/** Measures frame rate over half a second, and the longest frame in that time. */
export function FrameStats() {
  const count = useRef({ frames: 0, time: 0, worst: 0, calls: 0, triangles: 0 });
  useFrame(({ gl }, dt) => {
    const c = count.current;
    // Adds up every pass in a frame: shadows, reflections and the picture itself.
    c.calls = gl.info.render.calls;
    c.triangles = gl.info.render.triangles;
    gl.info.autoReset = false;
    gl.info.reset();
    c.frames += 1;
    c.time += dt;
    c.worst = Math.max(c.worst, dt);
    if (c.time < WINDOW_SECONDS) return;
    readout.fps = c.frames / c.time;
    readout.worstMs = c.worst * 1000;
    readout.width = gl.domElement.width;
    readout.height = gl.domElement.height;
    readout.drawCalls = c.calls;
    readout.triangles = c.triangles;
    readout.geometries = gl.info.memory.geometries;
    readout.textures = gl.info.memory.textures;
    c.frames = c.time = c.worst = 0;
  });
  return null;
}

const CHECK_SECONDS = 1;

/** Draws fewer pixels when the computer cannot keep up, and more again when it can. */
export function AutoResolution({ min, max }: { min: number; max: number }) {
  // A new size clears the canvas. Done after this frame has been shown, the next one is drawn before anybody sees it empty.
  const setDpr = (dpr: number) => setTimeout(() => useGame.getState().set({ dpr }));
  const run = useRef({ frames: 0, time: 0, sharpness: sharpest() });
  const full = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio, max);
  useEffect(() => {
    const id = setDpr(full * run.current.sharpness.scale);
    return () => clearTimeout(id);
  }, [full]);
  useFrame((_, dt) => {
    const r = run.current;
    // A long gap means the tab was hidden or something loaded, not that drawing is slow.
    if (dt > 0.25) {
      r.frames = r.time = 0;
      return;
    }
    r.frames += 1;
    r.time += dt;
    if (r.time < CHECK_SECONDS) return;
    const { scale } = r.sharpness;
    r.sharpness = adjust(r.sharpness, r.frames / r.time, Math.min(1, min / full));
    r.frames = r.time = 0;
    if (Math.abs(r.sharpness.scale - scale) > 0.001) setDpr(full * r.sharpness.scale);
  });
  return null;
}

/** Runs the whole game at a fixed lower rate. Used for checking that play feels the same: /play?fps=30 */
export function FrameCap({ fps }: { fps: number }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    let id = 0;
    let last = 0;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (now - last < 1000 / fps - 1) return;
      last = now;
      advance(now / 1000);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [advance, fps]);
  return null;
}
