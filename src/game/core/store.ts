import { create } from 'zustand';
import type { LevelId } from '@/content/schema';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { ACTIONS, type Action, type Bindings, DEFAULT_BINDINGS, completeBindings, rebind } from './bindings';

export type Phase = 'loading' | 'ready' | 'playing' | 'paused';
export type Panel = 'intro' | 'inspect' | 'talk' | 'board' | 'map' | 'ending';
export type Target = { kind: 'clue' | 'person' | 'car'; id: string };

/** True on phones and tablets, where a finger is the main pointer. */
const TOUCH_FIRST = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;

interface GameState {
  /** Show on-screen controls. Follows whichever was used last, fingers or keys. */
  touch: boolean;
  phase: Phase;
  /** A screen open over the world. The world stands still behind it. */
  panel: Panel | null;
  /** The place that is built right now. */
  level: LevelId;
  /** Pixels drawn per screen pixel. Lowered by itself on slow computers. */
  dpr: number;
  /** True while Rhea is at the wheel. */
  driving: boolean;
  /** Where the player wants to go, chosen on the city map. */
  marker: { x: number; z: number } | null;
  /** Police heat, from 0 to 3. */
  heat: number;
  /** From 0 to 100. */
  health: number;
  ammo: number;
  /** The clue open in the inspect screen. */
  inspecting: string | null;
  /** What the interact key would use now. */
  target: Target | null;
  /** Live number for the current objective, such as seconds left. */
  meter: string | null;
  /** The last thought already shown. */
  seenThought: number;
  saveFailed: boolean;
  debug: boolean;
  set: (next: Partial<Omit<GameState, 'set'>>) => void;
}

export const useGame = create<GameState>()((set) => ({
  touch: TOUCH_FIRST,
  phase: 'loading',
  panel: null,
  level: 'pier-9',
  dpr: 1,
  driving: false,
  marker: null,
  heat: 0,
  health: 100,
  ammo: 12,
  inspecting: null,
  target: null,
  meter: null,
  seenThought: 0,
  saveFailed: false,
  debug: false,
  set: (next) => set(next),
}));

/** True while the world is running and the player is in control. */
export function isLive(): boolean {
  const { phase, panel } = useGame.getState();
  return phase === 'playing' && panel === null;
}

interface SettingsData {
  sensitivity: number;
  invertY: boolean;
  brightFocus: boolean;
  /** Fewer pixels and softer shadows, for phones and slow computers. */
  lightGraphics: boolean;
  /** Sound volume, from 0 to 1. */
  volume: number;
  bindings: Bindings;
}

interface SettingsState extends SettingsData {
  setSensitivity: (value: number) => void;
  setInvertY: (value: boolean) => void;
  setBrightFocus: (value: boolean) => void;
  setLightGraphics: (value: boolean) => void;
  setVolume: (value: number) => void;
  bind: (action: Action, key: string) => void;
  reset: () => void;
}

const DEFAULT_SETTINGS: SettingsData = {
  sensitivity: 1,
  invertY: false,
  brightFocus: false,
  lightGraphics: TOUCH_FIRST,
  volume: 0.6,
  bindings: DEFAULT_BINDINGS,
};

/** Each damaged or missing setting falls back to its default on its own. */
const savedSettings = z.object({
  sensitivity: z.number().min(0.2).max(3).catch(DEFAULT_SETTINGS.sensitivity),
  invertY: z.boolean().catch(false),
  brightFocus: z.boolean().catch(false),
  lightGraphics: z.boolean().catch(TOUCH_FIRST),
  volume: z.number().min(0).max(1).catch(DEFAULT_SETTINGS.volume),
  bindings: z.partialRecord(z.enum(ACTIONS), z.string().min(1)).catch({}).transform(completeBindings),
});

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setSensitivity: (sensitivity) => set({ sensitivity }),
      setInvertY: (invertY) => set({ invertY }),
      setBrightFocus: (brightFocus) => set({ brightFocus }),
      setLightGraphics: (lightGraphics) => set({ lightGraphics }),
      setVolume: (volume) => set({ volume }),
      bind: (action, key) => set((s) => ({ bindings: rebind(s.bindings, action, key) })),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'ninth-tide-settings',
      version: 1,
      partialize: ({ sensitivity, invertY, brightFocus, lightGraphics, volume, bindings }) => ({
        sensitivity,
        invertY,
        brightFocus,
        lightGraphics,
        volume,
        bindings,
      }),
      merge: (saved, current) => {
        const parsed = savedSettings.safeParse(saved);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
