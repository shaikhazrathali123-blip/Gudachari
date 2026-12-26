/** What makes one person in the crowd differ from another, and how their legs reach the ground. No drawing here. */

export const HIP = 0.86;
export const KNEE = 0.43;
/** Knee to sole, and how far the sole reaches forward and back from the ankle. */
const SHIN = 0.43;
const TOE = -0.17;
const HEEL = 0.065;

export const HAIRSTYLES = ['short', 'tied', 'bob', 'beanie', 'cap'] as const;
/** From this style on, the model is headgear, so it takes a cloth colour. */
export const FIRST_CAP = 3;

/** Beyond FAR metres people are drawn simply, and within NEAR in full. The gap stops flicker in between. */
const NEAR = 33;
const FAR = 37;
export const isFar = (distance: number, was: boolean): boolean => distance > (was ? NEAR : FAR);

export interface Look {
  /** Size of the whole person, and thickness on top of that. */
  height: number;
  width: number;
  /** Index in HAIRSTYLES. */
  hair: number;
  /** A hat with a brim, worn over the hair. */
  hat: boolean;
  umbrella: boolean;
  /** Length of a step compared with other people's. */
  step: number;
  /** Radians the back leans forward, and how much the arms swing. */
  lean: number;
  arms: number;
  /** From 0 to 1, each picks a colour from a list. */
  coat: number;
  trousers: number;
  skin: number;
  hairColour: number;
  cloth: number;
}

export const newLook = (): Look => ({
  height: 1, width: 1, hair: 0, hat: false, umbrella: false, step: 1, lean: 0, arms: 1, coat: 0, trousers: 0, skin: 0, hairColour: 0, cloth: 0,
});

/** Makes somebody new out of `look`. */
export function restyle(look: Look, random: () => number): void {
  look.height = 0.92 + random() * 0.16;
  look.width = 0.88 + random() * 0.3;
  look.hair = Math.floor(random() * HAIRSTYLES.length);
  look.umbrella = random() < 0.35;
  look.hat = !look.umbrella && look.hair < FIRST_CAP && random() < 0.4;
  look.step = 0.88 + random() * 0.3;
  look.lean = -0.02 + random() * 0.14;
  look.arms = 0.35 + random() * 0.8;
  look.coat = random();
  look.trousers = random();
  look.skin = random();
  look.hairColour = random();
  look.cloth = random();
}

/** Forward swing of a leg, `side` being -1 for left and 1 for right. */
export const thighAngle = (side: number, swing: number): number => -side * swing;
export const kneeAngle = (side: number, swing: number): number => -Math.max(0, side * swing) * 1.1;

/** How far below the hip the sole of a leg reaches. */
export function legReach(side: number, swing: number, width: number): number {
  const thigh = thighAngle(side, swing);
  const shin = thigh + kneeAngle(side, swing);
  const sole = Math.sin(shin) * width;
  return KNEE * Math.cos(thigh) + SHIN * Math.cos(shin) + Math.max(TOE * sole, HEEL * sole);
}

/** Hip height that puts the lower foot exactly on the ground, before the person's size is applied. */
export const hipHeight = (swing: number, width: number): number => Math.max(legReach(-1, swing, width), legReach(1, swing, width));
