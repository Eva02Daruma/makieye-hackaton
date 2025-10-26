// Logica para analizar el tono de la piel en el mediapipe principal

import type { Ellipse } from "./faceAnalysis";
import type { HSL } from "./faceBlush";

export type SkinTone = {
  h: number; // hue 0-360
  s: number; // saturation 0-100
  l: number; // lightness 0-100
  confidence: number; // 0-1
};

export type SkinGroup = 'fair' | 'light' | 'medium' | 'tan' | 'deep';
export type Undertone = 'cool' | 'neutral' | 'warm' | 'olive';

export function classifySkinGroup(l: number): SkinGroup {
  if (l >= 78) return 'fair';
  if (l >= 65) return 'light';
  if (l >= 52) return 'medium';
  if (l >= 42) return 'tan';
  return 'deep';
}

export function classifyUndertone(h: number, s: number): Undertone {
  const hh = ((h % 360) + 360) % 360;
  if (s <= 8) return 'neutral';
  if (hh >= 75 && hh <= 150) return 'olive';
  if (hh >= 150 && hh <= 255) return 'cool';
  if (hh >= 20 && hh <= 75) return 'warm';
  return 'neutral';
}

export function buildBestMatch(group: SkinGroup, undertone: Undertone): string {
  const groupTitle = group.charAt(0).toUpperCase() + group.slice(1);
  const extra = undertone === 'cool' ? ', pink' : undertone === 'warm' ? ', golden' : undertone === 'olive' ? ', olive' : '';
  return `${groupTitle} with a ${undertone}${extra} undertone`;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function shadeFromHsl(base: SkinTone, offsetL: number, undertone?: Undertone): { h: number; s: number; l: number } {
  const normalizedHue = ((base.h % 360) + 360) % 360;

  const toneAdjust: Record<Undertone, { hueOffset: number; satOffset: number; lightOffset: number }> = {
    cool: { hueOffset: -12, satOffset: 6, lightOffset: 2 },
    warm: { hueOffset: 18, satOffset: 10, lightOffset: -1 },
    olive: { hueOffset: 35, satOffset: 4, lightOffset: 0 },
    neutral: { hueOffset: 0, satOffset: 0, lightOffset: 0 }
  };

  const adj = undertone ? toneAdjust[undertone] ?? toneAdjust.neutral : toneAdjust.neutral;

  const h = (normalizedHue + adj.hueOffset + 360) % 360;
  const s = clamp(base.s + adj.satOffset, 20, 78);
  const l = clamp(base.l + offsetL + adj.lightOffset, 18, 90);

  return { h, s, l };
}

export function hslCss(h: number, s: number, l: number): string {
  return `hsl(${Math.round(h)}deg ${Math.round(s)}% ${Math.round(l)}%)`;
}

/**
 * Estima el tono de piel muestreando píxeles en las regiones de mejillas.
 * Usa clipping elíptico para evitar ojos/boca.
 * Retorna HSL + confianza.
 */
export function estimateSkinTone(
  ctx: CanvasRenderingContext2D,
  cheeks: Ellipse[],
  sampleStep: number = 4
): SkinTone {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  const samples: Array<{ r: number; g: number; b: number }> = [];

  for (const cheek of cheeks) {
    ctx.save();
    // Clip a la elipse de la mejilla
    ctx.beginPath();
    ctx.ellipse(cheek.cx, cheek.cy, cheek.rx, cheek.ry, cheek.rotation, 0, Math.PI * 2);
    ctx.clip();

    // Muestrear píxeles dentro de la elipse
    const minX = Math.max(0, Math.floor(cheek.cx - cheek.rx));
    const maxX = Math.min(w, Math.ceil(cheek.cx + cheek.rx));
    const minY = Math.max(0, Math.floor(cheek.cy - cheek.ry));
    const maxY = Math.min(h, Math.ceil(cheek.cy + cheek.ry));

    for (let y = minY; y < maxY; y += sampleStep) {
      for (let x = minX; x < maxX; x += sampleStep) {
        const imageData = ctx.getImageData(x, y, 1, 1);
        const [r, g, b] = imageData.data;
        // Filtro básico: evitar píxeles muy oscuros (sombras) o muy claros (reflejos)
        const brightness = (r + g + b) / 3;
        if (brightness > 40 && brightness < 220) {
          samples.push({ r, g, b });
        }
      }
    }
    ctx.restore();
  }

  if (samples.length === 0) {
    // Fallback: tono neutro
    return { h: 0, s: 0, l: 50, confidence: 0 };
  }

  // Calcular media de RGB
  const avgR = samples.reduce((sum, s) => sum + s.r, 0) / samples.length;
  const avgG = samples.reduce((sum, s) => sum + s.g, 0) / samples.length;
  const avgB = samples.reduce((sum, s) => sum + s.b, 0) / samples.length;

  // Convertir RGB a HSL
  const hsl = rgbToHsl(avgR, avgG, avgB);

  // Confianza basada en saturación (más saturado = más piel real)
  const confidence = Math.min(1, hsl.s / 100);

  return { ...hsl, confidence };
}

/**
 * Convierte RGB (0-255) a HSL (h: 0-360, s: 0-100, l: 0-100)
 */
function rgbToHsl(r: number, g: number, b: number): Omit<HSL, "confidence"> {
  r /= 255;
  g /= 255;
  b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
}

/**
 * Recomendación de rubor basada en tono de piel.
 * Ajusta hue, saturación y luminosidad según el tono detectado.
 */
export function recommendBlushColor(skinTone: SkinTone): HSL {
  // Paleta de rubor adaptada al tono de piel
  const baseHue = 350; // Rosa base
  const baseSat = 60;
  const baseLum = 70;

  // Ajuste por luminosidad de piel (más oscura = rubor más claro)
  const lumAdjust = Math.max(-15, Math.min(15, 50 - skinTone.l));
  const satAdjust = Math.max(-10, Math.min(10, skinTone.s - 30));

  return {
    h: (baseHue + satAdjust) % 360,
    s: Math.max(30, Math.min(100, baseSat + satAdjust)),
    l: Math.max(50, Math.min(85, baseLum + lumAdjust))
  };
}
