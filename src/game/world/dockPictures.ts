import { type BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Matrix4, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One big picture that holds every window, sign, poster and number in the docks. All names are invented. */

type Ctx = CanvasRenderingContext2D;
type Draw = (ctx: Ctx, w: number, h: number, random: () => number) => void;
const SIZE = 2048;
const SANS = '"Arial Narrow", Arial, sans-serif';
const WHITE = '#e9e6da';

function rain(ctx: Ctx, w: number, h: number, random: () => number, dirt = 0.75) {
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(205,218,230,${(0.04 + random() * 0.08).toFixed(3)})`;
    ctx.fillRect(random() * w, random() * h, 1.4, 5 + random() * h * 0.12);
  }
  const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
  g.addColorStop(0, 'rgba(14,15,15,0)');
  g.addColorStop(1, `rgba(14,15,15,${dirt})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function glow(ctx: Ctx, x: number, y: number, r: number, inner: string, w: number, h: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Steel bars that cut a window into small panes, some of them broken, dirty or patched. */
function bars(ctx: Ctx, w: number, h: number, random: () => number, broken: number) {
  const [nx, ny] = [4, 5];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const [x, y, pw, ph] = [(i * w) / nx, (j * h) / ny, w / nx, h / ny];
    const luck = random();
    if (luck < broken) {
      // A hole with teeth of glass round it.
      ctx.fillStyle = '#040506';
      ctx.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const r = (k % 2 ? 0.3 : 0.5) * (0.75 + random() * 0.4);
        ctx.lineTo(x + pw / 2 + Math.cos(a) * pw * r, y + ph / 2 + Math.sin(a) * ph * r);
      }
      ctx.fill();
    } else if (luck < broken + 0.1) {
      ctx.fillStyle = ['rgba(120,112,92,0.85)', 'rgba(40,52,50,0.8)', 'rgba(150,150,140,0.5)'][Math.floor(random() * 3)]!;
      ctx.fillRect(x, y, pw, ph);
    } else {
      ctx.fillStyle = `rgba(${random() > 0.5 ? '150,170,185' : '6,8,9'},${(random() * 0.16).toFixed(3)})`;
      ctx.fillRect(x, y, pw, ph);
    }
  }
  ctx.fillStyle = '#15191a';
  for (let i = 0; i <= nx; i++) ctx.fillRect((i * w) / nx - 3, 0, 6, h);
  for (let j = 0; j <= ny; j++) ctx.fillRect(0, (j * h) / ny - 3, w, 6);
}

const shelf = (ctx: Ctx, w: number, h: number, random: () => number, tone: string, levels = [0.35, 0.58, 0.82]) => {
  for (const y of levels) {
    for (let x = 6; x < w - 20;) {
      const [bw, bh] = [14 + random() * 30, h * (0.06 + random() * 0.12)];
      ctx.fillStyle = random() > 0.35 ? tone : 'rgba(18,13,9,0.9)';
      ctx.fillRect(x, y * h - bh, bw, bh);
      x += bw + 3 + random() * 12;
    }
    ctx.fillStyle = 'rgba(10,8,6,0.95)';
    ctx.fillRect(0, y * h, w, 6);
  }
};

const windows: Record<string, Draw> = {
  office: (ctx, w, h, r) => {
    ctx.fillStyle = '#5a3c1c';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.5, h * 0.22, h * 0.8, '#ffcf83', w, h);
    ctx.fillStyle = '#fff0c4';
    ctx.fillRect(w * 0.3, h * 0.12, w * 0.4, 7);
    shelf(ctx, w * 0.45, h, r, 'rgba(92,58,32,0.95)');
    // Somebody is already at work.
    ctx.fillStyle = '#150e08';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.5, w * 0.075, 0, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.72, h * 0.84, w * 0.17, h * 0.24, 0, 0, 7);
    ctx.fill();
    bars(ctx, w, h, r, 0);
    rain(ctx, w, h, r, 0.6);
  },
  store: (ctx, w, h, r) => {
    ctx.fillStyle = '#2f1f10';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.62, h * 0.12, h * 0.75, '#e89a48', w, h);
    shelf(ctx, w, h, r, 'rgba(74,46,24,0.95)');
    bars(ctx, w, h, r, 0.1);
    rain(ctx, w, h, r);
  },
  cold: (ctx, w, h, r) => {
    ctx.fillStyle = '#2c3a3c';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.4, h * 0.1, h * 0.9, '#bfe0d8', w, h);
    ctx.fillStyle = '#e8fff6';
    ctx.fillRect(w * 0.1, h * 0.1, w * 0.62, 8);
    ctx.fillStyle = '#152022';
    for (let i = 0; i < 5; i++) ctx.fillRect(i * w * 0.21, h * (0.45 + 0.1 * (i % 2)), w * 0.15, h);
    bars(ctx, w, h, r, 0.05);
    rain(ctx, w, h, r);
  },
  dark: (ctx, w, h, r) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#26323b');
    g.addColorStop(0.5, '#0d1215');
    g.addColorStop(1, '#161d21');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    bars(ctx, w, h, r, 0.12);
    rain(ctx, w, h, r);
  },
  broken: (ctx, w, h, r) => {
    ctx.fillStyle = '#10171b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1c2427';
    for (let i = 0; i < 4; i++) ctx.fillRect(i * w * 0.27, h * 0.3, 10, h);
    bars(ctx, w, h, r, 0.5);
    rain(ctx, w, h, r);
  },
  boarded: (ctx, w, h, r) => {
    ctx.fillStyle = '#080a0b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const y = (i / 6) * h;
      ctx.fillStyle = ['#57493a', '#4a3f33', '#5f5344', '#433a30'][Math.floor(r() * 4)]!;
      ctx.save();
      ctx.translate(w / 2, y + h / 12);
      ctx.rotate((r() - 0.5) * 0.06);
      ctx.fillRect(-w * 0.52, -h * 0.076, w * 1.04, h * 0.15);
      ctx.fillStyle = 'rgba(15,12,9,0.5)';
      for (let k = 0; k < 7; k++) ctx.fillRect(-w / 2, (r() - 0.5) * h * 0.14, w, 1.5);
      ctx.fillStyle = '#6d3a1e';
      for (const x of [-0.45, 0.45]) ctx.fillRect(x * w - 3, -4, 6, 6);
      ctx.restore();
    }
  },
};

const wide: Record<string, Draw> = {
  /** Inside a half-open bay: pallets, a forklift and strip lights. */
  bay: (ctx, w, h, r) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3a2814');
    g.addColorStop(0.62, '#94662e');
    g.addColorStop(0.64, '#5c4022');
    g.addColorStop(1, '#a5743a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.5, h * 0.05, w * 0.42, '#ffdf9e', w, h);
    ctx.fillStyle = '#fff3cf';
    for (const x of [0.2, 0.43, 0.66]) ctx.fillRect(x * w, h * 0.06, w * 0.14, 6);
    // Posts and beams that go back into the dark.
    ctx.fillStyle = 'rgba(46,28,12,0.75)';
    for (const x of [0.25, 0.52, 0.64, 0.9]) ctx.fillRect(x * w, h * 0.1, w * 0.012, h * 0.56);
    ctx.fillRect(0, h * 0.15, w, 5);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = ['#6d4a22', '#7d5526', '#593a1a'][Math.floor(r() * 3)]!;
      const tall = h * (0.06 + r() * 0.2);
      ctx.fillRect(i * w * 0.043, h * 0.66 - tall, w * 0.038, tall);
    }
    for (const [x, n] of [[0.02, 5], [0.14, 4], [0.86, 5], [0.74, 3]] as const) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = ['#5b3b1c', '#6f4a24', '#46301a'][Math.floor(r() * 3)]!;
        ctx.fillRect(x * w, h * (0.86 - i * 0.15), w * 0.11, h * 0.14);
        ctx.fillStyle = 'rgba(20,12,6,0.6)';
        ctx.fillRect(x * w, h * (0.86 - i * 0.15), w * 0.11, 3);
      }
    }
    // A forklift with its driver's cage, mast and forks.
    ctx.fillStyle = '#7a5a1c';
    ctx.beginPath();
    for (const [x, y] of [[0.36, 0.87], [0.355, 0.67], [0.4, 0.64], [0.405, 0.71], [0.47, 0.72], [0.475, 0.87]] as const) ctx.lineTo(x * w, y * h);
    ctx.fill();
    ctx.fillStyle = '#17110b';
    for (const [x, y, bw, bh] of [[0.4, 0.42, 0.007, 0.3], [0.462, 0.42, 0.007, 0.3], [0.395, 0.41, 0.08, 0.02], [0.485, 0.26, 0.009, 0.64], [0.485, 0.87, 0.075, 0.018], [0.41, 0.6, 0.03, 0.1]] as const) ctx.fillRect(x * w, y * h, bw * w, bh * h);
    for (const [x, size] of [[0.385, 0.05], [0.462, 0.065]] as const) {
      ctx.beginPath();
      ctx.arc(w * x, h * 0.88, h * size, 0, 7);
      ctx.fill();
    }
    // A docker with a clipboard.
    ctx.fillStyle = '#241910';
    ctx.beginPath();
    ctx.arc(w * 0.655, h * 0.485, h * 0.04, 0, 7);
    ctx.fill();
    for (const [x, y, bw, bh] of [[0.638, 0.53, 0.034, 0.22], [0.64, 0.74, 0.013, 0.18], [0.658, 0.74, 0.013, 0.18]] as const) ctx.fillRect(x * w, y * h, bw * w, bh * h);
    ctx.fillStyle = '#c98a2a';
    ctx.fillRect(w * 0.638, h * 0.6, w * 0.034, h * 0.035);
    rain(ctx, w, h, r, 0.35);
  },
  /** The wheelhouse of the trawler: wheel, screens and a hanging mug. */
  helm: (ctx, w, h, r) => {
    ctx.fillStyle = '#4b3318';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.55, h * 0.1, w * 0.55, '#ffcb7c', w, h);
    ctx.fillStyle = '#22170c';
    ctx.fillRect(0, h * 0.74, w, h * 0.3);
    ctx.fillStyle = '#0c1a16';
    ctx.fillRect(w * 0.1, h * 0.42, w * 0.13, h * 0.34);
    ctx.fillStyle = '#7fe3b4';
    ctx.fillRect(w * 0.115, h * 0.47, w * 0.1, h * 0.2);
    ctx.strokeStyle = '#1d1209';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.72, h * 0.3, 0, 7);
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.72);
      ctx.lineTo(w * 0.5 + Math.cos(a) * h * 0.38, h * 0.72 + Math.sin(a) * h * 0.38);
      ctx.stroke();
    }
    ctx.fillStyle = '#c14a2c';
    ctx.fillRect(w * 0.76, h * 0.2, 16, 22);
    ctx.fillStyle = '#e8d7ae';
    ctx.fillRect(w * 0.85, h * 0.12, w * 0.1, h * 0.36);
    rain(ctx, w, h, r, 0.3);
  },
  pane: (ctx, w, h, r) => {
    ctx.fillStyle = '#7a5423';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.5, h * 0.2, w * 0.7, '#ffd590', w, h);
    ctx.fillStyle = 'rgba(30,20,10,0.8)';
    ctx.fillRect(w * 0.1, h * 0.55, w * 0.35, h);
    rain(ctx, w, h, r, 0.4);
  },
  night: (ctx, w, h, r) => {
    const g = ctx.createLinearGradient(0, 0, w * 0.6, h);
    g.addColorStop(0, '#33424d');
    g.addColorStop(1, '#0c1114');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    rain(ctx, w, h, r, 0.4);
  },
};

/** Big letters painted straight on the wall. */
const company = (name: string, trade: string, colour = WHITE): Draw => (ctx, w, h) => {
  ctx.textAlign = 'center';
  ctx.fillStyle = colour;
  ctx.font = `700 ${fit(name, w, h * 0.6, true)}px Georgia, serif`;
  ctx.fillText(name, w / 2, h * 0.55, w);
  ctx.font = `700 ${h * 0.25}px ${SANS}`;
  ctx.fillText(trade.split('').join(' '), w / 2, h * 0.87, w * 0.98);
  ctx.fillRect(w * 0.02, h * 0.945, w * 0.96, 3);
};

const line = (name: string, mark: number): Draw => (ctx, w, h) => {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = h * 0.09;
  const m = h / 2;
  // A simple badge, different for every line.
  ctx.beginPath();
  if (mark === 0) for (const [x, y] of [[0.16, 0.84], [0.5, 0.16], [0.84, 0.84], [0.5, 0.6]] as const) ctx.lineTo(x * h, y * h);
  else if (mark === 1) for (let i = 0; i < 3; i++) ctx.rect(h * 0.12, h * (0.2 + i * 0.24), h * 0.76, h * 0.12);
  else if (mark === 2) for (const [x, y] of [[0.5, 0.1], [0.88, 0.5], [0.5, 0.9], [0.12, 0.5]] as const) ctx.lineTo(x * h, y * h);
  else ctx.arc(m, m, h * 0.3, 0, 7);
  if (mark === 3) ctx.stroke();
  else ctx.fill();
  ctx.font = `700 ${h * 0.74}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, h * 1.12, h * 0.53, w - h * 1.15);
};

const code = (text: string, size: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${h * 0.4}px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(text, w - 6, h * 0.4, w - 12);
  ctx.font = `700 ${h * 0.34}px ${SANS}`;
  ctx.fillText(size, w - 6, h * 0.86);
};

const poster = (back: string, ink: string, big: string, small: readonly string[]): Draw => (ctx, w, h, r) => {
  ctx.fillStyle = back;
  ctx.fillRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = `700 ${w * 0.2}px Georgia, serif`;
  big.split('/').forEach((t, i) => ctx.fillText(t, w / 2, h * (0.2 + i * 0.15)));
  ctx.fillRect(w * 0.12, h * 0.42, w * 0.76, h * 0.22);
  ctx.font = `700 ${w * 0.095}px ${SANS}`;
  small.forEach((t, i) => ctx.fillText(t, w / 2, h * (0.74 + i * 0.085)));
  ctx.fillStyle = 'rgba(50,42,30,0.35)';
  for (let i = 0; i < 9; i++) ctx.fillRect(r() * w, 0, 2 + r() * 5, h * r());
};

const notice = (back: string, ink: string, lines: readonly string[]): Draw => (ctx, w, h) => {
  ctx.fillStyle = back;
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min((h * 0.78) / lines.length, (w * 1.55) / longest);
  ctx.font = `700 ${size}px ${SANS}`;
  lines.forEach((t, i) => ctx.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
};

/** The largest letters that still fit. Capitals are about 0.74 as wide as they are high, and narrow ones 0.62. */
const fit = (text: string, w: number, h: number, serif: boolean) => Math.min(h, (w * 0.96) / (text.length * (serif ? 0.74 : 0.62)));

const plain = (text: string, colour = WHITE, font = SANS): Draw => (ctx, w, h) => {
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fit(text, w, h * 0.86, font !== SANS)}px ${font}`;
  ctx.fillText(text, w / 2, h * 0.54, w);
};

const stripes: Draw = (ctx, w, h) => {
  ctx.fillStyle = '#c99a1e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#14120e';
  for (let y = -w; y < h + w; y += w * 1.6) {
    ctx.beginPath();
    for (const [x, d] of [[0, w], [w, 0], [w, w * 0.8], [0, w * 1.8]] as const) ctx.lineTo(x, y + d);
    ctx.fill();
  }
};

/** Black marks and rust that run down a wall. */
const streaks: Draw = (ctx, w, h, r) => {
  for (let i = 0; i < 26; i++) {
    const [x, tall] = [r() * w, h * (0.3 + r() * 0.7)];
    const g = ctx.createLinearGradient(0, 0, 0, tall);
    const tone = r() > 0.6 ? '74,36,16' : '12,12,11';
    g.addColorStop(0, `rgba(${tone},${(0.3 + r() * 0.35).toFixed(2)})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + r() * 9, tall);
  }
};

export const COMPANIES = ['lakshmi', 'coldstore', 'bheemili', 'araku', 'gangamma', 'kota'] as const;
export const LINES = ['visakha', 'samudra', 'godavari', 'kalinga', 'krishna', 'vamsadhara'] as const;
const codes = ['VSKU 482 913 6', 'SMDU 207 554 1', 'GDVU 731 068 4', 'KLGU 664 120 9', 'KRSU 918 377 2', 'VMDU 350 846 7'] as const;

/** Rows of pictures: height of the row, then name, width and how to draw it. */
const ROWS: readonly (readonly [number, readonly (readonly [string, number, Draw])[]])[] = [
  [320, Object.entries(windows).map(([name, draw]) => [name, 240 as number, draw] as const).concat([['streaks', 256, streaks], ['night', 128, wide.night!], ['pane', 128, wide.pane!]])],
  [256, [
    ['bay', 640, wide.bay!], ['helm', 512, wide.helm!],
    ['fish', 180, poster('#b9ad8c', '#3a2a22', 'చేపల/సంత', ['FISH MARKET', 'EVERY DAY 5 AM'])],
    ['dance', 180, poster('#8c3d30', '#f0d060', 'సినిమా/ఈ రోజు', ['TODAY', '4 SHOWS'])],
    ['missing', 180, poster('#d2cdbd', '#22211f', 'కుక్క/పోయింది', ['LOST DOG', '"BUJJI"'])],
    ['union', 180, poster('#a02a22', '#f0e6c8', 'కార్మిక/సంఘం', ['DOCK WORKERS', 'MEETING SUNDAY'])],
    ['hazard', 40, stripes],
  ]],
  [128, [['lakshmi', 1020, company('SRI LAKSHMI & SONS', 'SHIP CHANDLERS · EST. 1887')], ['coldstore', 1020, company('VIZAG COLD STORES', 'ICE · FISH · PROVISIONS', '#d8dfe0')]]],
  [128, [['bheemili', 1020, company('BHEEMILI ROPE CO.', 'CORDAGE & CANVAS', '#e3d3a6')], ['araku', 1020, company('ARAKU TIMBER', 'TEAK, SAL & BAMBOO')]]],
  [128, [['gangamma', 1020, company('GANGAMMA & DAUGHTERS', 'NET MAKERS SINCE 1911', '#e0d9c4')], ['kota', 1020, company('KOTA VEEDHI', 'BONDED WAREHOUSE No. 4', '#d9b98c')]]],
  [112, LINES.slice(0, 3).map((name, i) => [name, 660, line(name.toUpperCase(), i)] as const)],
  [112, LINES.slice(3).map((name, i) => [name, 660, line(name.toUpperCase(), (i + 3) % 4)] as const)],
  [96, codes.map((text, i) => [`code${i}`, 336, code(text, '22G1')] as const)],
  [128, [
    ...['1', '2', '3', '4', '5', '6'].map((n) => [`n${n}`, 100, plain(n, WHITE, 'Georgia, serif')] as const),
    ['smoking', 220, notice('#a8281e', '#efe9dd', ['పొగ త్రాగరాదు', 'धूम्रपान निषेध', 'NO SMOKING'])],
    ['clear', 260, notice('#c79a22', '#17130c', ['అడ్డు పెట్టరాదు', 'रास्ता खाली रखें', 'KEEP CLEAR'])],
    ['load', 260, notice('#d9d6cb', '#26251f', ['SAFE LOAD', '40 TONNES'])],
    ['danger', 300, notice('#c79a22', '#17130c', ['ప్రమాదం', 'खतरा', 'DANGER · CRANE'])],
    ['deep', 260, notice('#d9d6cb', '#8f2119', ['లోతైన నీరు', 'गहरा पानी', 'DEEP WATER'])],
  ]],
  [96, [
    ['boat', 560, plain('SAGARA RANI', '#e8e4d4', 'Georgia, serif')], ['boatnumber', 340, plain('VSP 218')],
    ['port', 460, plain('VISAKHAPATNAM', '#e8e4d4', 'Georgia, serif')], ['harbour', 640, plain('VISAKHAPATNAM HARBOUR', '#efe6cc')],
  ]],
  [96, [
    ...LINES.map((_, i) => [`plate${i}`, 150, notice('#c9c6ba', '#23231f', [`VSP ${311 + i * 7}`])] as const),
    ['maxi', 330, notice('#d8d5ca', '#2a2822', ['MAX. GROSS 30 480 KG', 'TARE 2 230 KG'])],
    ['tag', 430, (ctx, w, h) => {
      ctx.strokeStyle = 'rgba(190,196,196,0.85)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i < 14; i++) ctx.lineTo(w * (0.05 + i * 0.066), h * (0.5 + (i % 2 ? -0.32 : 0.3) * (1 - (i % 3) * 0.25)));
      ctx.stroke();
    }],
  ]],
];

interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  draw: Draw;
}

const CELLS: ReadonlyMap<string, Cell> = (() => {
  const out = new Map<string, Cell>();
  let y = 0;
  for (const [h, row] of ROWS) {
    let x = 0;
    for (const [name, w, draw] of row) {
      out.set(name, { x, y, w, h, draw });
      x += w + 6;
    }
    if (x - 6 > SIZE) throw new Error(`Picture row at ${y} is too wide: ${x}`);
    y += h + 6;
  }
  if (y > SIZE) throw new Error('Too many pictures');
  return out;
})();

export function pictureTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  // Clear, but white, so letters have no dark edge.
  ctx.fillStyle = 'rgba(225,220,205,0.004)';
  ctx.fillRect(0, 0, SIZE, SIZE);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const { x, y, w, h, draw } of CELLS.values()) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y);
    draw(ctx, w, h, random);
    ctx.restore();
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const cellShape = (name: string) => CELLS.get(name)!.w / CELLS.get(name)!.h;

interface Look {
  /** Wear of paint, 0 to 1, or how brightly a window is lit. */
  age?: number;
  tint?: string;
  /** Pieces across, with a function that bends the sheet. */
  pieces?: number;
  bend?: (x: number, y: number) => readonly [number, number, number];
}

/** Collects pictures. All of them become one shape. */
export class Pictures {
  private readonly list: BufferGeometry[] = [];

  /** Puts a picture facing south (+Z) in the space of `matrix`. */
  put(name: string, w: number, h: number, matrix: Matrix4, { age = 0.5, tint = '#ffffff', pieces = 1, bend }: Look = {}) {
    const cell = CELLS.get(name);
    if (!cell) throw new Error(`No picture "${name}"`);
    const g = new PlaneGeometry(w, h, pieces, 1);
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const n = p.count;
    const colours = new Float32Array(n * 3);
    const c = new Color(tint);
    for (let i = 0; i < n; i++) {
      uv.setXY(i, (cell.x + 1 + uv.getX(i) * (cell.w - 2)) / SIZE, 1 - (cell.y + 1 + (1 - uv.getY(i)) * (cell.h - 2)) / SIZE);
      if (bend) {
        const [x, y, z] = bend(p.getX(i), p.getY(i));
        p.setXYZ(i, x, y, z);
      }
      c.toArray(colours, i * 3);
    }
    if (bend) g.computeVertexNormals();
    g.setAttribute('color', new Float32BufferAttribute(colours, 3));
    g.setAttribute('age', new Float32BufferAttribute(new Float32Array(n).fill(age), 1));
    this.list.push(g.applyMatrix4(matrix));
  }

  join(): BufferGeometry {
    return mergeGeometries(this.list)!;
  }
}

/** A picture's place on a wall that faces north (-Z): `x` and `y` of its middle, and the wall's `z`. */
export const northFace = (frame: Matrix4, x: number, y: number, z: number, turn = 0) =>
  frame.clone().multiply(new Matrix4().makeRotationY(Math.PI + turn).setPosition(x, y, z));
