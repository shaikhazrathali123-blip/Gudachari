/** Decides how sharp the picture should be, once a second, from the frame rate alone. */

const BEST_FPS = 60;
/** Below this part of the goal is slow, and above the other is smooth. */
const SLOW = 55 / 60;
const SMOOTH = 58 / 60;
/** Seconds of smooth play before trying a sharper picture. Doubles each time that turns out to be too much. */
const PATIENCE = 12;

export interface Sharpness {
  /** Part of the full sharpness in use, up to 1. */
  scale: number;
  /** The frame rate to aim for. Lower than 60 once that is found to be out of reach. */
  goal: number;
  slow: number;
  smooth: number;
  patience: number;
  raised: boolean;
}

export const sharpest = (): Sharpness => ({ scale: 1, goal: BEST_FPS, slow: 0, smooth: 0, patience: PATIENCE, raised: false });

export function adjust(s: Sharpness, fps: number, lowest: number): Sharpness {
  // The limit is gone, for example because the laptop was plugged in.
  const goal = s.goal < BEST_FPS && fps > s.goal * 1.15 ? BEST_FPS : s.goal;
  const n: Sharpness = { ...s, goal, slow: fps < goal * SLOW ? s.slow + 1 : 0, smooth: fps > goal * SMOOTH ? s.smooth + 1 : 0 };
  if (n.slow >= 2) {
    n.slow = n.smooth = 0;
    if (n.raised) n.patience *= 2;
    n.raised = false;
    if (n.scale > lowest + 0.01) {
      n.scale = Math.max(lowest, n.scale * Math.max(0.75, Math.sqrt(fps / goal)));
    } else if (goal === BEST_FPS) {
      // 60 is out of reach. Aim for what was reached, and find the sharpest picture that keeps it:
      // when the browser is holding the rate back (to save power, for example), that is the full one.
      n.goal = fps;
      n.scale = 1;
    }
  } else if (n.smooth >= n.patience && n.scale < 1) {
    n.smooth = 0;
    n.scale = Math.min(1, n.scale * 1.12);
    n.raised = true;
  }
  return n;
}
