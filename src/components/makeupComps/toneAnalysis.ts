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
  if (l >= 85) return 'fair';
  if (l >= 70) return 'light';
  if (l >= 55) return 'medium';
  if (l >= 40) return 'tan';
  return 'deep';
}

export function classifyUndertone(h: number, s: number): Undertone {
  const hh = ((h % 360) + 360) % 360;
  if (hh >= 80 && hh <= 160) return 'olive';
  if (hh >= 160 && hh <= 260) return 'cool';
  if (hh >= 20 && hh <= 80) return 'warm';
  if (s < 10) return 'neutral';
  return 'neutral';
}

export function buildBestMatch(group: SkinGroup, undertone: Undertone): string {
  const groupTitle = group.charAt(0).toUpperCase() + group.slice(1);
  const extra = undertone === 'cool' ? ', pink' : undertone === 'warm' ? ', golden' : undertone === 'olive' ? ', olive' : '';
  return `${groupTitle} with a ${undertone}${extra} undertone`;
}

export function shadeFromHsl(base: SkinTone, offsetL: number, undertone?: Undertone): { h: number; s: number; l: number } {
  let h = base.h;
  let s = base.s;
  let l = Math.max(5, Math.min(95, base.l + offsetL));
  if (undertone) {
    if (undertone === 'cool') h = (base.h + 10) % 360;
    else if (undertone === 'warm') h = (base.h + 40) % 360;
    else if (undertone === 'olive') h = (base.h + 90) % 360;
    else h = base.h;
  }
  return { h, s, l };
}

export function hslCss(h: number, s: number, l: number): string {
  return `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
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
