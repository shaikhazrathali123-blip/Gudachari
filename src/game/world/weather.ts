/** The weather now. A plain object, because it changes slowly every frame and must not re-render React. */
export const weather = {
  /** 0 is dry, 1 is heavy rain. Lowers grip, and drives the sound and look of rain. */
  rain: 1,
};

/** Seconds from heavy rain, through a dry spell, and back to heavy rain. */
export const WEATHER_CYCLE = 540;
let clock = 0;

/** Moves the weather on. It stays heavy and dry for a while, and takes minutes to go from one to the other. */
export function driftWeather(dt: number): void {
  clock = (clock + dt) % WEATHER_CYCLE;
  weather.rain = Math.min(1, Math.max(0, 0.55 + 0.75 * Math.cos((clock / WEATHER_CYCLE) * Math.PI * 2)));
}

/** Back to heavy rain, as the missions expect. */
export function resetWeather(): void {
  clock = 0;
  weather.rain = 1;
}
