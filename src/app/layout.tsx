import type { Metadata, Viewport } from 'next';
import { Anek_Telugu } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';
import '@/brand/series.css';

/** Narrow and heavy for titles, normal for text. */
const font = Anek_Telugu({ subsets: ['latin'], axes: ['wdth'], variable: '--series-font' });

export const metadata: Metadata = {
  title: 'Gudachari',
  description: 'A detective game in your browser. Every case is a complete mystery, with a new crime and new suspects.',
  // Opened from a phone's home screen, the game fills the whole screen.
  appleWebApp: { title: 'Gudachari', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Use the whole screen, including beside the camera notch. The styles keep controls clear of it.
  viewportFit: 'cover',
  themeColor: '#0a0e13',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
