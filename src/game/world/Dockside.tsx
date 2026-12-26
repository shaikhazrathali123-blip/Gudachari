'use client';

import { useEffect, useMemo } from 'react';
import { makeDockside } from './dockScene';
import { Glows } from './Glows';
import { Skyline } from './Skyline';

/** The buildings and machines of Pier 9 and everything behind them. Collisions are still the boxes in pier9.ts. */
export function Dockside() {
  const made = useMemo(makeDockside, []);
  useEffect(() => () => made.dispose(), [made]);
  return (
    <>
      <Skyline />
      {made.objects.map((o) => (
        <primitive key={o.uuid} object={o} dispose={null} />
      ))}
      <Glows points={made.glows} />
    </>
  );
}
