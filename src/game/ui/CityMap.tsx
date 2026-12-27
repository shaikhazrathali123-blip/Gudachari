import type { CaseContent } from '@/content';

/** Where each district sits on the small map. */
const PLACES: Record<string, [number, number]> = { 'Old Town': [150, 84], Harbour: [262, 122] };

/** A small map of Visakhapatnam with a pin on the place this mission opened. */
export function CityMap({ next }: { next: NonNullable<CaseContent['mission']['next']> }) {
  const [x, y] = PLACES[next.district] ?? [180, 90];
  const [hx, hy] = PLACES.Harbour!;
  return (
    <figure className="city-map">
      <svg viewBox="0 0 360 180" role="img" aria-label={`Map of Visakhapatnam. ${next.place} is in ${next.district}.`}>
        <path className="land" d="M0 180V40Q60 14 130 22T250 60Q282 84 300 116T360 148V180Z" />
        <path className="streets" d="M20 150L130 60L250 132M60 70L170 150M92 96L210 62M150 38L128 168M210 62L196 170M130 60L250 74" />
        <path className="pier" d="M262 108L286 78" />
        <circle className="done" cx={hx} cy={hy - 12} r="5" />
        <text x={hx + 26} y={hy - 34}>Jetty 9</text>
        <path className="pin" d={`M${x} ${y}c-12 -15 -10 -28 0 -28s12 13 0 28Z`} />
        <text className="new" x={x - 14} y={y - 20} textAnchor="end">{next.district}</text>
      </svg>
      <figcaption>
        <strong>New on your map: {next.place}</strong>
        <br />
        {next.address}, {next.district}
      </figcaption>
    </figure>
  );
}
