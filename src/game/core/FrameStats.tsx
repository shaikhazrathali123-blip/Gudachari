'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { readout } from './readout';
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

const SLOW_FPS = 55;
const SMOOTH_FPS = 58;
const MIN_SHARPNESS = 0.55;
const CHECK_SECONDS = 1;
/** Seconds of smooth play before trying a sharper picture. Doubles each time that turns out to be too much. */
const PATIENCE = 12;

/** Draws fewer pixels when the computer cannot keep up, and more again when it can. */
export function AutoResolution({ max }: { max: number }) {
  const setDpr = (dpr: number) => useGame.getState().set({ dpr });
  const run = useRef({ frames: 0, time: 0, slow: 0, smooth: 0, patience: PATIENCE, scale: 1, raised: false });
  const full = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio, max);
  useEffect(() => setDpr(full * run.current.scale), [full]);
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
    const fps = r.frames / r.time;
    r.frames = r.time = 0;
    r.slow = fps < SLOW_FPS ? r.slow + 1 : 0;
    r.smooth = fps > SMOOTH_FPS ? r.smooth + 1 : 0;
    let next = r.scale;
    if (r.slow >= 2) {
      next = Math.max(MIN_SHARPNESS / full, r.scale * Math.max(0.75, Math.sqrt(fps / 60)));
      if (r.raised) r.patience *= 2;
      r.raised = false;
    } else if (r.smooth >= r.patience) {
      next = Math.min(1, r.scale * 1.12);
      r.raised = next > r.scale;
    }
    if (Math.abs(next - r.scale) < 0.01) return;
    r.scale = next;
    r.slow = r.smooth = 0;
    setDpr(full * next);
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
