import { useEffect, useMemo, useState } from "react";
import { useFaceAnalysis, setGuidesVisible } from "./makeupComps/faceAnalysisState";
import { rankShapesByMetrics, type FaceShape } from "./makeupComps/faceAnalysis";
import { emitOpenLogin } from "../events/ui";

function title(s?: string) {
  if (!s) return "";
  return s.slice(0, 1).toUpperCase() + s.slice(1);
}

function ConfidenceBadge({ score }: { score: number }) {
  const label = score >= 0.66 ? "Alta" : score >= 0.4 ? "Media" : "Baja";
  const cls = score >= 0.66
    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
    : score >= 0.4
    ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
    : "border-neutral-500/40 bg-neutral-500/15 text-neutral-200";
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${cls}`}>{label}</span>
  );
}

export default function FaceSummaryPanel() {
  const fa = useFaceAnalysis();
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    try { setUserId(localStorage.getItem("makieye_user_id")); } catch {}
  }, []);

  const fallbackRanking = useMemo(() => {
    if (!fa?.metrics) return [] as Array<{ shape: FaceShape; score: number; reasons: string[] }>;
    try { return rankShapesByMetrics(fa.metrics).slice(0, 2); } catch { return []; }
  }, [fa?.metrics]);

  if (!fa?.metrics) {
    return (
      <div className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-medium text-neutral-100">Resumen de rostro</h3>
          <div className="text-[11px] text-neutral-400">Toma una captura</div>
        </div>
        <p className="text-xs text-neutral-300">Toma una foto clara para analizar tu tipo de cara y ver recomendaciones.</p>
      </div>
    );
  }

  const primary = fa.shapePrimary ?? fallbackRanking[0];
  const secondary = fa.shapeAlternative ?? fallbackRanking[1];
  const canonicalTitle = title(fa.shape ?? primary?.shape);

  return (
    <div className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium text-neutral-100">Tu tipo de cara (probable)</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setGuidesVisible(!fa.showGuides)}
            className={`text-[11px] rounded-md border px-2 py-1 ${fa.showGuides ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200" : "border-neutral-600 bg-neutral-900/70 text-neutral-300"}`}
          >
            {fa.showGuides ? "Ocultar guías" : "Mostrar guías"}
          </button>
          {!userId && (
            <button
              onClick={() => emitOpenLogin()}
              className="text-[11px] rounded-md border border-blue-500/40 bg-blue-500/15 text-blue-200 px-2 py-1"
            >
              Iniciar sesión
            </button>
          )}
        </div>
      </div>

      {primary ? (
        <div className="space-y-3">
          <div className="rounded-md border border-neutral-700 bg-neutral-900/60 p-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-neutral-200">{canonicalTitle}</div>
              <ConfidenceBadge score={primary.score} />
            </div>
            <p className="mt-1 text-[12px] text-neutral-300">
              {primary.reasons.join(" • ")}
            </p>
          </div>
          {secondary && (
            <div className="rounded-md border border-neutral-700 bg-neutral-900/60 p-3">
              <div className="text-[11px] text-neutral-400 mb-1">Alternativa</div>
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-neutral-200">{title(secondary.shape)}</div>
                <ConfidenceBadge score={secondary.score} />
              </div>
              <p className="mt-1 text-[12px] text-neutral-300">
                {secondary.reasons.join(" • ")}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-neutral-400">No se pudo estimar con confianza suficiente.</p>
      )}
    </div>
  );
}
