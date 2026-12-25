import { heightAt } from '../world/city';
import { findRoute, routeLength, type RoutePoint } from '../world/routes';

export interface Place {
  x: number;
  z: number;
}

/** The way to the marker. A plain object, because it changes many times a second and must not re-render React. */
export interface Navigation {
  marker: Place | null;
  /** From the road beside the player to the road beside the marker. Empty without a marker. */
  points: RoutePoint[];
  /** Metres left along the route. */
  left: number;
  /** The last marker was reached. Stays true until a new marker is set. */
  arrived: boolean;
  /** When and where the route was last worked out, and when the marker was set. */
  plannedAt: number;
  setAt: number;
  from: RoutePoint;
}

/** Metres from the goal that count as being there. */
export const ARRIVE = 12;
/** Metres from the route before a new one is worked out. A road with its pavements is 16 m wide. */
export const OFF_ROUTE = 18;
/** Least time between two new routes to the same marker. */
export const REPLAN_MS = 400;
/** After a save is loaded, the player's place can be one frame behind the marker. */
const SETTLE_MS = 250;
/** The hill bulges up to 5 m above the straight line between crossings. Tunnels lie 8 m below the street. */
const SAME_LEVEL = 6;
/** Only this much of the route ahead is searched, so a later part passing close by is not mistaken for the next. */
const LOOK_AHEAD = 80;
/** A player off the road gets a new route only after moving this far. */
const MOVED = 4;

export function createNavigation(): Navigation {
  return { marker: null, points: [], left: 0, arrived: false, plannedAt: 0, setAt: 0, from: { x: 0, y: 0, z: 0 } };
}

/** The route shown on both maps. */
export const navigation = createNavigation();

/** The nearest place on the route, reused for every search. */
const hit = { segment: 0, x: 0, y: 0, z: 0, distance: Infinity };

function searchRoute(points: readonly RoutePoint[], at: RoutePoint): void {
  hit.distance = Infinity;
  let ahead = 0;
  for (let i = 0; i + 1 < points.length && ahead <= LOOK_AHEAD; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const flat = dx * dx + dz * dz;
    const t = flat === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.z - a.z) * dz) / flat));
    const y = a.y + (b.y - a.y) * t;
    const distance = Math.hypot(at.x - a.x - dx * t, at.z - a.z - dz * t);
    if (distance < hit.distance && Math.abs(at.y - y) < SAME_LEVEL) {
      hit.segment = i;
      hit.x = a.x + dx * t;
      hit.y = y;
      hit.z = a.z + dz * t;
      hit.distance = distance;
    }
    ahead += Math.sqrt(flat);
  }
}

function plan(nav: Navigation, marker: Place, at: RoutePoint, now: number): void {
  nav.points = findRoute(at, marker);
  nav.left = routeLength(nav.points);
  nav.plannedAt = now;
  nav.from.x = at.x;
  nav.from.y = at.y;
  nav.from.z = at.z;
}

const near = (x: number, y: number, z: number, at: RoutePoint) =>
  Math.hypot(at.x - x, at.z - z) <= ARRIVE && Math.abs(at.y - y) < SAME_LEVEL;

/** True when the player is at the marker, or at the end of the road to it. */
export function isThere(nav: Navigation, at: RoutePoint): boolean {
  const { marker, points } = nav;
  if (!marker) return false;
  const end = points[points.length - 1];
  return near(marker.x, heightAt(marker.x, marker.z), marker.z, at) || (end !== undefined && near(end.x, end.y, end.z, at));
}

/**
 * Brings the route up to date. `now` is in milliseconds. Returns true on arrival, and the caller then clears the marker.
 * Creates nothing new unless a route has to be worked out.
 */
export function follow(nav: Navigation, marker: Place | null, at: RoutePoint, now: number): boolean {
  if (marker !== nav.marker) {
    nav.marker = marker;
    if (!marker) {
      nav.points = [];
      nav.left = 0;
      return false;
    }
    nav.arrived = false;
    nav.setAt = now;
    plan(nav, marker, at, now);
    return false;
  }
  if (!marker) return false;

  searchRoute(nav.points, at);
  if (hit.distance > OFF_ROUTE) {
    const moved = Math.hypot(at.x - nav.from.x, at.y - nav.from.y, at.z - nav.from.z);
    if (moved > MOVED && now - nav.plannedAt >= REPLAN_MS) plan(nav, marker, at, now);
  } else {
    for (let n = hit.segment; n > 0; n--) nav.points.shift();
    const first = nav.points[0]!;
    first.x = hit.x;
    first.y = hit.y;
    first.z = hit.z;
    nav.left = routeLength(nav.points);
  }
  if (now - nav.setAt < SETTLE_MS || !isThere(nav, at)) return false;
  nav.arrived = true;
  return true;
}
