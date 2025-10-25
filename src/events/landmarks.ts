export const landmarkEventName = "makieye:landmarks" as const;

export type LandmarkPoint = { x: number; y: number; z?: number };

export type LandmarkPayload = {
  points: LandmarkPoint[];
  width: number;
  height: number;
  timestamp: number;
};

export function emitLandmarks(payload: LandmarkPayload) {
  try {
    window.dispatchEvent(new CustomEvent<LandmarkPayload>(landmarkEventName, { detail: payload }));
  } catch (e) {
    // no-op
  }
}

export function subscribeLandmarks(handler: (payload: LandmarkPayload) => void) {
  const listener = (e: Event) => {
    const ce = e as CustomEvent<LandmarkPayload>;
    if (ce?.detail) handler(ce.detail);
  };
  window.addEventListener(landmarkEventName, listener as EventListener);
  return () => window.removeEventListener(landmarkEventName, listener as EventListener);
}
