import type { CURRENT } from '@/content/current';
import type { UpcomingId } from '@/content/upcoming';

export type PosterId = UpcomingId | (typeof CURRENT)['id'];

/** The poster of a case, from public/assets/art/posters. Those of coming cases are made by blender/art/make_art.py. */
export function Poster({ id }: { id: PosterId }) {
  return <img className="poster" src={`/assets/art/posters/${id}.webp`} width={600} height={800} alt="" loading="lazy" />;
}
