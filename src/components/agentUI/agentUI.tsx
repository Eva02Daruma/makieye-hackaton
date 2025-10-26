import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Send, Volume2, VolumeOff } from "lucide-react";
import { getFaceAnalysis } from "../makeupComps/faceAnalysisState";
import { setFaceAnalysis } from "../makeupComps/faceAnalysisState";
import { emitLog } from "../../events/logs";
import { emitOpenLogin } from "../../events/ui";

interface AgentChatUIProps {
  userName?: string;
  userId?: string;
}

export default function AgentChatUI({ userName = "", userId }: AgentChatUIProps) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"idle" | "submitted" | "streaming">("idle");
  const [messages, setMessages] = useState<any[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [modelMode, setModelMode] = useState<"basic" | "plus">("basic");
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [typewriterText, setTypewriterText] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const typewriterTimers = useRef<Record<string, NodeJS.Timeout>>({});

  const BASE_HIGHLIGHT_WORDS = [
    "contorno","iluminador","rubor","base","corrector","bronzer","sombras","delineado","cejas","primer","fijador","polvos","highlighter","colorete"
  ];
  const PHASE_WORDS: Record<string, string[]> = {
    face_analysis: ["contorno","iluminador","pómulos"],
    skin_analysis: ["base","corrector","subtono","frío","cálido","neutral","oliva"],
    eyes_analysis: ["delineado","sombras","cejas"],
    blush: ["rubor","pómulos"],
    final: []
  };
  const MAX_HIGHLIGHTS = 4;
  const stripActionBlocks = (text: string) => text.replace(/<makieye_action>[\s\S]*?<\/makieye_action>/g, "").trim();
  const highlightAssistant = (text: string) => {
    if (!text) return text as unknown as any;
    const phase = (getFaceAnalysis()?.phase as string) || "";
    const words = Array.from(new Set([...(PHASE_WORDS[phase] || []), ...BASE_HIGHLIGHT_WORDS]));
    const lowerSet = new Set(words.map((w) => w.toLowerCase()));
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b(${words.map(esc).join("|")})\\b`, "gi");
    const parts = text.split(re);
    const used = new Set<string>();
    let usedCount = 0;
    return parts.map((p, i) => {
      if (!p) return null;
      const key = p.toLowerCase();
      if (lowerSet.has(key) && (!used.has(key)) && usedCount < MAX_HIGHLIGHTS) {
        used.add(key);
        usedCount += 1;
        return (
          <span
            key={`kw-${i}`}
            className="mx-[1px] rounded-[6px] border border-white/10 bg-white/5 px-1 py-0.5 text-white/95"
          >
            {p}
          </span>
        );
      }
      return p;
    });
  };

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });

    // Animate new messages with GSAP
    const messageElements = document.querySelectorAll("[data-message-id]");
    if (messageElements.length > 0) {
      const lastMessage = messageElements[messageElements.length - 1];
      gsap.fromTo(
        lastMessage,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" }
      );
    }
  }, [messages]);

  // Typewriter effect for assistant messages
  useEffect(() => {
    messages.forEach((msg) => {
      if (msg.role === "assistant" && !typewriterText[msg.id]) {
        const fullText = msg.parts?.map((p: any) => p.text).join("\n\n") || "";
        const strippedText = stripActionBlocks(fullText);
        let currentIndex = 0;

        const timer = setInterval(async () => {
          if (currentIndex <= strippedText.length) {
            setTypewriterText((prev) => ({
              ...prev,
              [msg.id]: strippedText.slice(0, currentIndex)
            }));
            currentIndex++;
            // Auto-scroll during typewriter
            const el = listRef.current;
            if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
          } else {
            clearInterval(timer);
            delete typewriterTimers.current[msg.id];
            
            // Play TTS after typewriter finishes (only if audio is enabled)
            if (msg.playTts && fullText && audioEnabled) {
              try {
                const ttsRes = await fetch("/api/tts", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ text: strippedText })
                });
                if (!ttsRes.ok || ttsRes.status === 204) return; // nada que reproducir
                const ct = (ttsRes.headers.get("Content-Type") || "").toLowerCase();
                if (!ct.includes("audio")) return;
                const blob = await ttsRes.blob();
                if (!blob || blob.size === 0) return;
                const url = URL.createObjectURL(blob);
                if (audioRef.current) {
                  try { audioRef.current.pause(); } catch {}
                  try { URL.revokeObjectURL(audioRef.current.src); } catch {}
                }
                const audio = new Audio();
                audio.src = url;
                audioRef.current = audio;
                await audio.play().catch(() => {});
              } catch {}
            }
          }
        }, 10);

        typewriterTimers.current[msg.id] = timer;
      }
    });

    return () => {
      Object.values(typewriterTimers.current).forEach(clearInterval);
      typewriterTimers.current = {};
    };
  }, [messages, audioEnabled]);

  const initRef = useRef(false);
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    (async () => {
      try {
        setStatus("submitted");
        const fa = getFaceAnalysis();
        const uid = userId || undefined;
        const isLoggedIn = Boolean(uid);
        const payload = {
          messages: [],
          context: { userId: uid, isLoggedIn, userName: userName || undefined, faceAnalysis: fa },
          modelMode
        };
        const res = await fetch("/api/agent/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({ messages: [] }));
        const aiText = data?.messages?.[0]?.content ?? "";
        if (aiText) {
          const aiMsg = { id: `${Date.now()}-a`, role: "assistant", parts: [{ type: "text", text: aiText }], playTts: true };
          setMessages((prev) => [...prev, aiMsg]);
          try {
            const m = aiText.match(/<makieye_action>([\s\S]*?)<\/makieye_action>/);
            if (m && m[1]) {
              const action = JSON.parse(m[1]);
              if (action?.type === "set_phase" && typeof action.phase === "string") {
                setFaceAnalysis({ phase: action.phase as any, showGuides: true });
                emitLog({ type: "agent_action", text: `Agente estableció fase a ${action.phase}`, meta: action });
              } else if (action?.type === "toggle_guides" && typeof action.enabled === "boolean") {
                setFaceAnalysis({ showGuides: action.enabled });
                emitLog({ type: action.enabled ? "guides_on" : "guides_off", text: action.enabled ? "Guias visibles" : "Guias ocultas", meta: action });
              } else if (action?.type === "request_login") {
                emitOpenLogin();
              }
            }
          } catch {}
        }
      } finally {
        setStatus("idle");
      }
    })();
  }, []);

  const doSubmit = async () => {
    if (!input.trim()) return;
    try {
      setBusy(true);
      setStatus("submitted");
      const userMsg = {
        id: `${Date.now()}-u`,
        role: "user",
        parts: [{ type: "text", text: input }]
      };
      setMessages((prev) => [...prev, userMsg]);
      setLastError(null);
      const fa = getFaceAnalysis();
      const uid = userId || undefined;
      const isLoggedIn = Boolean(uid);
      const payload = {
        messages: [...messages, { role: "user", content: input }].map((m: any) => ({
          role: m.role === "assistant" ? "ai" : m.role,
          content: m.parts?.length ? m.parts.map((p: any) => p.text).join("\n\n") : (m.content ?? "")
        })),
        context: {
          userId: uid,
          isLoggedIn,
          userName: userName || undefined,
          faceAnalysis: fa,
        },
        modelMode
      };
      const ac = new AbortController();
      abortRef.current = ac;
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ac.signal
      });
      if (!res.ok) {
        let body = "";
        try { body = await res.text(); } catch {}
        const msg = `Error ${res.status}${body ? `: ${body}` : ""}`;
        setLastError(msg);
        setMessages((prev) => [...prev, { id: `${Date.now()}-err`, role: "assistant", parts: [{ type: "text", text: "Lo siento, ocurrió un error. Intenta de nuevo." }] }]);
        return;
      }
      const data = await res.json().catch(() => ({ messages: [] }));
      const aiText = data?.messages?.[0]?.content ?? "";
      const aiMsg = { id: `${Date.now()}-a`, role: "assistant", parts: [{ type: "text", text: aiText }], playTts: true };
      setMessages((prev) => [...prev, aiMsg]);

      // Try parse and execute optional action block
      try {
        const m = aiText.match(/<makieye_action>([\s\S]*?)<\/makieye_action>/);
        if (m && m[1]) {
          const action = JSON.parse(m[1]);
          if (action?.type === "set_phase" && typeof action.phase === "string") {
            setFaceAnalysis({ phase: action.phase as any, showGuides: true });
            emitLog({ type: "agent_action", text: `Agente estableció fase a ${action.phase}`, meta: action });
          } else if (action?.type === "toggle_guides" && typeof action.enabled === "boolean") {
            setFaceAnalysis({ showGuides: action.enabled });
            emitLog({ type: action.enabled ? "guides_on" : "guides_off", text: action.enabled ? "Guias visibles" : "Guias ocultas", meta: action });
          } else if (action?.type === "request_login") {
            emitOpenLogin();
          }
        }
      } catch {}
      setInput("");
    } finally {
      setBusy(false);
      setStatus("idle");
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void doSubmit();
  };

  const stop = () => {
    abortRef.current?.abort();
    try { audioRef.current?.pause(); } catch {}
    setStatus("idle");
  };

  // Stop audio when audioEnabled is toggled off
  useEffect(() => {
    if (!audioEnabled && audioRef.current) {
      try { 
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
    }
  }, [audioEnabled]);

  return (
    <div className="w-full h-full min-h-0 flex flex-col rounded-xl border border-neutral-700 bg-neutral-900/60 backdrop-blur-sm shadow-sm overflow-hidden">
      <div className="px-3 md:px-4 py-2 border-b border-neutral-700 flex items-center gap-2">
        <div className="flex items-center gap-2 text-neutral-200">
          <span
            className={`inline-flex h-2.5 w-2.5 rounded-full ${
              status === "submitted" || status === "streaming"
                ? "bg-emerald-400 animate-pulse"
                : "bg-neutral-500"
            }`}
            aria-label={status}
          />
          <strong className="text-sm">AI Assistant</strong>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {(status === "submitted" || status === "streaming") && (
            <button
              type="button"
              onClick={stop}
              className="text-xs px-2.5 py-1 rounded-md border border-neutral-600 text-neutral-200 hover:bg-neutral-800/60"
            >
              Stop
            </button>
          )}
        </div>
      </div>

      {lastError && (
        <div className="px-3 md:px-4 py-1 text-xs text-red-300 bg-red-900/20 border-b border-red-800/40">
          Error: {lastError}
        </div>
      )}

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto p-3 md:p-4 space-y-3 bg-neutral-900/30">
        {messages.map((m: any) => {
          const isUser = m.role === "user";
          const textParts = (m.parts || [])
            .filter((p: any) => p.type === "text")
            .map((p: any) => (p && typeof p === "object" && "text" in p ? (p.text as string) ?? "" : ""));
          const raw = textParts.length > 0 ? textParts.join("\n\n") : "";
          const visible = isUser ? raw : stripActionBlocks(raw);
          const displayText = isUser ? visible : (typewriterText[m.id] ?? "");
          return (
            <div key={m.id} data-message-id={m.id} className={`mb-2 flex ${isUser ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] md:max-w-[80%] whitespace-pre-wrap rounded-lg border px-3 py-2 ${isUser ? "bg-blue-600/15 border-blue-400/40 text-blue-100" : "bg-neutral-900/70 border-neutral-600 text-neutral-200"}`}>
                {isUser ? displayText : highlightAssistant(displayText)}
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={onSubmit} className="p-2 md:p-3 border-t border-neutral-700 bg-neutral-900/50 backdrop-blur-sm shrink-0">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!busy && input.trim()) void doSubmit();
                }
              }}
              placeholder="Pregunta, aprende y crea looks increíbles..."
              rows={1}
              className="placeholder:text-neutral-400 text-neutral-200 flex w-full rounded-md border border-neutral-600 bg-neutral-900/80 px-3 py-2 text-base md:text-sm transition-colors outline-none focus:ring-2 focus:ring-neutral-600 resize-none max-h-52 overflow-y-auto"
            />

            <div className="p-2 flex items-center justify-between gap-2">
              {/* Audio toggle */}
              <button
                type="button"
                onClick={() => setAudioEnabled(!audioEnabled)}
                className="inline-flex shrink-0 items-center justify-center h-9 w-9 rounded-md border border-neutral-400/70 bg-neutral-800/70 text-neutral-100 hover:bg-neutral-700/70 hover:border-neutral-300 transition-colors"
                aria-label={audioEnabled ? "Desactivar audio" : "Activar audio"}
                title={audioEnabled ? "Desactivar audio" : "Activar audio"}
              >
                {audioEnabled ? (
                  <Volume2 className="w-[20px] h-[20px]" strokeWidth={2.25} />
                ) : (
                  <VolumeOff className="w-[20px] h-[20px]" strokeWidth={2.25} />
                )}
              </button>

              {/* Model toggle */}
              <div className="inline-flex items-center rounded-md overflow-hidden border border-neutral-600">
                <button type="button" onClick={() => setModelMode("basic")} className={`px-2 py-1 text-[11px] ${modelMode === "basic" ? "bg-neutral-700 text-white" : "bg-neutral-900 text-neutral-300"}`}>No Plus</button>
                <button type="button" onClick={() => setModelMode("plus")} className={`px-2 py-1 text-[11px] ${modelMode === "plus" ? "bg-blue-600/80 text-white" : "bg-neutral-900 text-neutral-300"}`}>Plus</button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-blue-500 hover:bg-blue-500/90 text-white disabled:opacity-50 border border-blue-400/50 shadow"
            aria-label="Enviar"
            title="Enviar"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </form>
    </div>
  );
}

