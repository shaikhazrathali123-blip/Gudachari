const ICONS = {
  focus: 'M12 5C7 5 3.5 9 2 12c1.5 3 5 7 10 7s8.5-4 10-7c-1.5-3-5-7-10-7Zm0 3.8a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Z',
  crouch: 'M14 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM12.5 9 8 12.5l5 2.5-1 5.5M8 12.5 6.5 17 3.5 20.5M12.5 9l4 3 3.5-.5',
  walk: 'M13 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM12 9.5l-1 5 3 3 1 4M11 14.5 9.5 18 7 21M12 9.5l-3.5 2L8 14.5M12.5 10.5l2 2.5 3 .5',
  shove: 'M3 12h9M9 8.5l3.5 3.5L9 15.5M15 5v14M18.5 7.5v9M21.5 10v4',
  hand: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11V5a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1c-3 0-4.5-1.5-6-4l-2.5-4c-.8-1.5 1-2.5 2-1.5L7 13',
  arrest: 'M7 10a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm10 0a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM7 10V7h3m7 3V7h-3M10 5.5h4v3h-4Z',
  fire: 'M12 3v5m0 8v5M3 12h5m8 0h5M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z',
  board: 'M3.5 5h17v14h-17ZM7 9h3.5v3H7Zm7 3.5h3.5v3H14ZM10.5 10.5l3.5 3',
  map: 'M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20ZM9 4v13.5M15 6.5V20',
  pause: 'M8.5 5v14M15.5 5v14',
  lock: 'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  exit: 'M13 4H5v16h8M10 12h10M16.5 8.5 20 12l-3.5 3.5',
  left: 'M15 4.5 7.5 12l7.5 7.5',
  right: 'm9 4.5 7.5 7.5L9 19.5',
  up: 'M4.5 15 12 7.5l7.5 7.5',
  down: 'M4.5 9 12 16.5 19.5 9',
  handbrake: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM10 16V8h2.5a2.3 2.3 0 0 1 0 4.7H10',
} as const;

export type IconName = keyof typeof ICONS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={ICONS[name]} />
  </svg>
);
