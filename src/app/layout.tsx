import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'The Ninth Tide',
  description: 'A crime investigation game set in the port city of Port Verity.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Use the whole screen, including beside the camera notch. The styles keep controls clear of it.
  viewportFit: 'cover',
  themeColor: '#0e1319',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
