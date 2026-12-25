'use client';

import { Combat } from './Combat';
import { Guards } from './Guards';
import { Pedestrians } from './Pedestrians';
import { Police } from './Police';
import { Traffic } from './Traffic';

/** Everyone and everything that moves by itself in the city. */
export function CityLife() {
  return (
    <>
      <Traffic />
      <Pedestrians />
      <Guards />
      <Police />
      <Combat />
    </>
  );
}
