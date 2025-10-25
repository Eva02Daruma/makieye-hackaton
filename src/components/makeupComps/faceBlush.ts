// Logica de Blush sobre la cara en el mediapipe principal

import type { Ellipse } from "./faceAnalysis";

export type HSL = { h: number; s: number; l: number };

function hsla(h: number, s: number, l: number, a: number): string {
  return `hsla(${h}, ${s}%, ${l}%, ${a})`;
}

/**
 * Dibuja rubor sobre las mejillas usando gradientes radiales suaves.
 * - ellipses: regiones de mejillas (izquierda y derecha)
 * - color: tono base del rubor (HSL)
 * - intensity: 0..1 factor de opacidad/alcance
 */
export function drawBlush(
  ctx: CanvasRenderingContext2D,
  ellipses: Ellipse[],
  color: HSL,
  intensity: number
) {
  const alpha = Math.max(0, Math.min(1, intensity));

  for (const e of ellipses) {
    ctx.save();
    // Clip a la elipse de la mejilla
    ctx.beginPath();
    ctx.ellipse(e.cx, e.cy, e.rx, e.ry, e.rotation, 0, Math.PI * 2);
    ctx.clip();

    // Gradiente: color fuerte en centro, se desvanece hacia afuera
    const maxR = Math.max(e.rx, e.ry);
    const g = ctx.createRadialGradient(e.cx, e.cy, 0, e.cx, e.cy, maxR);
    g.addColorStop(0.0, hsla(color.h, color.s, color.l, 0.35 * alpha));
    g.addColorStop(0.5, hsla(color.h, color.s, color.l, 0.18 * alpha));
    g.addColorStop(1.0, hsla(color.h, color.s, color.l, 0.0));

    ctx.fillStyle = g;
    ctx.fillRect(e.cx - e.rx, e.cy - e.ry, e.rx * 2, e.ry * 2);
    ctx.restore();
  }
}