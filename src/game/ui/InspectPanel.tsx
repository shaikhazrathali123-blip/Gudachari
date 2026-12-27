'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { type Group, Quaternion, Vector3 } from 'three';
import type { Clue } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { deadzone } from '../core/input';
import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { ASSETS } from '../world/assets';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

const RADIANS_PER_PIXEL = 0.009;
const ZOOM_PER_PIXEL = 0.006;
const KEY_TURN = 0.25;
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 2.4;
/** How squarely a hidden detail must face the camera, and for how long, before Riya notices it. */
const NOTICE_FACING = 0.55;
const NOTICE_SECONDS = 0.35;

interface View {
  /** Where the object is turning to. */
  goal: Quaternion;
  zoom: number;
}

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const step = new Quaternion();

function turn(view: View, yaw: number, pitch: number) {
  view.goal.premultiply(step.setFromAxisAngle(UP, yaw)).premultiply(step.setFromAxisAngle(RIGHT, pitch)).normalize();
}

/** Distance between the first two fingers. */
function spread(fingers: Map<number, { x: number; y: number }>): number {
  const [a, b] = [...fingers.values()];
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
}

export function InspectPanel({ clue, onClose }: { clue: Clue; onClose: () => void }) {
  const noticed = useCase((s) => s.state.details.includes(clue.id));
  const dispatch = useCase((s) => s.dispatch);
  const { say } = useSay();
  const [initial] = useState<View>(() => ({ goal: new Quaternion().setFromAxisAngle(UP, -0.35), zoom: 1 }));
  const view = useRef(initial);
  const touch = useGame((s) => s.touch);
  /** Every finger or mouse button now down on the object. One turns it, two zoom. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  usePadNavigation(onClose);

  const zoomBy = (amount: number) => {
    view.current.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.current.zoom + amount));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') turn(view.current, -KEY_TURN, 0);
      else if (e.code === 'ArrowRight') turn(view.current, KEY_TURN, 0);
      else if (e.code === 'ArrowUp') turn(view.current, 0, -KEY_TURN);
      else if (e.code === 'ArrowDown') turn(view.current, 0, KEY_TURN);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="overlay inspect" role="dialog" aria-modal="true" aria-label={`Inspecting ${clue.name}`}>
      <div
        className="stage"
        onPointerDown={(e) => {
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          // Touches already stay with the element they started on.
          if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const down = fingers.current;
          const finger = down.get(e.pointerId);
          if (!finger) return;
          const gap = spread(down);
          const dx = e.clientX - finger.x;
          const dy = e.clientY - finger.y;
          finger.x = e.clientX;
          finger.y = e.clientY;
          if (down.size === 1) turn(view.current, dx * RADIANS_PER_PIXEL, dy * RADIANS_PER_PIXEL);
          else zoomBy((spread(down) - gap) * ZOOM_PER_PIXEL);
        }}
        onPointerUp={(e) => fingers.current.delete(e.pointerId)}
        onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
        onWheel={(e) => zoomBy(-e.deltaY * 0.001)}
      >
        <Canvas dpr={[1, 1.5]} camera={{ fov: 35, position: [0, 0, 3], near: 0.1, far: 10 }}>
          <hemisphereLight args={['#dfe8f2', '#4a4038', 2]} />
          <directionalLight position={[2, 3, 4]} intensity={2.4} color="#fff0dc" />
          <Turntable clue={clue} view={view} onNotice={() => dispatch({ type: 'detail', clue: clue.id })} />
        </Canvas>
      </div>
      <div className="caption">
        <h2>{clue.name}</h2>
        <p>{say(clue.text)}</p>
        {noticed && clue.detail && <p className="found">{clue.detail.text}</p>}
        <div className="row">
          <button className="primary" autoFocus onClick={onClose}>
            Done
          </button>
          <button onClick={() => turn(view.current, Math.PI, 0)}>Turn over</button>
          <button onClick={() => zoomBy(0.35)}>Closer</button>
          <button onClick={() => zoomBy(-0.35)}>Further</button>
        </div>
        <p className="note">{touch ? 'Drag to turn, pinch to zoom.' : 'Drag to turn, scroll to zoom.'}</p>
      </div>
    </div>
  );
}

const facing = new Vector3();

function Turntable({ clue, view, onNotice }: { clue: Clue; view: RefObject<View>; onNotice: () => void }) {
  const group = useRef<Group>(null);
  const seen = useRef({ seconds: 0, told: false });
  const { Model, size } = ASSETS[clue.model]!;

  useFrame((_, dt) => {
    const g = group.current!;
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const stick = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (stick.x || stick.y) turn(view.current, stick.x * 3 * dt, stick.y * 3 * dt);
    }
    g.quaternion.slerp(view.current.goal, 1 - Math.exp(-12 * dt));
    g.scale.setScalar(damp(g.scale.x, (view.current.zoom * 1.15) / size, 10, dt));

    if (!clue.detail || clue.detail.puzzle || seen.current.told) return;
    facing.set(...clue.detail.facing).applyQuaternion(g.quaternion);
    seen.current.seconds = facing.z > NOTICE_FACING && view.current.zoom >= clue.detail.zoom ? seen.current.seconds + dt : 0;
    if (seen.current.seconds < NOTICE_SECONDS) return;
    seen.current.told = true;
    onNotice();
  });

  return (
    <group ref={group} scale={1.15 / size}>
      <Model />
    </group>
  );
}
