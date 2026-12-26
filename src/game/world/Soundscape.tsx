'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { InputManager } from '../core/input';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { crash, footstep, hush, startAmbience } from '../core/sound';
import { isLive, useGame } from '../core/store';
import type { Level } from './levels';
import { weather } from './weather';

const UPDATE_SECONDS = 0.08;
/** Smaller knocks than this are not heard as a crash. */
const KNOCK = 0.004;

/** Feeds the game's state to the sound engine, and plays footsteps. */
export function Soundscape({ level, input }: { level: Level; input: InputManager }) {
  const ambience = useRef<ReturnType<typeof startAmbience>>(null);
  const clock = useRef({ wait: 0, steps: 0, car: '', damage: 0 });
  const now = useRef({ rain: 0, sea: 0, city: 0, inCar: false, carSpeed: 0, throttle: 0, skid: 0, paused: false });

  useEffect(() => {
    ambience.current = startAmbience();
    return () => ambience.current?.stop();
  }, []);

  useFrame((_, dt) => {
    const c = clock.current;
    const { driving, phase } = useGame.getState();
    if (readout.steps !== c.steps) {
      c.steps = readout.steps;
      if (isLive() && !driving && readout.grounded && readout.speed > 0.4 && !readout.crouching) {
        footstep(readout.speed, level.id === 'pier-9' && readout.z < 0 ? 'wood' : 'road');
      }
    }
    const { car } = session;
    if (car) {
      const knock = car.damage - c.damage;
      if (driving && isLive() && c.car === car.id && knock > KNOCK) crash(knock * 6);
      c.car = car.id;
      c.damage = car.damage;
    }
    c.wait -= dt;
    if (c.wait > 0) return;
    c.wait = UPDATE_SECONDS;
    const s = now.current;
    const outdoors = level.id !== 'test-area';
    s.rain = outdoors ? weather.rain * (readout.y < -3 ? 0.15 : 1) : 0;
    s.sea = outdoors ? Math.min(1, Math.max(0.08, 1 - (readout.z - 2) / 45)) : 0;
    // The city hums across the water, louder among the streets and hardly there in the tunnels.
    s.city = outdoors ? (1 - 0.6 * s.sea) * (readout.y < -3 ? 0.1 : 1) : 0;
    // The menu belongs to every case, so the weather of the last one is not heard there.
    if (hush.on || phase === 'ready') s.rain = s.sea = s.city = 0;
    s.inCar = driving && phase !== 'ready' && !hush.on;
    s.carSpeed = session.car?.speed ?? 0;
    s.throttle = isLive() ? input.car.throttle : 0;
    s.skid = s.inCar && isLive() && input.car.handbrake ? Math.min(1, Math.max(0, Math.abs(s.carSpeed) - 3) / 9) : 0;
    s.paused = phase === 'paused';
    ambience.current?.set(s);
  });
  return null;
}
