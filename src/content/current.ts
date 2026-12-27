export interface Film {
  video: string;
  poster: string;
  /** Minutes and seconds, as shown. */
  length: string;
}

/** The case on the title page. When a new mission is released, change this and nothing else on that page. */
export const CURRENT = {
  id: 'ninth-line',
  title: 'The Ninth Line',
  teaser: 'A reporter is found kneeling on Jetty 9, with nine lines painted behind him. He did not kneel down by himself.',
  /** A wide and a tall picture from inside the mission. */
  scene: { wide: '/assets/art/pier-wide.webp', tall: '/assets/art/pier-tall.webp' },
  /** Shown below the start button. Use undefined for a case without one. */
  trailer: { video: '/assets/trailers/ninth-line.mp4', poster: '/assets/trailers/ninth-line.webp', length: '1:00' } as Film | undefined,
  question: 'Who killed Kiran Murthy?',
  /** The pictures are public/assets/art/suspects/<id>.webp, made by blender/art/make_art.py. */
  suspects: [
    { id: 'walt', name: 'Simhadri Appanna', role: 'Fisherman' },
    { id: 'mina', name: 'Meena Vasu', role: 'Photographer' },
    { id: 'otto', name: 'Paidi Raju', role: 'Night watchman' },
    { id: 'nora', name: 'Nirmala Devi', role: 'City tide engineer' },
  ],
} as const;
