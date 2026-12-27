/** Fills the screen and holds it sideways. Call from a tap. iPhones allow neither from a web page. */
export async function goSideways(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // The player can still turn the phone by hand.
  }
}

/** True when the game was opened from its own icon on the home screen, or is the Android app. */
export const openedAsApp = () => !!process.env.OFFLINE || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
