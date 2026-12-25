import {
  BUILDINGS, CHAMBER, CITY, CONTAINERS, type DistrictId, DISTRICTS, EDGES, HILL, HOLES, LANDMARKS, NODES, PIER_DECK,
  ROAD_HALF, type Rect, XS, ZS, blockColourIndex,
} from '../world/city';
import type { RoutePoint } from '../world/routes';
import { MAP_AREA } from './mapView';

type Ctx = CanvasRenderingContext2D;

export const MAP_COLOURS = {
  water: '#10222f',
  outside: '#0b1016',
  land: '#27303a',
  road: '#77858f',
  tunnel: '#8fe3d0',
  route: '#f0c35a',
  player: '#ffffff',
  vehicle: '#7cc8ff',
  dark: '#0e1319',
  ink: '#eef1f4',
} as const;

const TINTS: Record<DistrictId, string> = {
  harbour: '#23435a',
  'old-town': '#54402f',
  docklands: '#54342f',
  civic: '#343c63',
  heights: '#2c4d38',
  tunnels: '#27303a',
};

const fill = (ctx: Ctx, r: Rect) => ctx.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);

function roads(ctx: Ctx, under: boolean): void {
  ctx.beginPath();
  for (const e of EDGES) {
    if (e.under !== under) continue;
    ctx.moveTo(NODES[e.a]!.x, NODES[e.a]!.z);
    ctx.lineTo(NODES[e.b]!.x, NODES[e.b]!.z);
  }
  ctx.stroke();
}

/** Draws everything that never changes, in metres. The caller sets the position and scale first. */
export function drawCity(ctx: Ctx): void {
  const c = MAP_COLOURS;
  ctx.fillStyle = c.outside;
  fill(ctx, MAP_AREA);
  ctx.fillStyle = c.water;
  fill(ctx, { ...MAP_AREA, z1: 0 });
  ctx.fillStyle = c.land;
  fill(ctx, CITY);
  for (let j = -1; j < ZS.length - 1; j++) {
    for (let i = 0; i < XS.length - 1; i++) {
      ctx.fillStyle = TINTS[DISTRICTS[blockColourIndex(i, j)]!];
      fill(ctx, { x0: XS[i]!, x1: XS[i + 1]!, z0: j < 0 ? 0 : ZS[j]!, z1: ZS[j + 1]! });
    }
  }

  // The hill gets lighter towards the top.
  ctx.fillStyle = 'rgb(255 255 255 / 0.07)';
  for (const part of [0.9, 0.65, 0.4, 0.18]) {
    ctx.beginPath();
    ctx.arc(HILL.x, HILL.z, HILL.radius * part, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = c.road;
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.lineCap = 'round';
  roads(ctx, false);
  ctx.fillStyle = '#9a8468';
  fill(ctx, PIER_DECK);

  ctx.fillStyle = 'rgb(255 255 255 / 0.2)';
  for (const list of [BUILDINGS, CONTAINERS]) for (const b of list) ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
  ctx.fillStyle = '#d5dbe0';
  for (const l of LANDMARKS) for (const p of l.parts) ctx.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d);

  ctx.fillStyle = c.dark;
  for (const h of HOLES) fill(ctx, h);
  ctx.strokeStyle = c.tunnel;
  ctx.lineWidth = 4;
  ctx.lineCap = 'butt';
  ctx.setLineDash([10, 7]);
  roads(ctx, true);
  ctx.strokeRect(CHAMBER.x - CHAMBER.half, CHAMBER.z - CHAMBER.half, CHAMBER.half * 2, CHAMBER.half * 2);
  ctx.setLineDash([]);
}

/** Draws the route in metres, `width` metres wide. */
export function drawRoute(ctx: Ctx, points: readonly RoutePoint[], width: number): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.z);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]!.x, points[i]!.z);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = MAP_COLOURS.dark;
  ctx.lineWidth = width * 1.7;
  ctx.stroke();
  ctx.strokeStyle = MAP_COLOURS.route;
  ctx.lineWidth = width;
  ctx.stroke();
}

// The signs below are drawn round (x, y) in screen pixels.

function finish(ctx: Ctx, colour: string): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = MAP_COLOURS.dark;
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.fill();
}

/** An arrow pointing up, turned clockwise by `turn`. */
export function drawPlayer(ctx: Ctx, x: number, y: number, turn: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  finish(ctx, MAP_COLOURS.player);
  ctx.restore();
}

export function drawVehicle(ctx: Ctx, x: number, y: number): void {
  ctx.beginPath();
  ctx.rect(x - 4, y - 4, 8, 8);
  finish(ctx, MAP_COLOURS.vehicle);
}

/** A ring with a dot, so its middle is the exact place. */
export function drawMarker(ctx: Ctx, x: number, y: number): void {
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  finish(ctx, MAP_COLOURS.route);
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fillStyle = MAP_COLOURS.dark;
  ctx.fill();
}

export function drawText(ctx: Ctx, text: string, x: number, y: number, colour: string): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = MAP_COLOURS.dark;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}
