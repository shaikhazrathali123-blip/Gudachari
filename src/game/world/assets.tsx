'use client';

import type { ComponentType } from 'react';
import { type Draw, lines, paper, useDrawing } from './drawing';
import { Coat, Hand, Marker, Notebook, PressCard, TideTable, Watch } from './pierClues';

/**
 * The one list of models. Content files name a model, and this list says what to draw,
 * so replacing a placeholder with a real model only changes this file.
 */
interface Asset {
  Model: ComponentType;
  /** Rotation when lying in the world. In the inspect screen the front faces the camera. */
  rest: [number, number, number];
  /** Longest side in metres, used to fit the inspect screen. */
  size: number;
}

const GREEN_INK = '#157a4a';

const drawNote: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#efe6cd');
  ctx.fillStyle = '#23304a';
  ctx.font = 'italic 44px Georgia, serif';
  lines(ctx, ['Ask L. about', 'the £4,000.', 'Tonight, nine.'], 28, 70, 62);
};

function Radio() {
  const note = useDrawing(drawNote, 340, 240);
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[0.46, 0.3, 0.2]} />
        <meshStandardMaterial color="#6b4526" roughness={0.55} />
      </mesh>
      <mesh position={[-0.08, 0.01, 0.101]}>
        <planeGeometry args={[0.24, 0.22]} />
        <meshStandardMaterial color="#c2a878" roughness={1} />
      </mesh>
      {[0.07, -0.03].map((y) => (
        <mesh key={y} position={[0.14, y, 0.11]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.03, 0.03, 0.03, 20]} />
          <meshStandardMaterial color="#2a1c12" roughness={0.4} />
        </mesh>
      ))}
      {/* The broken corner. */}
      <mesh position={[0.21, 0.13, 0.08]} rotation={[0.5, 0.4, 0.7]}>
        <boxGeometry args={[0.09, 0.09, 0.09]} />
        <meshStandardMaterial color="#3a1512" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0, -0.101]} rotation-y={Math.PI}>
        <planeGeometry args={[0.42, 0.26]} />
        <meshStandardMaterial color="#3d2a1a" roughness={1} />
      </mesh>
      <mesh position={[0, 0, -0.104]} rotation-y={Math.PI}>
        <planeGeometry args={[0.26, 0.184]} />
        <meshStandardMaterial map={note} roughness={1} />
      </mesh>
    </group>
  );
}

const drawLedger: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#f1ead6');
  ctx.strokeStyle = '#c9bfa3';
  for (let y = 90; y < h; y += 44) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(w - 20, y);
    ctx.stroke();
  }
  ctx.fillStyle = GREEN_INK;
  ctx.font = 'italic 34px Georgia, serif';
  ctx.fillText('Accounts, L. Orsk', 40, 56);
  lines(ctx, ['Valves', 'Rent', 'Withdrawn', 'Wire', 'Withdrawn', 'Withdrawn'], 40, 124, 44);
  ctx.textAlign = 'right';
  lines(ctx, ['36', '210', '1,400', '18', '1,100', '1,500'], w - 40, 124, 44);
};

function Ledger() {
  const page = useDrawing(drawLedger, 480, 400);
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[0.36, 0.3, 0.03]} />
        <meshStandardMaterial color="#5a2323" roughness={0.7} />
      </mesh>
      <mesh position-z={0.017}>
        <planeGeometry args={[0.34, 0.283]} />
        <meshStandardMaterial map={page} roughness={1} />
      </mesh>
    </group>
  );
}

const drawTicket: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#e9c48a');
  ctx.fillStyle = '#3b2412';
  ctx.textAlign = 'center';
  ctx.font = '600 34px system-ui, sans-serif';
  ctx.fillText('PORT VERITY TRAMWAYS', w / 2, 60);
  ctx.font = '600 76px system-ui, sans-serif';
  ctx.fillText('HARBOUR', w / 2, 150);
  ctx.font = '600 56px ui-monospace, Consolas, monospace';
  ctx.fillText('20:52', w / 2, 224);
};

const drawSums: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#ecd9b4');
  ctx.fillStyle = ctx.strokeStyle = GREEN_INK;
  ctx.font = 'italic 46px Georgia, serif';
  ctx.textAlign = 'right';
  lines(ctx, ['1,400', '1,100', '1,500'], w / 2 + 60, 60, 50);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 80, 176);
  ctx.lineTo(w / 2 + 70, 176);
  ctx.stroke();
  ctx.fillText('4,000', w / 2 + 60, 226);
};

function Ticket() {
  const front = useDrawing(drawTicket, 512, 256);
  const back = useDrawing(drawSums, 512, 256);
  return (
    <group>
      <mesh>
        <planeGeometry args={[0.24, 0.12]} />
        <meshStandardMaterial map={front} roughness={1} />
      </mesh>
      <mesh rotation-y={Math.PI}>
        <planeGeometry args={[0.24, 0.12]} />
        <meshStandardMaterial map={back} roughness={1} />
      </mesh>
    </group>
  );
}

const drawTag: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#d8cfb8');
  ctx.fillStyle = '#23272d';
  ctx.textAlign = 'center';
  ctx.font = '600 40px system-ui, sans-serif';
  ctx.fillText('ACCOUNTS', w / 2, h / 2 + 14);
};

function Key() {
  const tag = useDrawing(drawTag, 256, 128);
  const metal = <meshStandardMaterial color="#b59a56" roughness={0.35} metalness={0.8} />;
  return (
    <group>
      <mesh position-x={-0.09}>
        <torusGeometry args={[0.03, 0.008, 10, 28]} />
        {metal}
      </mesh>
      <mesh position-x={0.01} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.008, 0.008, 0.14, 12]} />
        {metal}
      </mesh>
      {[0.05, 0.072].map((x) => (
        <mesh key={x} position={[x, -0.018, 0]}>
          <boxGeometry args={[0.01, 0.03, 0.008]} />
          {metal}
        </mesh>
      ))}
      <group position={[-0.09, -0.075, 0]}>
        <mesh>
          <boxGeometry args={[0.13, 0.065, 0.004]} />
          <meshStandardMaterial color="#d8cfb8" roughness={1} />
        </mesh>
        <mesh position-z={-0.003} rotation-y={Math.PI}>
          <planeGeometry args={[0.13, 0.065]} />
          <meshStandardMaterial map={tag} roughness={1} />
        </mesh>
      </group>
    </group>
  );
}

/** A covered body. Nothing graphic: only the shape under a sheet. */
function CoveredBody() {
  const sheet = <meshStandardMaterial color="#c9ccd0" roughness={1} />;
  return (
    <group>
      <mesh position={[0, 0.12, 0]} rotation-x={Math.PI / 2} scale={[1, 1, 0.55]} castShadow>
        <capsuleGeometry args={[0.24, 0.85, 8, 16]} />
        {sheet}
      </mesh>
      <mesh position={[0, 0.12, -0.72]} scale={[1, 0.9, 1.1]} castShadow>
        <sphereGeometry args={[0.15, 18, 12]} />
        {sheet}
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[0.95, 2]} />
        {sheet}
      </mesh>
    </group>
  );
}

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0.3];

export const ASSETS: Record<string, Asset> = {
  radio: { Model: Radio, rest: [0, -0.5, 0], size: 0.46 },
  ledger: { Model: Ledger, rest: FLAT, size: 0.36 },
  ticket: { Model: Ticket, rest: FLAT, size: 0.24 },
  key: { Model: Key, rest: FLAT, size: 0.24 },
  body: { Model: CoveredBody, rest: [0, 0, 0], size: 2 },
  watch: { Model: Watch, rest: FLAT, size: 0.13 },
  'press-card': { Model: PressCard, rest: FLAT, size: 0.104 },
  notebook: { Model: Notebook, rest: FLAT, size: 0.146 },
  hand: { Model: Hand, rest: [-Math.PI / 2, 0, Math.PI], size: 0.24 },
  coat: { Model: Coat, rest: FLAT, size: 0.32 },
  'tide-table': { Model: TideTable, rest: FLAT, size: 0.27 },
  marker: { Model: Marker, rest: [0, 0, 0], size: 0.2 },
};
