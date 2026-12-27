import type { GhostScene } from '@/content/schema';

/** The night being rebuilt. Read every frame, so it lives outside React. While `on`, the rain hangs in the air. */
export const night = { on: false, scene: 'wait' as GhostScene | 'wait', time: 0 };

/** How long each scene is, and when Rhea says what she thinks of it. */
export const SCENE_SECONDS: Record<GhostScene, number> = {
  fall: 6.5, sea: 5.5, wall: 6.5, climb: 6, boat: 5.5, winch: 7, run: 4.5, slump: 6, stay: 4.5, whole: 17,
};

export function playNight(scene: GhostScene | 'wait'): void {
  night.scene = scene;
  night.time = 0;
}
