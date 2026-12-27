'use client';

import { useEffect, useRef, useState } from 'react';
import { Vector3 } from 'three';
import type { Clue } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { shot } from '../core/shot';
import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { LINES, LINES_PLACE, linesPicture } from '../world/ninthLine';
import { SceneHelp } from './Help';
import { useHandle } from './useHandle';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** The frame in the viewfinder: how much of the screen's height and width it may take, and its shape. */
const FRAME = { high: 0.62, wide: 0.88, shape: 0.92 } as const;
const RADIANS_PER_PIXEL = 0.0016;
const [NEAR, FAR] = [1.2, 2.9];
/** All nine lines must fill at least this much of the frame. */
const FILLS = 0.6;

const corner = new Vector3();

/** Riya's camera. The picture is only worth taking when all nine lines are in the frame. */
export function PhotoPanel({ clue, onClose }: { clue: Clue; onClose: () => void }) {
  const dispatch = useCase((s) => s.dispatch);
  const { say, lang } = useSay();
  const taken = useCase((s) => s.state.clues.includes(clue.id));
  const touch = useGame((s) => s.touch);
  const [fits, setFits] = useState(false);
  const aim = useRef({ yaw: 0.42, pitch: -0.1, away: 2.5 });
  usePadNavigation(onClose);

  useEffect(() => {
    if (taken) return;
    const [x, y, z] = LINES_PLACE;
    const now = { ...aim.current };
    shot.current = (camera, dt) => {
      for (const k of ['yaw', 'pitch', 'away'] as const) now[k] = damp(now[k], aim.current[k], 14, dt);
      camera.position.set(x, y + 0.12, z + now.away);
      camera.rotation.set(now.pitch, now.yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      const halfHigh = Math.min(FRAME.high, (FRAME.wide / FRAME.shape) * camera.aspect);
      const halfWide = (halfHigh * FRAME.shape) / camera.aspect;
      const ends = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => corner.set(x + (sx * LINES.width) / 2, y + (sy * LINES.height) / 2, z).project(camera).toArray()));
      const inside = ends.every(([px, py]) => Math.abs(px) < halfWide && Math.abs(py) < halfHigh);
      const high = Math.max(...ends.map((e) => e[1])) - Math.min(...ends.map((e) => e[1]));
      setFits(inside && high > halfHigh * 2 * FILLS);
    };
    return () => {
      shot.current = null;
    };
  }, [taken]);

  const move = (dx: number, dy: number) => {
    aim.current.yaw = Math.min(0.7, Math.max(-0.7, aim.current.yaw + dx * RADIANS_PER_PIXEL));
    aim.current.pitch = Math.min(0.5, Math.max(-0.6, aim.current.pitch + dy * RADIANS_PER_PIXEL));
  };
  const zoom = (amount: number) => {
    aim.current.away = Math.min(FAR, Math.max(NEAR, aim.current.away - amount * 1.5));
  };
  const handle = useHandle(move, zoom);

  if (taken) {
    return (
      <div className="overlay inspect" role="dialog" aria-modal="true" aria-label={clue.name}>
        <img className="print" src={linesPicture(true)} alt="A photograph of nine yellow lines on a door" />
        <p className="thought" lang={lang}>
          {clue.thought && say(clue.thought)}
        </p>
        <button key="done" className="primary" autoFocus onClick={onClose}>
          Done
        </button>
      </div>
    );
  }
  return (
    <div className="overlay finder" role="dialog" aria-modal="true" aria-label={`Photographing ${clue.name}`}>
      <div className="grip" {...handle} />
      <div className={fits ? 'frame fits' : 'frame'} style={{ height: `min(${FRAME.high * 100}vh, ${(FRAME.wide / FRAME.shape) * 100}vw)`, aspectRatio: FRAME.shape }} />
      <div className="caption">
        <SceneHelp scene="photo" step="frame" onDo={() => (aim.current = { yaw: 0, pitch: -0.05, away: 2 })} />
        <p className="note">{touch ? 'Drag to aim, pinch to move closer.' : 'Drag to aim, scroll to move closer.'} Get all nine lines in the frame.</p>
        <div className="row">
          <button className="primary" autoFocus aria-disabled={!fits} onClick={() => fits && dispatch({ type: 'collect', clue: clue.id })}>
            Take the picture
          </button>
          <button onClick={() => zoom(0.2)}>Closer</button>
          <button onClick={() => zoom(-0.2)}>Further</button>
          <button className="quiet" onClick={onClose}>
            Put the camera away
          </button>
        </div>
      </div>
    </div>
  );
}
