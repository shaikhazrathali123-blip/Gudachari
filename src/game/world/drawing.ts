import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';

/** Pictures for documents and labels, drawn in code. */
export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export function useDrawing(draw: Draw, width: number, height: number) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d')!, width, height);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [draw, width, height]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export function lines(ctx: CanvasRenderingContext2D, text: string[], x: number, y: number, step: number) {
  text.forEach((line, i) => ctx.fillText(line, x, y + i * step));
}

export function paper(ctx: CanvasRenderingContext2D, w: number, h: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
}
