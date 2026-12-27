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
  // Silt lies over the dial. What it hides is only seen once the glass has dried, in WatchPanel.
  let s = 7;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const [a, r] = [random() * Math.PI * 2, c * 0.8 * Math.sqrt(random())];
    ctx.fillStyle = `rgba(120,112,92,${0.08 + random() * 0.2})`;
    ctx.fillRect(Math.sin(a) * r, -Math.cos(a) * r, 2 + random() * 4, 2 + random() * 4);
  }
  const hand = (turn: number, length: number, width: number) => {
    ctx.save();
    ctx.rotate(turn * Math.PI * 2);
    ctx.fillRect(-width / 2, -length, width, length * 1.2);
    ctx.restore();
  };
  // Fog on the inside of the glass.
  const fog = ctx.createRadialGradient(0, 0, c * 0.2, 0, 0, c * 0.95);
  fog.addColorStop(0, 'rgba(214,220,222,0.35)');
  fog.addColorStop(1, 'rgba(214,220,222,0.75)');
  ctx.fillStyle = fog;
  ctx.fillRect(-c, -c, c * 2, c * 2);
  // Moved by hand to 00:32. A small window shows the 24-hour time, so it cannot be misread as noon.
  ctx.fillStyle = '#fff';
  ctx.fillRect(-46, 62, 92, 40);
  ctx.strokeRect(-46, 62, 92, 40);
  ctx.fillStyle = '#1c1f22';
  ctx.font = '600 32px ui-monospace, Consolas, monospace';
  ctx.fillText('00:32', 0, 84);
  hand((32 / 60) / 12, c * 0.44, 13);
  hand(32 / 60, c * 0.68, 9);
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
    <group>
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 0.01, 40]} />
        {steel}
      </mesh>
      <mesh position-z={0.0052}>
        <circleGeometry args={[0.0186, 40]} />
        <meshStandardMaterial map={dial} roughness={0.35} />
      </mesh>
      {/* The winder, pulled out. */}
      <mesh position={[0.0255, 0, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.003, 0.003, 0.009, 14]} />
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

/** The watch, drying on a cloth. */
export const WatchTray = () => (
  <group>
    <mesh receiveShadow position-y={0.006}>
      <boxGeometry args={[0.34, 0.012, 0.26]} />
      <meshStandardMaterial color="#c9cdc8" roughness={0.95} />
    </mesh>
    <group position-y={0.02} rotation-x={-Math.PI / 2}>
      <Watch />
    </group>
  </group>
);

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

/** The one page she left: eight dates. What was written on the page above it is only a dent in the paper. */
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
    g.addColorStop(0, 'rgba(40,58,110,0.3)');
    g.addColorStop(1, 'rgba(40,58,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.font = 'italic 27px Georgia, serif';
  ctx.save();
  ctx.translate(150, 190);
  ctx.rotate(-0.12);
  for (const [dx, dy, colour] of [[1.5, 1.5, 'rgba(255,252,236,0.55)'], [0, 0, 'rgba(90,82,60,0.3)']] as const) {
    ctx.fillStyle = colour;
    lines(ctx, ['Heavy rain.', 'Tunnel dry.'], dx, dy, 44);
  }
  ctx.restore();
  ctx.fillStyle = '#26356b';
  lines(ctx, ['4 Oct', '19 Dec', '3 Feb', '17 Apr', '2 Jul', '30 Aug', '13 Nov', '27 Jan'], 24, 92, 44);
};
export function Notebook() {
  const cover = useDrawing(drawCover, 340, 480);
  const dates = useDrawing(drawDates, 340, 480);
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[0.1, 0.142, 0.004]} />
        <meshStandardMaterial color="#c9c3ae" roughness={0.9} />
      </mesh>
      <mesh position-z={0.0026}>
        <planeGeometry args={[0.1, 0.142]} />
        <meshStandardMaterial map={dates} roughness={0.8} />
      </mesh>
      <mesh position-z={-0.0026} rotation-y={Math.PI}>
        <planeGeometry args={[0.103, 0.146]} />
        <meshStandardMaterial map={cover} roughness={0.45} />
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

const drawTides: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#eceae1');
  ctx.fillStyle = '#23272d';
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText('TIDES', 36, 70);
  ctx.fillRect(36, 92, w - 72, 3);
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.fillText('Pier 9, last night', 36, 146);
  ctx.font = '400 29px system-ui, sans-serif';
  const rows = [['Low water', '18:17', '0.6 m'], ['High water', '00:30', '4.8 m'], ['Low water', '06:44', '0.7 m']];
  rows.forEach((row, i) => {
    const y = 214 + i * 60;
    ctx.fillText(row[0]!, 36, y);
    ctx.fillText(row[1]!, 250, y);
    ctx.fillText(row[2]!, 390, y);
    ctx.fillStyle = '#b9b6aa';
    ctx.fillRect(36, y + 20, w - 72, 1.5);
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
  // Wet through.
  for (const [x, y, r] of [[120, 610, 170], [430, 90, 130], [400, 420, 90]] as const) {
    const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r);
    g.addColorStop(0, 'rgba(96,98,88,0.2)');
    g.addColorStop(0.9, 'rgba(96,98,88,0.3)');
    g.addColorStop(1, 'rgba(96,98,88,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
};
const drawTidesBack: Draw = (ctx, w, h) => {
  paper(ctx, w, h, '#dedbcf');
  // The dents of an old fold, and a newer one across the wrong corner.
  ctx.strokeStyle = 'rgba(80,76,62,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w - 120, h);
  ctx.lineTo(w, h - 120);
  ctx.stroke();
};
const PAGE = { width: 0.17, height: 0.2295 } as const;

/** The page from his eyes. `bend` is the radius it curves around, for a page lying on a face. */
export function Page({ bend }: { bend?: number }) {
  const front = useDrawing(drawTides, 520, 700);
  const back = useDrawing(drawTidesBack, 520, 700);
  const sheet = useMemo(() => {
    const { width: w, height: h } = PAGE;
    const [across, down, fold] = [24, 32, 6];
    const [cellX, cellY] = [w / across, h / down];
    const g = new PlaneGeometry(w, h, across, down);
    // Cut every square along the fold, so that its edge is straight.
    const index: number[] = [];
    for (let i = 0; i < across * down; i++) {
      const a = i + Math.floor(i / across);
      const b = a + across + 1;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    }
    g.setIndex(index);
    const p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let [x, y, z] = [p.getX(i), p.getY(i), 0.0015 * Math.sin(p.getX(i) * 60 + p.getY(i) * 40)];
      // The bottom left corner is turned to the back, seen from the front.
      const over = fold - (x + w / 2) / cellX - (y + h / 2) / cellY;
      if (over > 0.01) [x, y, z] = [x + over * cellX, y + over * cellY, -0.002];
      if (bend) [x, z] = [Math.sin(x / bend) * bend, z - bend * (1 - Math.cos(x / bend))];
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }, [bend]);
  return (
    <>
      <mesh geometry={sheet} castShadow>
        <meshStandardMaterial map={front} roughness={0.55} side={0} />
      </mesh>
      <mesh geometry={sheet}>
        <meshStandardMaterial map={back} roughness={0.6} side={1} />
      </mesh>
    </>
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
