/** How much has been fetched, from 0 to 1. The game writes it, and the loading screen reads it. */
export const loading = {
  value: 0,
  /** What the screen shows. Kept here because two loading screens follow each other, and the bar must not go back. */
  shown: 0,
};
