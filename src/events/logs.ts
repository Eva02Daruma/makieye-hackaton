export type LogItem = {
  ts: string;
  type: string; // e.g., capture_saved, phase_set, guides_on, guides_off, agent_note
  text: string;
  meta?: Record<string, unknown>;
  tone?: "system" | "info" | "warning";
};

const evName = "makieye:logs:add" as const;

export function emitLog(item: Omit<LogItem, "ts"> & { ts?: string }) {
  try {
    const payload: LogItem = {
      ts: item.ts ?? new Date().toISOString(),
      type: item.type,
      text: item.text,
      meta: item.meta,
      tone: item.tone
    };
    window.dispatchEvent(new CustomEvent<LogItem>(evName, { detail: payload }));
  } catch {}
}

export function subscribeLogs(handler: (item: LogItem) => void) {
  const listener = (e: Event) => {
    const ce = e as CustomEvent<LogItem>;
    if (ce?.detail) handler(ce.detail);
  };
  window.addEventListener(evName, listener as EventListener);
  return () => window.removeEventListener(evName, listener as EventListener);
}
