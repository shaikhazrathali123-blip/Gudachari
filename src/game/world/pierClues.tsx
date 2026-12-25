'use client';

import { useMemo } from 'react';
import { BufferAttribute, PlaneGeometry } from 'three';
import { type Draw, lines, paper, useDrawing } from './drawing';
import { bake, useModels } from './models';

const drawDial: Draw = (ctx, w) => {
  const c = w / 2;
  ctx.fillStyle = '#e9e6da';
  ctx.fillRect(0, 0, w, w);
  ctx.translate(c, c);
  ctx.fillStyle = ctx.strokeStyle = '#1c1f22';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 44px Georgia, serif';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    ctx.lineWidth = i % 5 ? 2 : 6;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * c * 0.9, -Math.cos(a) * c * 0.9);
    ctx.lineTo(Math.sin(a) * c * (i % 5 ? 0.86 : 0.81), -Math.cos(a) * c * (i % 5 ? 0.86 : 0.81));
    ctx.stroke();
    if (i % 5 === 0) ctx.fillText(String(i / 5 || 12), Math.sin(a) * c * 0.67, -Math.cos(a) * c * 0.67);
  }
  // Stopped at 23:18. A small window shows the 24-hour time, so it cannot be misread as morning.
  const hand = (turn: number, length: number, width: number) => {
    ctx.save();
    ctx.rotate(turn * Math.PI * 2);
    ctx.fillRect(-width / 2, -length, width, length * 1.2);
    ctx.restore();
  };
  ctx.fillStyle = '#fff';
  ctx.fillRect(-46, 62, 92, 40);
  ctx.strokeRect(-46, 62, 92, 40);
  ctx.fillStyle = '#1c1f22';
  ctx.font = '600 32px ui-monospace, Consolas, monospace';
  ctx.fillText('23:18', 0, 84);
  hand((11 + 18 / 60) / 12, c * 0.44, 13);
  hand(18 / 60, c * 0.68, 9);
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, 7);
  ctx.fill();
  // Cracked glass.
  ctx.strokeStyle = 'rgba(70,84,92,0.75)';
  ctx.lineWidth = 2;
  for (const [a, r] of [[0.4, 1], [1.1, 0.7], [2.6, 0.9], [3.9, 0.55], [5.2, 1]] as const) {
    ctx.beginPath();
    ctx.moveTo(c * 0.42, -c * 0.38);
    ctx.lineTo(c * 0.42 + Math.cos(a) * c * r * 0.6, -c * 0.38 + Math.sin(a) * c * r * 0.6);
    ctx.lineTo(c * 0.42 + Math.cos(a + 0.13) * c * r, -c * 0.38 + Math.sin(a + 0.13) * c * r);
    ctx.stroke();
  }
};

/** Lies face down in the world, and shows its back first when picked up. The dial faces -Z. */
export function Watch() {
  const dial = useDrawing(drawDial, 512, 512);
  const steel = <meshStandardMaterial color="#8d949a" roughness={0.28} metalness={0.8} />;
  return (
    <group rotation-y={Math.PI}>
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 0.01, 40]} />
        {steel}
      </mesh>
      <mesh position-z={0.0052}>
        <circleGeometry args={[0.0186, 40]} />
        <meshStandardMaterial map={dial} roughness={0.35} />
      </mesh>
      <mesh position={[0.023, 0, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.003, 0.003, 0.005, 14]} />
        {steel}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, s * 0.05, -0.002 - 0.004]} rotation-x={s * 0.13}>
          <boxGeometry args={[0.018, 0.062, 0.003]} />
          <meshStandardMaterial color="#33221a" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.084, -0.01]}>
        <boxGeometry args={[0.022, 0.012, 0.004]} />
        {steel}
      </mesh>
    </group>
  );
}

const drawPress: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#e4e2da');
  ctx.fillStyle = '#7d1f1f';
  ctx.fillRect(0, 0, w, 78);
  ctx.fillStyle = '#fff';
  ctx.font = '700 37px Georgia, serif';
  ctx.fillText('VERITY COURIER', 24, 54);
  ctx.textAlign = 'right';
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText('PRESS', w - 24, 53);
  ctx.textAlign = 'left';
  // A plain photograph: head and shoulders.
  ctx.fillStyle = '#8c99a3';
  ctx.fillRect(24, 100, 170, 206);
  ctx.fillStyle = '#2f3438';
  ctx.beginPath();
  ctx.ellipse(109, 312, 78, 66, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#c39b82';
  ctx.beginPath();
  ctx.ellipse(109, 192, 37, 48, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#2b211b';
  ctx.beginPath();
  ctx.ellipse(109, 160, 41, 26, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(68, 158, 8, 26);
  ctx.fillRect(142, 158, 8, 26);
  ctx.fillStyle = '#1b1e21';
  ctx.font = '700 46px system-ui, sans-serif';
  ctx.fillText('Ilan Mercer', 218, 146);
  ctx.font = '400 30px system-ui, sans-serif';
  lines(ctx, ['Reporter', '14 Lantern Row', 'Old Town', 'Port Verity'], 218, 192, 38);
};

const drawPressBack: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#dcdad2');
  ctx.fillStyle = '#17191b';
  ctx.fillRect(0, 26, w, 56);
  ctx.font = '400 24px system-ui, sans-serif';
  lines(ctx, ['If found, please return to', 'The Verity Courier, Courier House,', 'Harbour Street, Port Verity.'], 30, 140, 36);
};

export function PressCard() {
  const front = useDrawing(drawPress, 520, 330);
  const back = useDrawing(drawPressBack, 520, 330);
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.104, 0.066, 0.0012]} />
        <meshStandardMaterial color="#e4e2da" roughness={0.4} />
      </mesh>
      {[front, back].map((map, i) => (
        <mesh key={i} rotation-y={i * Math.PI} position-z={i ? -0.0008 : 0.0008}>
          <planeGeometry args={[0.104, 0.066]} />
          <meshStandardMaterial map={map} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

const drawCover: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#26313a');
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % w, (i * 61) % h, 40, 2);
  ctx.fillStyle = '#c8c4b4';
  ctx.fillRect(w * 0.2, h * 0.16, w * 0.6, h * 0.17);
  ctx.fillStyle = '#23272d';
  ctx.font = 'italic 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('I. Mercer', w / 2, h * 0.265);
};

/** Short lines, legible as dates only in form. The dates themselves come later in the story. */
const drawDates: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#cfc9b2');
  ctx.strokeStyle = 'rgba(70,90,120,0.25)';
  for (let y = 60; y < h; y += 44) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(w - 10, y);
    ctx.stroke();
  }
  for (const [x, y, r] of [[80, 90, 90], [290, 430, 120], [250, 40, 70]] as const) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(40,58,110,0.4)');
    g.addColorStop(1, 'rgba(40,58,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = '#26356b';
  ctx.font = 'italic 32px Georgia, serif';
  lines(ctx, ['4 Oct', '19 Dec', '3 Feb', '17 Apr', '2 Jul', '30 Aug', '13 Nov', '27 Jan'], 60, 92, 44);
};

export function Notebook() {
  const cover = useDrawing(drawCover, 340, 480);
  const dates = useDrawing(drawDates, 340, 480);
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[0.1, 0.142, 0.013]} />
        <meshStandardMaterial color="#c9c3ae" roughness={0.9} />
      </mesh>
      <mesh position-z={0.0072}>
        <planeGeometry args={[0.103, 0.146]} />
        <meshStandardMaterial map={cover} roughness={0.45} />
      </mesh>
      <mesh position-z={-0.0072} rotation-y={Math.PI}>
        <planeGeometry args={[0.1, 0.142]} />
        <meshStandardMaterial map={dates} roughness={0.8} />
      </mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-0.04 + i * 0.01, 0.0715, 0]} rotation-y={Math.PI / 2}>
          <torusGeometry args={[0.0085, 0.0011, 6, 16]} />
          <meshStandardMaterial color="#9aa1a6" roughness={0.3} metalness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** The back of his right hand, fingers up. Made in Blender lying flat, so it is stood up here. */
export function Hand() {
  const nodes = useModels();
  const shape = useMemo(
    () => bake(nodes, 'victim-hand', [{ model: 'hand', palette: { skin: '#a88d80', coat: '#2c3036', scrape: '#8a5449' } }]),
    [nodes],
  );
  return (
    <mesh geometry={shape} rotation-x={Math.PI / 2} castShadow dispose={null}>
      <meshStandardMaterial vertexColors roughness={0.55} />
    </mesh>
  );
}

const drawCloth: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#3b434c');
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = y % 6 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, y, w, 1.5);
  }
  ctx.strokeStyle = 'rgba(8,10,12,0.9)';
  ctx.lineWidth = 7;
  const seam = () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.56, 0);
    ctx.lineTo(w * 0.52, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, h * 0.36);
    ctx.quadraticCurveTo(w * 0.3, h * 0.3, w * 0.56, h * 0.1);
    ctx.stroke();
  };
  seam();
  // Pale grit, thickest along the seams.
  let s = 3;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    const t = random();
    const along = random() > 0.45;
    const x = along ? w * (0.56 - 0.04 * t) : w * 0.56 * t;
    const y = along ? h * t : h * (0.36 - 0.26 * t * t);
    const off = (random() + random() + random() - 1.5) * 46;
    ctx.fillStyle = `rgba(${196 + random() * 26},${194 + random() * 22},${184 + random() * 20},${0.25 + random() * 0.55})`;
    const r = 0.8 + random() * 2.6;
    ctx.fillRect(x + off, y + off * 0.7, r, r);
  }
};

/** A fold of his coat with grit in the seams. */
export function Coat() {
  const map = useDrawing(drawCloth, 512, 512);
  const shape = useMemo(() => {
    const g = new PlaneGeometry(0.34, 0.3, 40, 36);
    const p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 20;
      const y = p.getY(i) * 20;
      const edge = 1 + 0.05 * Math.sin(y * 1.9) + 0.04 * Math.sin(x * 2.3);
      p.setXYZ(i, p.getX(i) * edge, p.getY(i) * edge, 0.012 * Math.sin(x * 0.9 + y * 0.5) + 0.008 * Math.sin(y * 1.7 - x * 0.6) + 0.012);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={shape} castShadow>
      <meshStandardMaterial map={map} side={2} roughness={0.85} />
    </mesh>
  );
}

const drawTides: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#eceae1');
  ctx.fillStyle = '#1f4d5c';
  ctx.font = '700 34px Georgia, serif';
  ctx.fillText('City of Port Verity', 36, 62);
  ctx.font = '400 26px Georgia, serif';
  ctx.fillText('Tide Engineering Office', 36, 98);
  ctx.fillRect(36, 116, w - 72, 3);
  ctx.fillStyle = '#23272d';
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillText('Pier 9, last night', 36, 166);
  ctx.font = '400 28px system-ui, sans-serif';
  const rows = [['Low water', '18:17', '0.6 m'], ['High water', '00:30', '4.8 m'], ['Low water', '06:44', '0.7 m']];
  rows.forEach((row, i) => {
    const y = 226 + i * 54;
    ctx.fillText(row[0]!, 36, y);
    ctx.fillText(row[1]!, 270, y);
    ctx.fillText(row[2]!, 400, y);
    ctx.fillStyle = '#b9b6aa';
    ctx.fillRect(36, y + 18, w - 72, 1.5);
    ctx.fillStyle = '#23272d';
  });
  ctx.strokeStyle = '#1f4d5c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const y = 490 + Math.cos(t * Math.PI * 2) * 60;
    if (i) ctx.lineTo(36 + t * (w - 72), y);
    else ctx.moveTo(36, y);
  }
  ctx.stroke();
  ctx.font = 'italic 34px Georgia, serif';
  ctx.fillStyle = '#26356b';
  ctx.fillText('N. Strand', 340, 640);
};

export function TideTable() {
  const map = useDrawing(drawTides, 520, 700);
  return (
    <mesh>
      <planeGeometry args={[0.2, 0.27]} />
      <meshStandardMaterial map={map} side={2} roughness={0.8} />
    </mesh>
  );
}

/** The folded yellow number tents that police put beside evidence. */
export function Marker() {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, 0.085, s * 0.045]} rotation-x={s * -0.42} castShadow>
          <boxGeometry args={[0.13, 0.19, 0.004]} />
          <meshStandardMaterial color="#e0b21c" emissive="#7a5a00" emissiveIntensity={0.35} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}
