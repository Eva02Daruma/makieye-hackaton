import { useEffect, useRef, useState } from "react";
import { subscribeLandmarks, type LandmarkPayload } from "../events/landmarks";
import { subscribeLogs, type LogItem } from "../events/logs";

// Aca tambien se mostraran los System Messages del Agente.
// Por Ejemplo cuando inicie la conversacion por primera vez en ese caso el log mostrara conversacion Iniciada


export default function MakeupLogs() {
  const [last, setLast] = useState<LandmarkPayload | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const unsubLogRef = useRef<(() => void) | null>(null);
  const [history, setHistory] = useState<LogItem[]>([]);

  useEffect(() => {
    unsubRef.current = subscribeLandmarks((payload) => setLast(payload));
    unsubLogRef.current = subscribeLogs((item) =>
      setHistory((prev) => {
        const next = [item, ...prev];
        return next.slice(0, 20);
      })
    );
    return () => {
      unsubRef.current?.();
      unsubLogRef.current?.();
    };
  }, []);

  const points = last?.points?.length ?? 0;
  const ts = last ? new Date(last.timestamp).toLocaleTimeString() : "-";

  return (
    <div className="mt-3 md:mt-4 w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium text-neutral-100">Logs</h3>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs text-neutral-300 mb-3">
        <div className="bg-neutral-900/60 border border-neutral-800 rounded-md p-2">
          <div className="text-[11px] text-neutral-400">Landmarks</div>
          <div className="font-semibold">{points}</div>
        </div>
        <div className="bg-neutral-900/60 border border-neutral-800 rounded-md p-2">
          <div className="text-[11px] text-neutral-400">Size</div>
          <div className="font-semibold">
            {last ? `${last.width}×${last.height}` : "-"}
          </div>
        </div>
        <div className="bg-neutral-900/60 border border-neutral-800 rounded-md p-2">
          <div className="text-[11px] text-neutral-400">Actualizado</div>
          <div className="font-semibold">{ts}</div>
        </div>
      </div>
      {/* Command-like history */}
      <div className="space-y-1 text-xs text-neutral-300">
        {history.length === 0 ? (
          <div className="text-neutral-500">No hay acciones aún</div>
        ) : (
          history.map((it, idx) => {
            const isSystem = it.tone === "system";
            return (
              <div key={`${it.ts}-${idx}`} className="flex items-center gap-2">
                <span className="text-[10px] text-neutral-400 w-20 shrink-0">{new Date(it.ts).toLocaleTimeString()}</span>
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] capitalize ${
                    isSystem
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                      : "bg-neutral-800/70 border-neutral-700 text-neutral-200"
                  }`}
                >
                  {it.type.replaceAll('_',' ')}
                </span>
                <span className={`truncate ${isSystem ? "text-emerald-100" : ""}`}>{it.text}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// Aqui iran los logs esta ventana ira justo debajo del Canva
// Por Ejemplo cuando inicie la conversacion por primera vez.



// Por mientras aqui podriamos mostrar los landmarks actuales del rostro (esos landmark nos ayudaran a poder identificar el tipo de rostro del usuario)