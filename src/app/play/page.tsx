'use client';

import dynamic from 'next/dynamic';
import { LoadingScreen } from '@/game/ui/LoadingScreen';

// The 3D game only ever runs in the browser.
const Game = dynamic(() => import('@/game/Game'), { ssr: false, loading: () => <LoadingScreen /> });

export default function PlayPage() {
  return <Game />;
}
