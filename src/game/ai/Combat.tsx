'use client';

import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import { AdditiveBlending, type Sprite } from 'three';
import { failMission } from '../core/failure';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { CHEST, type Wall, decide, missionFailure, newCombat } from './combatRules';
import { cuffs, gunshot, shove } from '../core/sound';
import { life, makeNoise } from './life';

const FLASH_SECONDS = 0.06;
/** Slower than this, in metres a second, people can step aside. */
const KNOCK_SPEED = 4;

/** Anyone in front of a moving car driven by the player is knocked down. */
function runOver(): void {
  const { car } = session;
  if (!car || !useGame.getState().driving || Math.abs(car.speed) < KNOCK_SPEED) return;
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  for (const p of life.people.values()) {
    if (p.mood === 'down' || p.mood === 'arrested') continue;
    const dx = p.x - car.drawn.x;
    const dz = p.z - car.drawn.z;
    if (Math.abs(p.y - car.drawn.y) > 1.5 || Math.abs(dx * cos - dz * sin) > 1.1 || Math.abs(dx * sin + dz * cos) > 2.6) continue;
    p.hurt();
    // A second person, with patrol cars already after you, brings out everyone.
    life.report?.(useGame.getState().heat >= 2 ? 3 : 2, p.x, p.z);
  }
}

/** Shoving, arresting and the pistol. Keys and buttons reach it through life.act. */
export function Combat() {
  const { world, rapier } = useRapier();
  const flash = useRef<Sprite>(null);
  const flashLeft = useRef(0);

  useEffect(() => {
    const state = newCombat();
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const wall: Wall = (x, y, z, dx, dy, dz, max) => {
      Object.assign(ray.origin, { x, y, z });
      Object.assign(ray.dir, { x: dx, y: dy, z: dz });
      return world.castRay(ray, max, true, rapier.QueryFilterFlags.ONLY_FIXED)?.timeOfImpact ?? max;
    };

    const note = document.createElement('div');
    note.setAttribute('role', 'status');
    note.style.cssText =
      'position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:5;max-width:80%;padding:.4rem .9rem;border-radius:.4rem;' +
      'background:rgb(14 19 25 / .8);color:#eef1f4;text-align:center;pointer-events:none;visibility:hidden';
    document.body.append(note);
    let timer = 0;
    const show = (text: string) => {
      note.textContent = text;
      note.style.visibility = 'visible';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (note.style.visibility = 'hidden'), 1400);
    };

    const act: NonNullable<typeof life.act> = (action) => {
      const game = useGame.getState();
      if (!isLive() || game.driving) return;
      const r = decide(state, action, performance.now() / 1000, readout, life.people.values(), game.ammo, wall);
      const failure = missionFailure(action, r);
      if (r.note && !failure) show(r.note);
      if (!r.done) return;
      if (action === 'fire') {
        game.set({ ammo: r.ammo });
        makeNoise(readout.x, readout.y + CHEST, readout.z, r.noise);
        gunshot();
        flash.current?.position.set(readout.x - Math.sin(readout.yaw) * 0.7, readout.y + CHEST + 0.1, readout.z - Math.cos(readout.yaw) * 0.7);
        flashLeft.current = FLASH_SECONDS;
        r.target?.hurt();
      } else if (action === 'arrest') {
        cuffs();
        r.target?.arrest();
      } else {
        shove();
        r.target?.push(r.dx, r.dz);
      }
      if (failure) failMission(failure);
      else if (r.heat) life.report?.(r.heat, readout.x, readout.z);
    };
    life.act = act;
    return () => {
      if (life.act === act) life.act = null;
      window.clearTimeout(timer);
      note.remove();
    };
  }, [world, rapier]);

  useFrame((_, dt) => {
    if (isLive()) runOver();
    if (!flash.current) return;
    flash.current.visible = flashLeft.current > 0;
    flashLeft.current -= dt;
  });

  return (
    <sprite ref={flash} visible={false} scale={0.35}>
      <spriteMaterial color={[4, 2.6, 1]} blending={AdditiveBlending} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
