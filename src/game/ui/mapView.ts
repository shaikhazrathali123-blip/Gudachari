import { CITY, type DistrictId, DISTRICT_NAMES, LANDMARKS, PIER_DECK, type Rect, districtAt } from '../world/city';

/** Turning places in the city into places on a map and back. North (-z) is up. */

export interface Size {
  w: number;
  h: number;
}
/** What the full map shows: the place in the middle, and pixels per metre. */
export interface View {
  x: number;
  z: number;
  scale: number;
}
export interface Spot {
  x: number;
  y: number;
}

/** Everything the maps cover: the city, the pier and some of the bay. */
export const MAP_AREA: Rect = { x0: -410, z0: -100, x1: 410, z1: 810 };
const MAX_SCALE = 4;

export const toScreen = (v: View, s: Size, x: number, z: number): Spot => ({
  x: s.w / 2 + (x - v.x) * v.scale,
  y: s.h / 2 + (z - v.z) * v.scale,
});

export const toWorld = (v: View, s: Size, x: number, y: number) => ({
  x: v.x + (x - s.w / 2) / v.scale,
  z: v.z + (y - s.h / 2) / v.scale,
});

/** The scale at which the whole city just fits. */
export const fitScale = (s: Size) => Math.min(s.w / (MAP_AREA.x1 - MAP_AREA.x0), s.h / (MAP_AREA.z1 - MAP_AREA.z0));

/** Keeps the middle where the map fills the screen, or centres the map when it is smaller than the screen. */
function clampAxis(v: number, from: number, to: number, shown: number): number {
  if (shown >= to - from) return (from + to) / 2;
  return Math.min(to - shown / 2, Math.max(from + shown / 2, v));
}

export function clampView(v: View, s: Size): View {
  const fit = fitScale(s);
  const scale = Math.min(Math.max(MAX_SCALE, fit), Math.max(fit, v.scale));
  return {
    x: clampAxis(v.x, MAP_AREA.x0, MAP_AREA.x1, s.w / scale),
    z: clampAxis(v.z, MAP_AREA.z0, MAP_AREA.z1, s.h / scale),
    scale,
  };
}

export const wholeCity = (s: Size): View => clampView({ x: 0, z: 0, scale: 0 }, s);

export const panBy = (v: View, s: Size, dx: number, dy: number): View =>
  clampView({ ...v, x: v.x - dx / v.scale, z: v.z - dy / v.scale }, s);

/** Zooms so that the place under (x, y) stays there, as far as the edges allow. */
export function zoomAt(v: View, s: Size, x: number, y: number, factor: number): View {
  const { scale } = clampView({ ...v, scale: v.scale * factor }, s);
  const p = toWorld(v, s, x, y);
  return clampView({ x: p.x - (x - s.w / 2) / scale, z: p.z - (y - s.h / 2) / scale, scale }, s);
}

/** The nearest dry place inside the city walls or on the pier. */
export function onLand(x: number, z: number): { x: number; z: number } {
  const inside = (r: Rect) => ({ x: Math.min(r.x1, Math.max(r.x0, x)), z: Math.min(r.z1, Math.max(r.z0, z)) });
  const city = inside(CITY);
  const pier = inside(PIER_DECK);
  return Math.hypot(pier.x - x, pier.z - z) < Math.hypot(city.x - x, city.z - z) ? pier : city;
}

/**
 * Where something `dx` metres east and `dz` metres south of the player goes on the minimap, from its middle.
 * The map turns with the camera, so the way she looks is up. Far things stop at the rim. Writes to `out`.
 */
export function onMinimap(dx: number, dz: number, yaw: number, scale: number, rim: number, out: Spot): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  out.x = (dx * cos - dz * sin) * scale;
  out.y = (dx * sin + dz * cos) * scale;
  const far = Math.hypot(out.x, out.y);
  if (far <= rim) return;
  out.x *= rim / far;
  out.y *= rim / far;
}

/** A name for a marker: the landmark it is on, or its district. */
export function placeName(x: number, z: number): string {
  const l = LANDMARKS.find((m) => Math.abs(m.x - x) <= m.clear && Math.abs(m.z - z) <= m.clear);
  return l?.name ?? DISTRICT_NAMES[districtAt(x, 0, z)];
}

export const metres = (m: number) => (m < 995 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

// ---------------------------------------------------------------- labels

export interface MapLabel {
  text: string;
  x: number;
  z: number;
  kind: 'landmark' | 'area';
}

const AREA_PLACES: Record<DistrictId, readonly [number, number]> = {
  harbour: [-240, 140],
  'old-town': [-240, 400],
  docklands: [240, 330],
  civic: [240, 550],
  heights: [-237, 550],
  tunnels: [47, 245],
};

/** In order of importance. A label with no room is left out. */
export const LABELS: readonly MapLabel[] = [
  ...LANDMARKS.map((l): MapLabel => ({ text: l.name, x: l.x, z: l.z, kind: 'landmark' })),
  ...Object.entries(AREA_PLACES).map(([id, [x, z]]): MapLabel => ({ text: DISTRICT_NAMES[id as DistrictId], x, z, kind: 'area' })),
  { text: 'Jetty 9', x: 0, z: -45, kind: 'landmark' },
  { text: 'Bay of Bengal', x: -240, z: -60, kind: 'area' },
];

export const LABEL_HEIGHT = 16;
const GAP = 3;

export interface PlacedLabel extends Spot {
  label: MapLabel;
  w: number;
}

/** Finds a place for each label so that none overlap. (x, y) is the middle of the text. */
export function placeLabels(view: View, size: Size, measure: (label: MapLabel) => number): PlacedLabel[] {
  const out: PlacedLabel[] = [];
  for (const label of LABELS) {
    const p = toScreen(view, size, label.x, label.z);
    if (p.x < 0 || p.y < 0 || p.x > size.w || p.y > size.h) continue;
    const w = measure(label);
    const side = w / 2 + 11;
    const tries =
      label.kind === 'landmark'
        ? [[0, 16], [0, -16], [side, 0], [-side, 0]]
        : [[0, 0], [0, LABEL_HEIGHT], [0, -LABEL_HEIGHT], [0, LABEL_HEIGHT * 2], [0, -LABEL_HEIGHT * 2]];
    for (const [dx, dy] of tries) {
      // Names near the edge slide inwards.
      const x = Math.min(size.w - w / 2 - GAP, Math.max(w / 2 + GAP, p.x + dx!));
      const y = Math.min(size.h - LABEL_HEIGHT / 2, Math.max(LABEL_HEIGHT / 2, p.y + dy!));
      if (out.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + GAP && Math.abs(o.y - y) < LABEL_HEIGHT)) continue;
      out.push({ label, x, y, w });
      break;
    }
  }
  return out;
}
