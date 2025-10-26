// Aqui utilizaremos la informacion de 'faceAnalysis.ts' para mostrar el analisis de manera interactiva en el canvas de 'reactWebCam.tsx'
import { useSyncExternalStore } from "react";
import { emitLog } from "../../events/logs";
import type { FaceShape, FaceMetrics } from "./faceAnalysis";
import type { SkinTone, SkinGroup, Undertone } from "./toneAnalysis";

/**
 * Vision general (solo comentarios para no perder la idea):
 * - Este store global coordina lo que el canvas debe dibujar durante la etapa
 *   de "analisis de cara" (fase guiada). La idea es mostrar una animacion
 *   friendly (halo/pulse/glow) que apunte a las zonas de interes sin distraer.
 * - `phase` define la etapa: 'face_analysis' activa las guias; otras fases
 *   (skin/eyes/etc.) podran reutilizar la misma estructura.
 * - `showGuides` permite ocultar/mostrar rapidamente los overlays.
 * - `guides` aporta la geometria a renderizar (faceMask/cheeks) y hints de animacion.
 * - El agente cambia `phase`/`showGuides` desde tools o endpoints; el canvas
 *   reacciona leyendo `useFaceAnalysis()` en cada frame.
 */

export type Guides = {
  /** Mascara/halo eliptico en torno al rostro (para spotlight + pulse). */
  faceMask?: { cx: number; cy: number; rx: number; ry: number; softness?: number };
  /** Zonas de mejillas para blush u otras indicaciones. */
  cheeks?: Array<{ cx: number; cy: number; rx: number; ry: number }>;
  /** Lineas de guia para ojos (p.ej., inclinacion del delineado). */
  eyesLines?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  /** Hints de animacion: pulse/glow y tono (hue) sutil. */
  animation?: { pulse?: boolean; glow?: boolean; hue?: number };
};

export type FaceAnalysisSnapshot = {
  shape?: FaceShape;
  metrics?: FaceMetrics;
  width?: number;
  height?: number;
  landmarks?: number;
  updatedAt?: string;
  /** Tipos de ojos detectados (primario/secundario). */
  eyeShape?: string[];
  /** dataURL de la captura usada para el analisis (opcional, solo MVP). */
  image?: string;
  /** Grupo de tono de piel y undertone estimados. */
  skinTone?: SkinTone;
  skinGroup?: SkinGroup;
  undertone?: Undertone;
  /** Fase actual del flujo: 'face_analysis' activa guias; 'blush' muestra mejillas. */
  phase?: "idle" | "face_analysis" | "skin_analysis" | "eyes_analysis" | "blush" | "final";
  /** Mostrar/ocultar overlays guiados (toggle rapido para UX). */
  showGuides?: boolean;
  /** Geometria/hints que el canvas usara para dibujar animaciones friendly. */
  guides?: Guides;
};

let state: FaceAnalysisSnapshot = {};
const listeners = new Set<() => void>();

function emit() {
  for (const cb of listeners) cb();
}

export function getFaceAnalysis(): FaceAnalysisSnapshot {
  return state;
}

export function setFaceAnalysis(partial: Partial<FaceAnalysisSnapshot>) {
  const prev = state;
  const next: FaceAnalysisSnapshot = { ...state, ...partial, updatedAt: new Date().toISOString() };
  // Log phase change
  if (partial.phase && partial.phase !== prev.phase) {
    const ref = partial.phase === "face_analysis"
      ? "@/components/makeupComps/faceAnalysis.ts"
      : partial.phase === "blush"
      ? "@/components/makeupComps/faceBlush.ts"
      : partial.phase;
    emitLog({ type: "phase_set", text: `Estado cambiado a ${partial.phase}`, meta: { ref } });
  }
  // Log guides toggle
  if (typeof partial.showGuides === "boolean" && partial.showGuides !== prev.showGuides) {
    emitLog({ type: partial.showGuides ? "guides_on" : "guides_off", text: partial.showGuides ? "Guias visibles" : "Guias ocultas" });
  }
  state = next;
  emit();
}

export function subscribeFaceAnalysis(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useFaceAnalysis(): FaceAnalysisSnapshot {
  return useSyncExternalStore(subscribeFaceAnalysis, getFaceAnalysis, getFaceAnalysis);
}

/**
 * Helpers de conveniencia (usables por el agente o la UI):
 * - `beginFaceAnalysis`: activa la fase y muestra guias con animacion por defecto.
 * - `endFaceAnalysis`: oculta guias y vuelve a 'idle'.
 * - `setGuidesVisible`: solo alterna visibilidad sin cambiar la fase.
 */
export function beginFaceAnalysis(guides?: Guides) {
  setFaceAnalysis({
    phase: "face_analysis",
    showGuides: true,
    guides: guides ?? { animation: { pulse: true, glow: true, hue: 190 } }
  });
}

export function endFaceAnalysis() {
  setFaceAnalysis({ phase: "idle", showGuides: false });
}

export function setGuidesVisible(visible: boolean) {
  setFaceAnalysis({ showGuides: visible });
}

/**
 * Blush helpers: activan una fase dedicada para visualizar la posición del rubor
 * usando las elipses de mejillas. El canvas ya renderiza cheeks si existen en
 * `guides.cheeks`, por lo que solo encendemos `showGuides` y fijamos el hue.
 */
export function beginBlushGuides(cheeks: Array<{ cx: number; cy: number; rx: number; ry: number }>) {
  const prev = getFaceAnalysis();
  const nextGuides: Guides = {
    ...prev.guides,
    cheeks,
    animation: { pulse: true, glow: true, hue: 350 }, // tono rosado para blush
    faceMask: prev.guides?.faceMask,
    eyesLines: prev.guides?.eyesLines,
  };
  setFaceAnalysis({ phase: "blush", showGuides: true, guides: nextGuides });
}

export function setBlushGuides(cheeks: Array<{ cx: number; cy: number; rx: number; ry: number }>) {
  const prev = getFaceAnalysis();
  const nextGuides: Guides = { ...(prev.guides ?? {}), cheeks } as Guides;
  setFaceAnalysis({ guides: nextGuides });
}

export function endBlushGuides() {
  setFaceAnalysis({ phase: "idle", showGuides: false });
}
