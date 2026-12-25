'use client';

import { useEffect, useRef } from 'react';
import { aiReadout } from '../ai/Police';
import { readout as r } from '../core/readout';
import { useGame } from '../core/store';

const UPDATE_MS = 250;

/** JavaScript memory is only reported by Chromium browsers. */
function heapMb(): string {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? `${(memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'not reported';
}

export function DebugPanel() {
  const open = useGame((s) => s.debug);
  const text = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      if (!text.current) return;
      const state = `${r.grounded ? 'on ground' : 'in air'}${r.crouching ? ', crouching' : ''}`;
      text.current.textContent = [
        `Frame rate   ${r.fps.toFixed(0)} fps`,
        `Worst frame  ${r.worstMs.toFixed(1)} ms`,
        `Resolution   ${r.width} x ${r.height}`,
        `Draw calls   ${r.drawCalls} / 300`,
        `Triangles    ${r.triangles.toLocaleString('en')} / 1,000,000`,
        `Geometries   ${r.geometries}`,
        `Textures     ${r.textures}`,
        `JS memory    ${heapMb()}`,
        `AI time      ${aiReadout.ms.toFixed(2)} / 3 ms`,
        `Position     ${r.x.toFixed(2)}, ${r.y.toFixed(2)}, ${r.z.toFixed(2)}`,
        `Speed        ${r.speed.toFixed(2)} m/s`,
        `State        ${state}`,
      ].join('\n');
    };
    update();
    const id = setInterval(update, UPDATE_MS);
    return () => clearInterval(id);
  }, [open]);

  return open ? <pre ref={text} className="debug" /> : null;
}
