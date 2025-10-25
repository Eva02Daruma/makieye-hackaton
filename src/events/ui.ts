export const uiEvent = {
  toggleLandmarks: "makieye:ui:toggle_landmarks" as const,
  openLogin: "makieye:ui:open_login" as const,
};

export type ToggleLandmarksPayload = { enabled: boolean };

export function emitToggleLandmarks(enabled: boolean) {
  try {
    window.dispatchEvent(
      new CustomEvent<ToggleLandmarksPayload>(uiEvent.toggleLandmarks, {
        detail: { enabled },
      })
    );
  } catch {}
}

export function subscribeToggleLandmarks(
  handler: (payload: ToggleLandmarksPayload) => void
) {
  const listener = (e: Event) => {
    const ce = e as CustomEvent<ToggleLandmarksPayload>;
    if (ce?.detail) handler(ce.detail);
  };
  window.addEventListener(uiEvent.toggleLandmarks, listener as EventListener);
  return () =>
    window.removeEventListener(
      uiEvent.toggleLandmarks,
      listener as EventListener
    );
}

export function emitOpenLogin() {
  try {
    window.dispatchEvent(new CustomEvent(uiEvent.openLogin));
  } catch {}
}

export function subscribeOpenLogin(handler: () => void) {
  const listener = () => handler();
  window.addEventListener(uiEvent.openLogin, listener as EventListener);
  return () => window.removeEventListener(uiEvent.openLogin, listener as EventListener);
}
