'use client';

import { useMemo } from 'react';
import { CylinderGeometry } from 'three';
import { type Draw, paper, useDrawing } from './drawing';
import { Painted, block, painted } from './harbourClues';
import { Parts } from './parts';
import { GAUGE_HOUSE, TIDE_STAFFS } from './pier9';
import { weathered } from './weathered';

/** Objects made for The Ninth Line. The marks on the wall and on the tide staffs follow the same rule: every fifth is longer. */

const isLong = (n: number) => n % 5 === 0;

// ---------------------------------------------------------------- the nine lines

const YELLOW = [226, 178, 34] as const;
/** Metres. The picture is this big on the wall. */
export const LINES = { width: 0.86, height: 1.06, step: 0.11 } as const;
/** From the gauge house to the middle of the lines. */
const ON_DOOR = [-0.04, 1.17, 0.283] as const;
export const LINES_PLACE = [GAUGE_HOUSE.x + ON_DOOR[0], ON_DOOR[1], GAUGE_HOUSE.z + ON_DOOR[2]] as const;

const drawLines: Draw = (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  let s = 11;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let n = 1; n <= 9; n++) {
    const y = h * (0.06 + (n - 1) * LINES.step);
    const long = w * (isLong(n) ? 0.92 : 0.56);
    // Wax on rough paint: thousands of small grains, thicker in the middle of the stroke.
    for (let i = 0; i < long * 11; i++) {
      const off = (random() + random() - 1) * 13;
      ctx.fillStyle = `rgba(${YELLOW[0]},${YELLOW[1] + random() * 18},${YELLOW[2]},${0.35 + random() * 0.6})`;
      ctx.fillRect(w * 0.04 + random() * long, y + off + Math.sin(n * 3 + i * 0.0004) * 1.5, 2 + random() * 3, 1.5 + random() * 2);
    }
  }
};

function Marks({ z }: { z: number }) {
  const map = useDrawing(drawLines, 640, 790);
  return (
    <mesh position-z={z}>
      <planeGeometry args={[LINES.width, LINES.height]} />
      <meshStandardMaterial map={map} transparent roughness={0.5} emissive="#e2b222" emissiveMap={map} emissiveIntensity={0.06} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

const pictures = new Map<string, string>();
/** A drawing as a picture for the page. Drawn once. */
function picture(key: string, w: number, h: number, draw: Draw): string {
  let url = pictures.get(key);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d')!, w, h);
    pictures.set(key, (url = canvas.toDataURL()));
  }
  return url;
}

/** Riya's photograph of the nine lines. Without the door it is see-through, to hold in front of something. */
export const linesPicture = (door: boolean): string =>
  picture(`lines ${door}`, 640, 790, (ctx, w, h) => {
    const lit = ctx.createRadialGradient(w * 0.45, h * 0.4, 0, w / 2, h / 2, h * 0.75);
    lit.addColorStop(0, '#7d9195');
    lit.addColorStop(1, '#2c383b');
    drawLines(ctx, w, h);
    if (!door) return;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = lit;
    ctx.fillRect(0, 0, w, h);
  });

/** The tide staff on the harbour wall, `high` gaps high and `wide` gaps wide, close enough to measure. */
export const staffCloseUp = (high: number, wide: number): string =>
  picture(`staff ${high} ${wide}`, Math.round(60 * wide), 60 * high, (ctx, w, h) => {
    paper(ctx, w, h, '#dfe2dc');
    for (let n = 1; n < high; n++) {
      ctx.fillStyle = '#14181a';
      // As long as the lines in the photograph when both are the same size.
      const long = (LINES.width / LINES.height / LINES.step) * (isLong(n) ? 0.92 : 0.56) * 60;
      ctx.fillRect(w * 0.05, h - n * 60 - 8, long, 16);
    }
    for (let i = 0; i < 420; i++) {
      const t = ((i * 71) % 97) / 97;
      ctx.fillStyle = `rgba(70,84,58,${0.16 * (1 - t)})`;
      ctx.fillRect((i * 53) % w, h * (1 - t * t * 0.6), 3 + (i % 11), 2 + (i % 7));
    }
  });

const makeDoor = () => painted([[block(0.98, 1.16, 0.03, 0, 0, -0.016), '#64777a'], [block(0.03, 0.12, 0.03, 0.45, 0, 0.012), '#2b3133']]);

/** The door of the gauge box, for a closer look. */
export function NineLines() {
  return (
    <group>
      <Painted make={makeDoor} roughness={0.55} />
      <Marks z={0.001} />
    </group>
  );
}

const metal = () => weathered('metal', { vertexColors: true, roughness: 0.5, metalness: 0.2 });

/** The housing of the tide gauge, as big as a wardrobe. Its south side is the wall with the nine lines. */
export function GaugeHouse() {
  const [shape, material] = useMemo(() => {
    const p = new Parts();
    p.box([1.44, 1.9, 0.54], [0, 1.02, 0], '#64777a');
    p.box([1.5, 0.1, 0.6], [0, 0.05, 0], '#3c4447');
    p.box([1.6, 0.05, 0.72], [0, 2.02, 0.01], '#4a5a5e', [0.06, 0, 0]);
    // The door's edges, hinges and handle.
    for (const x of [-0.52, 0.52]) p.box([0.025, 1.72, 0.012], [x, 1.03, 0.274], '#46565a');
    for (const y of [0.17, 1.89]) p.box([1.06, 0.025, 0.012], [0, y, 0.274], '#46565a');
    for (const y of [0.45, 1.6]) p.box([0.05, 0.12, 0.03], [-0.55, y, 0.28], '#2b3133');
    p.bar([0.47, 0.96, 0.3], [0.47, 1.12, 0.3], 0.012, '#c2c6c4');
    // A plate, and the pipe that the float's rope runs through.
    p.box([0.36, 0.1, 0.006], [0, 1.82, 0.274], '#d2d5cd');
    p.bar([0.6, 1.75, -0.2], [1.5, 1.3, -1.45], 0.02, '#4c5357');
    return [p.join(), metal()] as const;
  }, []);
  return (
    <group>
      <mesh geometry={shape} material={material} castShadow receiveShadow />
      <group position={[ON_DOOR[0], ON_DOOR[1], 0]}>
        <Marks z={ON_DOOR[2]} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------- the winch

const ROPE_WET = '#4a4231';
const ROPE_DRY = '#94835f';

function drum(p: Parts, y: number) {
  p.add(new CylinderGeometry(0.075, 0.075, 0.24, 20).rotateZ(Math.PI / 2).translate(0, y, 0), '#5d666a');
  for (const x of [-0.13, 0.13]) p.add(new CylinderGeometry(0.15, 0.15, 0.016, 26).rotateZ(Math.PI / 2).translate(x, y, 0), '#49767c');
  // Rope on the drum: dark where the sea has reached it.
  for (let i = 0; i < 11; i++) p.ring(0.092, 0.011, [-0.11 + i * 0.022, y, 0], i < 2 ? ROPE_DRY : ROPE_WET, [0, Math.PI / 2, 0], 6, 20);
  p.bar([0.14, y, 0], [0.22, y, 0], 0.014, '#8d9498');
  p.box([0.02, 0.24, 0.03], [0.225, y + 0.1, 0], '#8d9498');
  p.bar([0.23, y + 0.2, 0], [0.31, y + 0.2, 0], 0.016, '#1f2426');
}

/** The head of the winch, for a closer look. Its lock is at the back. */
export function Winch() {
  const [shape, material] = useMemo(() => {
    const p = new Parts();
    drum(p, 0);
    p.box([0.34, 0.03, 0.3], [0, -0.17, 0], '#3c4447');
    // The cover, swung open, with its lock.
    p.box([0.34, 0.3, 0.014], [0, 0.01, -0.17], '#64777a');
    p.add(new CylinderGeometry(0.034, 0.034, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0.02, -0.18), '#b7a24c');
    p.box([0.007, 0.03, 0.004], [0, 0.015, -0.191], '#15181a');
    p.add(new CylinderGeometry(0.007, 0.007, 0.004, 10).rotateX(Math.PI / 2).translate(0, 0.03, -0.191), '#15181a');
    return [p.join(), metal()] as const;
  }, []);
  return <mesh geometry={shape} material={material} castShadow />;
}

export function WinchStand() {
  const [shape, material] = useMemo(() => {
    const p = new Parts();
    p.box([0.36, 0.05, 0.36], [0, 0.03, 0], '#3c4447');
    p.box([0.12, 0.72, 0.12], [0, 0.4, 0], '#4a5a5e');
    p.box([0.34, 0.03, 0.3], [0, 0.77, 0], '#3c4447');
    drum(p, 0.94);
    p.box([0.34, 0.3, 0.014], [0, 0.92, -0.17], '#64777a', [-0.4, 0, 0]);
    // An arm over the rail, a wheel, and the rope down to the float.
    p.bar([-0.2, 0.05, -0.1], [-0.2, 1.85, -0.1], 0.032, '#4a5a5e');
    p.bar([-0.2, 1.82, -0.1], [-0.2, 1.95, -1.25], 0.028, '#4a5a5e');
    p.bar([-0.2, 1.25, -0.1], [-0.2, 1.88, -0.75], 0.018, '#4a5a5e');
    p.ring(0.06, 0.016, [-0.2, 1.88, -1.22], '#8d9498', [0, Math.PI / 2, 0], 8, 18);
    p.bar([0, 1.03, 0], [-0.2, 1.93, -1.16], 0.009, ROPE_WET, 5);
    p.bar([-0.2, 1.88, -1.28], [-0.2, -2.6, -1.28], 0.009, ROPE_WET, 5);
    return [p.join(), metal()] as const;
  }, []);
  return <mesh geometry={shape} material={material} castShadow />;
}

// ---------------------------------------------------------------- tide staffs

const STAFF = { width: 0.24, step: 0.11 } as const;

const staffPicture = (metres: number): Draw => (ctx, w, h) => {
  paper(ctx, w, h, '#e9ebe6');
  const step = (STAFF.step / metres) * h;
  // The same shape as the nine lines: from the left edge, evenly, with every fifth longer.
  for (let n = 1; n * step < h - 4; n++) {
    ctx.fillStyle = '#14181a';
    const y = h - n * step;
    ctx.fillRect(w * 0.05, y - step * 0.13, w * (isLong(n) ? 0.86 : 0.46), step * 0.26);
  }
  // Weed and rust, thicker towards the water.
  for (let i = 0; i < 260; i++) {
    const t = ((i * 71) % 97) / 97;
    ctx.fillStyle = `rgba(70,84,58,${0.12 * (1 - t)})`;
    ctx.fillRect((i * 53) % w, h * (1 - t * t * 0.5), 3 + (i % 9), 2 + (i % 5));
  }
};

function Staff({ metres }: { metres: number }) {
  const draw = useMemo(() => staffPicture(metres), [metres]);
  const map = useDrawing(draw, 160, Math.round(420 * metres));
  return (
    <>
      <mesh castShadow>
        <boxGeometry args={[STAFF.width + 0.02, metres + 0.02, 0.035]} />
        <meshStandardMaterial color="#c4c8c3" roughness={0.6} />
      </mesh>
      {[0, Math.PI].map((turn) => (
        <mesh key={turn} rotation-y={turn} position-z={turn ? -0.0185 : 0.0185}>
          <planeGeometry args={[STAFF.width, metres]} />
          <meshStandardMaterial map={map} roughness={0.35} />
        </mesh>
      ))}
    </>
  );
}

export const TideStaffs = () =>
  TIDE_STAFFS.map((s, i) => (
    <group key={i} position={[s.x, (s.low + s.high) / 2, s.z]} rotation-y={s.yaw}>
      <Staff metres={s.high - s.low} />
    </group>
  ));

// ---------------------------------------------------------------- small things

const makeRecorder = () =>
  painted([
    [block(0.05, 0.12, 0.018, 0, 0, 0), '#23282b'],
    [block(0.038, 0.028, 0.002, 0, 0.034, 0.0095), '#6f7f72'],
    [block(0.03, 0.03, 0.002, 0, -0.036, 0.0095), '#14171a'],
    [new CylinderGeometry(0.006, 0.006, 0.004, 16).rotateX(Math.PI / 2).translate(-0.012, 0, 0.0105), '#a8332a'],
    [new CylinderGeometry(0.006, 0.006, 0.004, 16).rotateX(Math.PI / 2).translate(0.012, 0, 0.0105), '#8d9498'],
    [block(0.012, 0.008, 0.008, -0.014, 0.063, 0), '#8d9498'],
    [block(0.012, 0.008, 0.008, 0.014, 0.063, 0), '#8d9498'],
  ]);
export const Recorder = () => <Painted make={makeRecorder} roughness={0.4} metalness={0.1} />;
