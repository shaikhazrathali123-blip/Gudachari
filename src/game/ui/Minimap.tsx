'use client';

import { useEffect, useRef } from 'react';
import { follow, navigation } from '../core/navigation';
import { readout as r } from '../core/readout';
import { type CarLink, session } from '../core/session';
import { useGame } from '../core/store';
import { DISTRICT_NAMES, type DistrictId, districtAt } from '../world/city';
import './map.css';
import { MAP_COLOURS, drawCity, drawMarker, drawPlayer, drawRoute, drawText, drawVehicle } from './mapDraw';
import { MAP_AREA, type Spot, onMinimap } from './mapView';

/** Metres from the middle of the map to its rim. */
const RANGE = 110;
/** Pixels per metre in the picture of the city drawn ahead of time. */
const DETAIL = 1.5;
/** Up to 30 times a second. Slightly under a 30th, so timer rounding does not skip a frame. */
const FRAME_MS = 1000 / 30 - 3;
/** A border runs down the middle of a road, so a district counts only after this long in it. */
const ENTERED_MS = 1000;
const NOTICE_MS = 3500;

/** The last district named. Kept while other screens are open, so closing one does not name it again. */
let named: DistrictId | null = null;

function drawAhead(): HTMLCanvasElement {
  const city = document.createElement('canvas');
  city.width = (MAP_AREA.x1 - MAP_AREA.x0) * DETAIL;
  city.height = (MAP_AREA.z1 - MAP_AREA.z0) * DETAIL;
  const ctx = city.getContext('2d')!;
  ctx.setTransform(DETAIL, 0, 0, DETAIL, -MAP_AREA.x0 * DETAIL, -MAP_AREA.z0 * DETAIL);
  drawCity(ctx);
  return city;
}

/** The small map in the corner, with the route to the marker. */
export function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const gauges = useRef<HTMLParagraphElement>(null);
  const debug = useGame((s) => s.debug);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const city = drawAhead();
    const spot: Spot = { x: 0, y: 0 };
    let width = 0;
    let ratio = 1;
    const measure = () => {
      width = el.clientWidth;
      ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = el.height = Math.round(width * ratio);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();

    let fade: Animation | undefined;
    const say = (text: string) => {
      notice.current!.textContent = text;
      fade?.cancel();
      fade = notice.current!.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.1, 0.8, 1] }, NOTICE_MS);
    };

    let scale = 1;
    let driving = false;
    const vehicle = (link: CarLink) => {
      if (driving && link === session.car) return;
      const dx = link.drawn.x - r.x;
      const dz = link.drawn.z - r.z;
      if (Math.hypot(dx, dz) > RANGE + 10) return;
      onMinimap(dx, dz, r.yaw, scale, Infinity, spot);
      drawVehicle(ctx, spot.x, spot.y);
    };

    const draw = () => {
      scale = width / 2 / RANGE;
      const middle = el.width / 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = MAP_COLOURS.outside;
      ctx.fillRect(0, 0, el.width, el.height);
      // In metres, turned so that the way the camera looks is up.
      ctx.setTransform(ratio, 0, 0, ratio, middle, middle);
      ctx.rotate(r.yaw);
      ctx.scale(scale, scale);
      ctx.translate(-r.x, -r.z);
      ctx.drawImage(city, MAP_AREA.x0, MAP_AREA.z0, MAP_AREA.x1 - MAP_AREA.x0, MAP_AREA.z1 - MAP_AREA.z0);
      drawRoute(ctx, navigation.points, 4 / scale);

      // In screen pixels from the middle.
      ctx.setTransform(ratio, 0, 0, ratio, middle, middle);
      session.vehicles.forEach(vehicle);
      const { marker } = navigation;
      if (marker) {
        onMinimap(marker.x - r.x, marker.z - r.z, r.yaw, scale, width / 2 - 12, spot);
        drawMarker(ctx, spot.x, spot.y);
      }
      drawPlayer(ctx, 0, 0, 0);
      onMinimap(0, -1e4, r.yaw, scale, width / 2 - 11, spot);
      ctx.font = '700 13px system-ui, "Segoe UI", sans-serif';
      drawText(ctx, 'N', spot.x, spot.y, MAP_COLOURS.ink);
    };

    let speed = -1;
    let condition = -1;
    const showGauges = () => {
      const kmh = driving ? Math.round(Math.abs(r.speed) * 3.6) : -1;
      const whole = driving ? Math.round((1 - r.damage) * 100) : -1;
      if (kmh === speed && whole === condition) return;
      speed = kmh;
      condition = whole;
      gauges.current!.textContent = driving ? `${kmh} km/h\nCondition ${whole}%` : '';
    };

    let entered = named;
    let enteredAt = 0;
    const nameDistrict = (now: number) => {
      const here = districtAt(r.x, r.y, r.z);
      if (here !== entered) {
        entered = here;
        enteredAt = now;
      }
      if (here === named || now - enteredAt < ENTERED_MS) return;
      named = here;
      say(DISTRICT_NAMES[here]);
    };

    let id = 0;
    let last = 0;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (now - last < FRAME_MS || width === 0) return;
      last = now;
      const game = useGame.getState();
      driving = game.driving;
      if (follow(navigation, game.marker, r, now)) {
        game.set({ marker: null });
        follow(navigation, null, r, now);
        say('You have arrived');
      }
      draw();
      showGauges();
      nameDistrict(now);
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      watch.disconnect();
      fade?.cancel();
      el.width = el.height = 0;
      city.width = city.height = 0;
    };
  }, []);

  return (
    <div className={debug ? 'minimap with-debug' : 'minimap'}>
      <p ref={notice} className="notice" aria-live="polite" />
      <canvas ref={canvas} aria-hidden />
      <p ref={gauges} className="gauges" />
    </div>
  );
}
