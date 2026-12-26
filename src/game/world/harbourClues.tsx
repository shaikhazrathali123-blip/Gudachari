'use client';

import { useMemo } from 'react';
import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Draw, lines, paper, useDrawing } from './drawing';

/** The harbour's records, the watchman's things and what was taken from Ilan. */

const HAND = 'italic 30px Georgia, serif';
const INK = '#26356b';

/** One sheet with a picture on each side. */
export function Sheet({ front, back, size, pixels }: { front: Draw; back: Draw; size: [number, number]; pixels: [number, number] }) {
  const maps = [useDrawing(front, ...pixels), useDrawing(back, ...pixels)];
  return maps.map((map, i) => (
    <mesh key={i} rotation-y={i * Math.PI} position-z={i ? -0.0006 : 0.0006}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={map} roughness={0.75} />
    </mesh>
  ));
}

/** Joins plain shapes into one coloured mesh, so a whole object is a single draw call. */
export function painted(parts: [BufferGeometry, string][]): BufferGeometry {
  return mergeGeometries(
    parts.map(([g, colour]) => {
      const c = new Color(colour);
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
      return g;
    }),
  )!;
}
export const block = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);

export function Painted({ make, roughness = 0.5, metalness = 0 }: { make: () => BufferGeometry; roughness?: number; metalness?: number }) {
  const shape = useMemo(make, [make]);
  return (
    <mesh geometry={shape} castShadow>
      <meshStandardMaterial vertexColors roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

// ---------------------------------------------------------------- Mina's photograph

const drawPhoto: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#eceae2');
  const [x, y, s] = [26, 26, w - 52];
  const sky = ctx.createLinearGradient(0, y, 0, y + s);
  sky.addColorStop(0, '#0b1017');
  sky.addColorStop(0.55, '#1d2833');
  sky.addColorStop(0.56, '#0c141b');
  sky.addColorStop(1, '#05080b');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, s, s);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, s, s);
  ctx.clip();
  // The pier, running out from the right, on its posts.
  ctx.fillStyle = '#030506';
  ctx.beginPath();
  ctx.moveTo(x + s, y + s * 0.4);
  ctx.lineTo(x + s * 0.24, y + s * 0.54);
  ctx.lineTo(x + s * 0.24, y + s * 0.565);
  ctx.lineTo(x + s, y + s * 0.5);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    ctx.fillRect(x + s * (0.27 + 0.68 * t), y + s * (0.55 - 0.08 * t), 3 + 9 * t, s * (0.06 + 0.26 * t));
  }
  // Somebody's light, at the very end of it.
  const [lx, ly] = [x + s * 0.27, y + s * 0.515];
  const lamp = ctx.createRadialGradient(lx, ly, 0, lx, ly, s * 0.13);
  lamp.addColorStop(0, '#fff3c0');
  lamp.addColorStop(0.12, '#f5b53c');
  lamp.addColorStop(1, 'rgba(245,170,50,0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(x, y, s, s);
  // One boat, far out.
  ctx.fillStyle = '#04070a';
  ctx.fillRect(x + s * 0.09, y + s * 0.548, s * 0.06, 6);
  ctx.fillStyle = '#e9f2ff';
  ctx.fillRect(x + s * 0.12, y + s * 0.515, 4, 4);
  ctx.restore();
};
const drawPhotoBack: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#d9d6cc');
  ctx.fillStyle = '#4a4d52';
  ctx.font = 'italic 72px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('05:31', w / 2, h / 2);
};
export const MinaPhoto = () => <Sheet front={drawPhoto} back={drawPhotoBack} size={[0.088, 0.107]} pixels={[420, 510]} />;

// ---------------------------------------------------------------- the harbour's own records

function grid(ctx: CanvasRenderingContext2D, w: number, h: number, step: number) {
  ctx.fillStyle = 'rgba(60,110,100,0.35)';
  for (let x = 40; x < w - 20; x += step) ctx.fillRect(x, 50, 1.5, h - 110);
  for (let y = 50; y < h - 55; y += 30) ctx.fillRect(40, y, w - 60, 1.5);
}

/** The whole evening: up from low water at 17:37, turning at 23:50. */
const drawGauge: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#ece8d6');
  const [from, to] = [18, 26];
  const px = (hour: number) => 40 + ((hour - from) / (to - from)) * (w - 80);
  grid(ctx, w, h, (w - 80) / 8);
  ctx.fillStyle = '#2d3a36';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText('HARBOUR TIDE GAUGE, PIER 9', 40, 34);
  ctx.font = '20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let t = from; t <= to; t += 2) ctx.fillText(`${String(t % 24).padStart(2, '0')}:00`, px(t), h - 24);
  const top = 23 + 50 / 60;
  ctx.strokeStyle = '#7a1420';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let t = from; t <= to; t += 0.04) {
    const y = 235 - Math.cos(((t - top) / 6.2) * Math.PI) * 130 - (t > 23.33 && t < 23.6 ? 7 : 0);
    if (t === from) ctx.moveTo(px(t), y);
    else ctx.lineTo(px(t), y);
  }
  ctx.stroke();
  ctx.fillStyle = '#7a1420';
  ctx.fillRect(px(top) - 1, 82, 2, h - 142);
  ctx.font = '600 24px ui-monospace, Consolas, monospace';
  ctx.fillText('23:50', px(top), 76);
};
/** Two parts of the night on the fine scale: the flood, and fifteen minutes when the float did not move. */
const drawGaugeFine: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#e6e2cf');
  const part = (left: number, title: string, hours: string[], height: (minute: number) => number) => {
    const wide = w / 2 - 50;
    const px = (minute: number) => left + (minute / 40) * wide;
    ctx.fillStyle = 'rgba(60,110,100,0.35)';
    for (let i = 0; i <= 8; i++) ctx.fillRect(left + (i * wide) / 8, 60, 1.5, h - 120);
    for (let y = 60; y < h - 55; y += 30) ctx.fillRect(left, y, wide, 1.5);
    ctx.fillStyle = '#2d3a36';
    ctx.textAlign = 'left';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(title, left, 40);
    ctx.textAlign = 'center';
    ctx.font = '19px system-ui, sans-serif';
    hours.forEach((t, i) => ctx.fillText(t, px(5 + i * 15), h - 26));
    ctx.strokeStyle = '#7a1420';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let m = 0; m <= 40; m++) {
      if (m) ctx.lineTo(px(m), height(m));
      else ctx.moveTo(px(m), height(m));
    }
    ctx.stroke();
  };
  // From 23:00. The gate's water arrives at 23:20.
  part(30, 'FINE SCALE, 23:00', ['23:05', '23:20', '23:35'], (m) => {
    const flood = m < 20 ? 0 : 120 * Math.exp(-Math.max(0, m - 23) / 14) * Math.min(1, (m - 20) / 2);
    return 290 - m * 1.1 - flood + Math.sin(m * 1.9) * 3;
  });
  // From 04:00. The float is off the water from 04:05 to 04:20.
  part(w / 2 + 20, 'FINE SCALE, 04:00', ['04:05', '04:20', '04:35'], (m) => (m >= 5 && m <= 20 ? 214 : 200 + m * 2.4 + Math.sin(m * 1.9) * 4));
};
export const GaugeRoll = () => <Sheet front={drawGauge} back={drawGaugeFine} size={[0.3, 0.2]} pixels={[660, 440]} />;

const drawGate: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#e8e8e0');
  ctx.fillStyle = '#1f4d5c';
  ctx.fillRect(0, 0, w, 60);
  ctx.fillStyle = '#fff';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText('CITY OF PORT VERITY', 24, 40);
  ctx.fillStyle = '#1c2024';
  ctx.font = '600 28px ui-monospace, Consolas, monospace';
  lines(ctx, ['STORM GATE', 'HARBOUR TUNNEL', '', 'OPENED  23:10', 'CLOSED  23:40'], 24, 116, 46);
};
const drawGateBack: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#dedfd6');
  ctx.fillStyle = '#1c2024';
  ctx.font = '26px ui-monospace, Consolas, monospace';
  lines(ctx, ['HAND LEVER    NOT USED', 'OPENED FROM   REMOTE', 'CODE          ENGINEER', '', 'CLOSED FROM   REMOTE', 'CODE          ENGINEER'], 24, 80, 44);
};
export const GateRecord = () => <Sheet front={drawGate} back={drawGateBack} size={[0.17, 0.135]} pixels={[430, 340]} />;

const makePanel = () =>
  painted([
    [block(0.08, 1, 0.08, -0.16, 0.5, 0), '#4c5358'],
    [block(0.08, 1, 0.08, 0.16, 0.5, 0), '#4c5358'],
    [block(0.52, 0.62, 0.16, 0, 1.22, 0), '#8c8f8a'],
    [block(0.54, 0.07, 0.19, 0, 1.56, 0.01), '#c09a1e'],
    [block(0.24, 0.18, 0.004, 0, 1.22, 0.081), '#22282b'],
    [new CylinderGeometry(0.022, 0.022, 0.02, 14).rotateX(Math.PI / 2).translate(-0.12, 1.43, 0.085), '#2f8a45'],
    [new CylinderGeometry(0.022, 0.022, 0.02, 14).rotateX(Math.PI / 2).translate(0.12, 1.43, 0.085), '#8c1f1f'],
  ]);
export const GatePanel = () => <Painted make={makePanel} metalness={0.2} />;

// ---------------------------------------------------------------- the watchman's things

const logPage = (heading: string, rows: string[][]): Draw => (ctx, w, h) => {
  paper(ctx, w, h, '#e2dcc5');
  ctx.fillStyle = 'rgba(70,90,120,0.3)';
  for (let y = 110; y < h - 20; y += 46) ctx.fillRect(16, y, w - 32, 1.5);
  ctx.fillStyle = '#2b2a26';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(heading, 24, 60);
  ctx.fillStyle = INK;
  ctx.font = HAND;
  rows.forEach((row, i) => row.forEach((cell, k) => ctx.fillText(cell, k ? 118 : 24, 146 + i * 92)));
  rows.forEach((_, i) => ctx.fillText('All quiet.', 118, 188 + i * 92));
};
const drawLog = logPage('PATROLS, PIER 9', [['05:00', 'Walked the pier.'], ['05:30', 'In the hut.'], ['06:00', 'In the hut.']]);
const drawLogBack = logPage('PATROLS, PIER 9', [['07:00', 'Walked the pier.']]);
export function PatrolLog() {
  return (
    <group>
      <Sheet front={drawLog} back={drawLogBack} size={[0.17, 0.23]} pixels={[380, 514]} />
      <mesh position={[0, 0.118, 0]}>
        <boxGeometry args={[0.09, 0.022, 0.012]} />
        <meshStandardMaterial color="#8d949a" roughness={0.3} metalness={0.8} />
      </mesh>
    </group>
  );
}

const makeBucket = () =>
  painted([
    [new CylinderGeometry(0.17, 0.13, 0.32, 24, 1, true).translate(0, 0.16, 0), '#5d6366'],
    [new CylinderGeometry(0.128, 0.128, 0.31, 24, 1, true).scale(-1, 1, 1).translate(0, 0.16, 0), '#34383a'],
    [new CylinderGeometry(0.155, 0.13, 0.24, 24).translate(0, 0.122, 0), '#3a3937'],
    [new CylinderGeometry(0.176, 0.176, 0.014, 24, 1, true).translate(0, 0.32, 0), '#868d91'],
  ]);
export const AshBucket = () => <Painted make={makeBucket} roughness={0.7} metalness={0.1} />;

// ---------------------------------------------------------------- Ilan's camera

/** 22:26, in the dry tunnel. Otto carries a crate. Behind him, a woman with the city's badge on her back. */
const drawTunnel: Draw = (ctx, w, h) => {
  const [cx, cy] = [w * 0.52, h * 0.44];
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const v = Math.round(150 * (1 - t) ** 1.3 + 14);
    ctx.fillStyle = `rgb(${v},${v - 4},${Math.max(0, v - 14)})`;
    const r = w * (0.75 - 0.62 * t);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.8, 0, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#77746a';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(cx - 40, cy + 40);
  ctx.lineTo(cx + 40, cy + 40);
  ctx.lineTo(w, h);
  ctx.fill();
  // The woman, turned away. Teal coat, brown hair, pale round badge.
  ctx.fillStyle = '#1b2023';
  ctx.fillRect(388, 236, 18, 66);
  ctx.fillRect(414, 236, 18, 66);
  ctx.fillStyle = '#2c5b58';
  ctx.beginPath();
  ctx.moveTo(384, 128);
  ctx.lineTo(438, 128);
  ctx.lineTo(450, 250);
  ctx.lineTo(372, 250);
  ctx.fill();
  ctx.fillStyle = '#6d4a2c';
  ctx.beginPath();
  ctx.ellipse(411, 104, 20, 27, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#dfe7e6';
  ctx.beginPath();
  ctx.arc(411, 164, 17, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#1f4d5c';
  ctx.lineWidth = 2.5;
  for (const dy of [-6, 0, 6]) {
    ctx.beginPath();
    for (let x = -11; x <= 11; x++) ctx.lineTo(411 + x, 164 + dy + Math.sin(x * 0.7) * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#c9d2a8';
  ctx.fillRect(446, 186, 22, 11);
  // Otto, with a crate.
  ctx.fillStyle = '#17191b';
  ctx.fillRect(178, 300, 30, 100);
  ctx.fillRect(222, 300, 30, 100);
  ctx.fillStyle = '#46484b';
  ctx.beginPath();
  ctx.moveTo(158, 146);
  ctx.lineTo(268, 146);
  ctx.lineTo(276, 322);
  ctx.lineTo(154, 322);
  ctx.fill();
  ctx.fillStyle = '#c99e86';
  ctx.beginPath();
  ctx.ellipse(214, 104, 29, 38, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#75726c';
  ctx.beginPath();
  ctx.ellipse(214, 84, 31, 22, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#1d1a18';
  for (const x of [203, 225]) ctx.fillRect(x - 4, 100, 8, 4);
  ctx.fillRect(204, 124, 20, 3);
  ctx.fillStyle = '#8a673e';
  ctx.fillRect(148, 196, 136, 84);
  ctx.strokeStyle = '#4b3620';
  ctx.lineWidth = 5;
  ctx.strokeRect(148, 196, 136, 84);
  ctx.beginPath();
  ctx.moveTo(148, 224);
  ctx.lineTo(284, 224);
  ctx.moveTo(148, 252);
  ctx.lineTo(284, 252);
  ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.font = '600 26px ui-monospace, Consolas, monospace';
  ctx.fillText('22:26', w - 104, h - 20);
};

const makeCamera = () =>
  painted([
    [block(0.128, 0.082, 0.048, 0, 0, 0), '#24282b'],
    [block(0.05, 0.02, 0.044, 0, 0.05, 0), '#1b1e20'],
    [block(0.022, 0.07, 0.014, -0.05, -0.002, 0.03), '#c2701f'],
    [block(0.014, 0.012, 0.02, -0.068, 0.03, 0), '#8d949a'],
    [block(0.014, 0.012, 0.02, 0.068, 0.03, 0), '#8d949a'],
    [new CylinderGeometry(0.008, 0.008, 0.01, 16).translate(-0.045, 0.045, 0), '#b8342a'],
    [new CylinderGeometry(0.034, 0.036, 0.03, 32).rotateX(Math.PI / 2).translate(0.014, -0.002, 0.036), '#141617'],
    // What is left of the strap.
    [block(0.003, 0.055, 0.026, 0.077, 0.006, 0), '#77766c'],
    [block(0.0034, 0.004, 0.026, 0.077, -0.022, 0), '#efe9d4'],
  ]);
export function IlanCamera() {
  const picture = useDrawing(drawTunnel, 540, 400);
  return (
    <group>
      <Painted make={makeCamera} roughness={0.45} />
      <mesh position={[0.014, -0.002, 0.0515]}>
        <circleGeometry args={[0.027, 32]} />
        <meshStandardMaterial color="#22334a" roughness={0.08} metalness={0.4} />
      </mesh>
      <mesh position={[0, -0.002, -0.0245]} rotation-y={Math.PI}>
        <planeGeometry args={[0.098, 0.0726]} />
        <meshBasicMaterial map={picture} toneMapped={false} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- statements, in Rhea's handwriting

const statement = (who: string, text: string[]): Draw => (ctx, w, h) => {
  paper(ctx, w, h, '#eee9da');
  ctx.fillStyle = 'rgba(70,90,120,0.25)';
  for (let y = 116; y < h - 20; y += 44) ctx.fillRect(20, y, w - 40, 1.5);
  ctx.fillStyle = '#2b2a26';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(`STATEMENT: ${who}`, 28, 62);
  ctx.fillStyle = INK;
  ctx.font = HAND;
  lines(ctx, text, 28, 108, 44);
};
const blank: Draw = (ctx, w, h) => paper(ctx, w, h, '#e2ddcd');
const waltSays = statement('W. DEKKER', ['Naalugu dhaati padi', 'nimishalaki winch', 'chappudu vinna.', 'Neeti meeda sound', 'dooram velthundi.']);
const minaSays = statement('M. VOSS', ['Nenu water office ki', 'phone chesa. Aame', 'reporter peru', 'adigindi. Nenu', 'cheppesa.']);
export const WaltStatement = () => <Sheet front={waltSays} back={blank} size={[0.18, 0.21]} pixels={[400, 467]} />;
export const MinaStatement = () => <Sheet front={minaSays} back={blank} size={[0.18, 0.21]} pixels={[400, 467]} />;
