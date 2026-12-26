/** The case on the title page. When a new mission is released, change this and nothing else on that page. */
export const CURRENT = {
  id: 'ninth-line',
  title: 'The Ninth Line',
  teaser: 'A reporter is found kneeling on Pier 9, with nine lines painted behind him. He did not kneel down by himself.',
  /** A wide and a tall picture from inside the mission. */
  scene: { wide: '/assets/art/pier-wide.webp', tall: '/assets/art/pier-tall.webp' },
  question: 'Who killed Ilan Mercer?',
  /** The pictures are public/assets/art/suspects/<id>.webp, made by blender/art/make_art.py. */
  suspects: [
    { id: 'walt', name: 'Walt Dekker', role: 'Fisherman' },
    { id: 'mina', name: 'Mina Voss', role: 'Photographer' },
    { id: 'otto', name: 'Otto Pell', role: 'Night watchman' },
    { id: 'nora', name: 'Nora Strand', role: 'City tide engineer' },
  ],
} as const;
