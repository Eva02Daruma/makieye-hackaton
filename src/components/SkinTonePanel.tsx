import { useMemo, useState, useEffect } from "react";
import { useFaceAnalysis, setGuidesVisible } from "./makeupComps/faceAnalysisState";
import { buildBestMatch, shadeFromHsl, hslCss } from "./makeupComps/toneAnalysis";
import type { Undertone } from "./makeupComps/toneAnalysis";
import { emitOpenLogin } from "../events/ui";

function Badge({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-neutral-600 bg-neutral-900/70 px-2 py-0.5 text-[11px] text-neutral-200">
      {children}
    </span>
  );
}

function Dot({ color, selected, onClick, label }: { color: string; selected?: boolean; onClick?: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 w-8 rounded-full border ${selected ? "border-white ring-2 ring-white/50" : "border-neutral-700"}`}
      style={{ background: color }}
      title={label}
      aria-label={label}
    />
  );
}

export default function SkinTonePanel() {
  const fa = useFaceAnalysis();
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => { try { setUserId(localStorage.getItem("makieye_user_id")); } catch {} }, []);

  const [previewUnder, setPreviewUnder] = useState<Undertone | null>(null);

  const group = fa.skinGroup;
  const undertone = previewUnder || fa.undertone || undefined;

  const best = useMemo(() => {
    if (!group || !undertone) return "";
    return buildBestMatch(group, undertone);
  }, [group, undertone]);

  const scale = useMemo(() => {
    if (!fa.skinTone) return [] as { color: string; offset: number }[];
    const offsets = [-15, -7, 0, 7, 15];
    return offsets.map((off) => {
      const s = shadeFromHsl(fa.skinTone!, off, previewUnder || fa.undertone as any);
      return { color: hslCss(s.h, s.s, s.l), offset: off };
    });
  }, [fa.skinTone, fa.undertone, previewUnder]);

  if (!fa.skinTone) {
    return (
      <div className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-medium text-neutral-100">Análisis de piel</h3>
          <div className="text-[11px] text-neutral-400">Toma una captura</div>
        </div>
        <p className="text-xs text-neutral-300">Captura tu rostro con luz uniforme para estimar tu grupo de piel y undertone.</p>
      </div>
    );
  }

  const groupTitle = group ? group.charAt(0).toUpperCase() + group.slice(1) : "";
  const underTitle = fa.undertone ? fa.undertone.charAt(0).toUpperCase() + fa.undertone.slice(1) : "";

  return (
    <div className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium text-neutral-100">Skintone Analyzer</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setGuidesVisible(!fa.showGuides)}
            className={`text-[11px] rounded-md border px-2 py-1 ${fa.showGuides ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200" : "border-neutral-600 bg-neutral-900/70 text-neutral-300"}`}
          >
            {fa.showGuides ? "Ocultar guías" : "Mostrar guías"}
          </button>
          {!userId && (
            <button onClick={() => emitOpenLogin()} className="text-[11px] rounded-md border border-blue-500/40 bg-blue-500/15 text-blue-200 px-2 py-1">Iniciar sesión</button>
          )}
        </div>
      </div>

      <div className="grid gap-3">
        <div className="flex items-center gap-3 text-sm">
          <div className="text-neutral-300">Your Skin Tone Group:</div>
          <Badge>{groupTitle}</Badge>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <div className="text-neutral-300">Your Undertone:</div>
          <Badge>{underTitle}</Badge>
        </div>

        <div className="rounded-md border border-neutral-700 bg-neutral-900/60 p-3">
          <div className="text-[12px] text-neutral-300 mb-2">Your Best Match</div>
          <div className="text-sm font-medium text-neutral-100 mb-3">{best}</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-neutral-400">Lighter</span>
            <div className="flex items-center gap-3">
              {scale.map((s, idx) => (
                <Dot key={idx} color={s.color} selected={s.offset === 0} label={`${s.offset}`} />
              ))}
            </div>
            <span className="text-[11px] text-neutral-400">Darker</span>
          </div>
        </div>

        <div className="rounded-md border border-neutral-700 bg-neutral-900/60 p-3">
          <div className="text-[12px] text-neutral-300 mb-2">Try Your Shade with Different Undertones</div>
          <div className="flex items-center gap-3">
            {["cool","neutral","warm","olive"].map((u) => {
              const s = shadeFromHsl(fa.skinTone!, 0, u as Undertone);
              const col = hslCss(s.h, s.s, s.l);
              const sel = previewUnder ? previewUnder === (u as Undertone) : fa.undertone === u;
              return (
                <Dot
                  key={u}
                  color={col}
                  selected={sel}
                  onClick={() => setPreviewUnder(u as Undertone)}
                  label={u}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
