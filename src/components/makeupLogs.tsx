import { useEffect, useRef, useState } from "react";
import { subscribeLandmarks, type LandmarkPayload } from "../events/landmarks";

// Aca tambien se mostraran los System Messages del Agente.
// Por Ejemplo cuando inicie la conversacion por primera vez en ese caso el log mostrara conversacion Iniciada


export default function MakeupLogs() {
  const [last, setLast] = useState<LandmarkPayload | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    unsubRef.current = subscribeLandmarks((payload) => setLast(payload));
    return () => {
      unsubRef.current?.();
    };
  }, []);

  const points = last?.points?.length ?? 0;
  const ts = last ? new Date(last.timestamp).toLocaleTimeString() : "-";

  return (
    <div className="mt-3 md:mt-4 w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium text-neutral-100">Logs</h3>
        <span className="text-[11px] text-neutral-400">{ts}</span>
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
      </div>

      <div className="max-h-48 overflow-auto rounded-md border border-neutral-800 bg-neutral-900/60 p-2 text-[11px] text-neutral-300">
        <pre className="whitespace-pre-wrap">
{last ? JSON.stringify(last.points?.slice(0, 64), null, 2) : "Esperando landmarks..."}
        </pre>
      </div>
    </div>
  );
}

// Aqui iran los logs esta ventana ira justo debajo del Canva
// Por Ejemplo cuando inicie la conversacion por primera vez.



// Por mientras aqui podriamos mostrar los landmarks actuales del rostro (esos landmark nos ayudaran a poder identificar el tipo de rostro del usuario)