import type { MetadataRoute } from 'next';

/** Lets a phone keep the game on its home screen, and open it full screen and sideways. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Gudachari',
    short_name: 'Gudachari',
    start_url: '/play',
    display: 'fullscreen',
    orientation: 'landscape',
    background_color: '#0a0e13',
    theme_color: '#0a0e13',
    icons: [{ src: '/apple-icon', sizes: '180x180', type: 'image/png' }],
  };
}
