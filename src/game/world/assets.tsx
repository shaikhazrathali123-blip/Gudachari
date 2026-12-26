'use client';

import { useGLTF } from '@react-three/drei';
import { type ComponentType, Suspense, useMemo } from 'react';
import type { Material, Mesh } from 'three';
import { type Draw, lines, paper, useDrawing } from './drawing';
import {
  AshBucket, GatePanel, GateRecord, GaugeRoll, IlanCamera, MinaPhoto, MinaStatement, PatrolLog, WaltStatement,
} from './harbourClues';
import { Crayon, GaugeHouse, HutDrawer, NineLines, Recorder, TideStaffPiece, Winch, WinchStand } from './ninthLine';
import { KneelingMan } from './KneelingMan';
import { Hand, Marker, Notebook, Page, PressCard, Watch } from './pierClues';
import { weathered } from './weathered';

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

const BODY_FILE = '/assets/models/covered-body.glb';
useGLTF.preload(BODY_FILE, false, false);

function Sheet() {
  const { nodes } = useGLTF(BODY_FILE, false, false);
  const made = useMemo(() => {
    const cloth = weathered('cloth', { color: '#c3c9cd', roughness: 0.8, side: 2, splash: false });
    const shapes: Mesh[] = [];
    for (const name of ['sheet', 'legs']) {
      nodes[name]!.traverse((o) => {
        if ((o as Mesh).isMesh) shapes.push(o as Mesh);
      });
    }
    return { cloth, shapes };
  }, [nodes]);
  return made.shapes.map((m) => {
    const cloth = (m.material as Material).name === 'sheet';
    return <mesh key={m.uuid} geometry={m.geometry} material={cloth ? made.cloth : m.material} castShadow receiveShadow dispose={null} />;
  });
}

/** A covered body. Nothing graphic: a wet sheet over someone, and his shoes. Made by blender/make_sheet.py. */
function CoveredBody() {
  return (
    <Suspense fallback={null}>
      <Sheet />
    </Suspense>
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
  page: { Model: Page, rest: FLAT, size: 0.23 },
  'nine-lines': { Model: NineLines, rest: [0, 0, 0], size: 1.15 },
  recorder: { Model: Recorder, rest: FLAT, size: 0.13 },
  winch: { Model: Winch, rest: [0, 0, 0], size: 0.62 },
  crayon: { Model: Crayon, rest: [-Math.PI / 2, 0, 0.4], size: 0.13 },
  'tide-staff': { Model: TideStaffPiece, rest: [0, 0, 0], size: 1.05 },
  'kneeling-man': { Model: KneelingMan, rest: [0, 0, 0], size: 1.4 },
  'gauge-house': { Model: GaugeHouse, rest: [0, 0, 0], size: 2 },
  'winch-stand': { Model: WinchStand, rest: [0, 0, 0], size: 1.6 },
  'hut-drawer': { Model: HutDrawer, rest: [0, 0, 0], size: 0.4 },
  marker: { Model: Marker, rest: [0, 0, 0], size: 0.2 },
  'mina-photo': { Model: MinaPhoto, rest: FLAT, size: 0.107 },
  // These three hang where they are found.
  'gauge-roll': { Model: GaugeRoll, rest: [0, 0, 0], size: 0.3 },
  'gate-record': { Model: GateRecord, rest: [0, 0, 0], size: 0.17 },
  'patrol-log': { Model: PatrolLog, rest: [0, Math.PI / 2, 0], size: 0.23 },
  camera: { Model: IlanCamera, rest: [-0.5, 0.5, 0.5], size: 0.15 },
  'walt-statement': { Model: WaltStatement, rest: FLAT, size: 0.21 },
  'mina-statement': { Model: MinaStatement, rest: FLAT, size: 0.21 },
  'gate-panel': { Model: GatePanel, rest: [0, 0, 0], size: 1.6 },
  bucket: { Model: AshBucket, rest: [0, 0, 0], size: 0.36 },
};
