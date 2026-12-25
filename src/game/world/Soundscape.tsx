'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { InputManager } from '../core/input';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { footstep, startAmbience } from '../core/sound';
import { isLive, useGame } from '../core/store';
import type { Level } from './levels';
import { weather } from './weather';

const UPDATE_SECONDS = 0.08;
const STRIDE = 0.78;

/** Feeds the game's state to the sound engine, and plays footsteps. */
export function Soundscape({ level, input }: { level: Level; input: InputManager }) {
  const ambience = useRef<ReturnType<typeof startAmbience>>(null);
  const clock = useRef({ wait: 0, walked: 0 });
  const now = useRef({ rain: 0, sea: 0, inCar: false, carSpeed: 0, throttle: 0, paused: false });

  useEffect(() => {
    ambience.current = startAmbience();
    return () => ambience.current?.stop();
  }, []);

  useFrame((_, dt) => {
    const c = clock.current;
    const { driving, phase } = useGame.getState();
    if (isLive() && !driving && readout.grounded && readout.speed > 0.4) {
      c.walked += readout.speed * dt;
      if (c.walked > STRIDE * (1 + readout.speed * 0.12)) {
        c.walked = 0;
        if (!readout.crouching) footstep(readout.speed);
      }
    }
    c.wait -= dt;
    if (c.wait > 0) return;
    c.wait = UPDATE_SECONDS;
    const s = now.current;
    const outdoors = level.id !== 'test-area';
    s.rain = outdoors ? weather.rain * (readout.y < -3 ? 0.15 : 1) : 0;
    s.sea = outdoors ? Math.min(1, Math.max(0.08, 1 - (readout.z - 2) / 45)) : 0;
    s.inCar = driving && phase !== 'ready';
    s.carSpeed = session.car?.speed ?? 0;
    s.throttle = isLive() ? input.car.throttle : 0;
    s.paused = phase === 'paused';
    ambience.current?.set(s);
  });
  return null;
}
