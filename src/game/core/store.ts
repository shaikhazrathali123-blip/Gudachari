import { create } from 'zustand';
import type { LevelId } from '@/content/schema';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import type { Auto } from './input';
import { FASTEST_WALK, PLAYER } from '../player/playerSim';
import { ACTIONS, type Action, type Bindings, DEFAULT_BINDINGS, completeBindings, rebind } from './bindings';

export type Phase = 'loading' | 'ready' | 'playing' | 'paused';
export type Panel = 'opening' | 'intro' | 'inspect' | 'talk' | 'board' | 'map' | 'choice' | 'credits' | 'faceoff' | 'photo' | 'match' | 'watch' | 'night' | 'ending' | 'failed';
export type Target = { kind: 'clue' | 'person' | 'car' | 'spot'; id: string };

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
  /** True while Riya is at the wheel. */
  driving: boolean;
  /** Riya going forward by herself. */
  auto: Auto;
  /** Where the player wants to go, chosen on the city map. */
  marker: { x: number; z: number } | null;
  /** Police heat, from 0 to 3. */
  heat: number;
  /** From 0 to 100. */
  health: number;
  ammo: number;
  /** Why the mission failed, shown in the failed screen. Never saved. */
  failure: string | null;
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
  auto: 'off',
  marker: null,
  heat: 0,
  health: 100,
  ammo: 12,
  failure: null,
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

/** What people speak: Telugu in English letters, or English. */
export type Language = 'te' | 'en';

interface SettingsData {
  language: Language;
  sensitivity: number;
  invertY: boolean;
  brightFocus: boolean;
  /** Fewer pixels and softer shadows, for phones and slow computers. */
  lightGraphics: boolean;
  /** Sound volume, from 0 to 1. */
  volume: number;
  /** How loud the rain is within that, from 0 to 1. */
  rain: number;
  /** Metres per second. */
  walkSpeed: number;
  /** Size of the on-screen buttons. 1 is normal. */
  buttonSize: number;
  /** A short buzz when an on-screen button is pressed, on phones that can. */
  vibration: boolean;
  bindings: Bindings;
}

interface SettingsState extends SettingsData {
  setLanguage: (value: Language) => void;
  setSensitivity: (value: number) => void;
  setInvertY: (value: boolean) => void;
  setBrightFocus: (value: boolean) => void;
  setLightGraphics: (value: boolean) => void;
  setVolume: (value: number) => void;
  setRain: (value: number) => void;
  setWalkSpeed: (value: number) => void;
  setButtonSize: (value: number) => void;
  setVibration: (value: boolean) => void;
  bind: (action: Action, key: string) => void;
  reset: () => void;
}

const DEFAULT_SETTINGS: SettingsData = {
  language: 'te',
  sensitivity: 1,
  invertY: false,
  brightFocus: false,
  lightGraphics: TOUCH_FIRST,
  volume: 0.6,
  rain: 0.5,
  walkSpeed: PLAYER.walkSpeed,
  buttonSize: 1,
  vibration: true,
  bindings: DEFAULT_BINDINGS,
};

/** Each damaged or missing setting falls back to its default on its own. */
const savedSettings = z.object({
  language: z.enum(['te', 'en']).catch(DEFAULT_SETTINGS.language),
  sensitivity: z.number().min(0.2).max(3).catch(DEFAULT_SETTINGS.sensitivity),
  invertY: z.boolean().catch(false),
  brightFocus: z.boolean().catch(false),
  lightGraphics: z.boolean().catch(TOUCH_FIRST),
  volume: z.number().min(0).max(1).catch(DEFAULT_SETTINGS.volume),
  rain: z.number().min(0).max(1).catch(DEFAULT_SETTINGS.rain),
  walkSpeed: z.number().min(PLAYER.walkSpeed).max(FASTEST_WALK).catch(DEFAULT_SETTINGS.walkSpeed),
  buttonSize: z.number().min(0.8).max(1.2).catch(1),
  vibration: z.boolean().catch(true),
  bindings: z.partialRecord(z.enum(ACTIONS), z.string().min(1)).catch({}).transform(completeBindings),
});

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setLanguage: (language) => set({ language }),
      setSensitivity: (sensitivity) => set({ sensitivity }),
      setInvertY: (invertY) => set({ invertY }),
      setBrightFocus: (brightFocus) => set({ brightFocus }),
      setLightGraphics: (lightGraphics) => set({ lightGraphics }),
      setVolume: (volume) => set({ volume }),
      setRain: (rain) => set({ rain }),
      setWalkSpeed: (walkSpeed) => set({ walkSpeed }),
      setButtonSize: (buttonSize) => set({ buttonSize }),
      setVibration: (vibration) => set({ vibration }),
      bind: (action, key) => set((s) => ({ bindings: rebind(s.bindings, action, key) })),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'ninth-tide-settings',
      version: 1,
      partialize: ({ language, sensitivity, invertY, brightFocus, lightGraphics, volume, rain, walkSpeed, buttonSize, vibration, bindings }) => ({
        language,
        sensitivity,
        invertY,
        brightFocus,
        lightGraphics,
        volume,
        rain,
        walkSpeed,
        buttonSize,
        vibration,
        bindings,
      }),
      merge: (saved, current) => {
        const parsed = savedSettings.safeParse(saved);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
