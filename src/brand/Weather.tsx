'use client';

import { useEffect, useRef } from 'react';

const DROPS = 130;

/** Moving rain over the title picture. It also tells the picture where the pointer is, so that near things move more than far ones. */
export function Weather() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const scene = el.parentElement!;
    const ctx = el.getContext('2d')!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // `z` is how near a drop is, from 0 to 1. Near drops are longer, faster and brighter.
    const drops = Array.from({ length: DROPS }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() ** 2 }));
    const to = { x: 0, y: 0 };
    const at = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;
    const size = () => {
      el.width = el.clientWidth;
      el.height = el.clientHeight;
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { width: w, height: h } = el;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = '#cfe0f5';
      for (const d of drops) {
        d.y += dt * (1.1 + 1.6 * d.z);
        d.x -= dt * (0.05 + 0.07 * d.z);
        if (d.y > 1.1) {
          d.y = -0.1;
          d.x = Math.random() * 1.15;
        }
        const long = h * (0.02 + 0.06 * d.z);
        ctx.globalAlpha = 0.1 + 0.24 * d.z;
        ctx.lineWidth = 0.7 + d.z;
        ctx.beginPath();
        ctx.moveTo(d.x * w, d.y * h);
        ctx.lineTo(d.x * w - long * 0.06, d.y * h + long);
        ctx.stroke();
      }
      at.x += (to.x - at.x) * 0.05;
      at.y += (to.y - at.y) * 0.05;
      scene.style.setProperty('--mx', at.x.toFixed(4));
      scene.style.setProperty('--my', at.y.toFixed(4));
      frame = requestAnimationFrame(draw);
    };
    const aim = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      to.x = e.clientX / window.innerWidth - 0.5;
      to.y = e.clientY / window.innerHeight - 0.5;
    };
    // Stops while the picture is scrolled out of sight.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (entry!.isIntersecting) frame = requestAnimationFrame(draw);
    });
    size();
    seen.observe(el);
    window.addEventListener('resize', size);
    window.addEventListener('pointermove', aim);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', size);
      window.removeEventListener('pointermove', aim);
    };
  }, []);

  return <canvas className="rain" ref={canvas} aria-hidden />;
}
