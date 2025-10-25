import { useEffect, useRef, useState } from "react";
import { useAgent } from "agents/react";
import { useAgentChat } from "agents/ai-react";
import gsap from "gsap";

export default function AgentChatUI() {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const agent = useAgent({ agent: "chat" });

  const { messages, sendMessage, stop, status, clearHistory } =
    useAgentChat({ agent });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    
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

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    try {
      setBusy(true);
      await sendMessage({
        role: "user",
        parts: [{ type: "text", text: input }],
      });
      setInput("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full h-full min-h-0 flex flex-col rounded-xl border border-neutral-800/70 bg-neutral-900/60 backdrop-blur-sm shadow-sm overflow-hidden">
      <div className="px-3 md:px-4 py-2 border-b border-neutral-800/70 flex items-center gap-2">
        <div className="flex items-center gap-2">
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
          <button
            onClick={() => clearHistory()}
            disabled={busy || status === "streaming"}
            className="text-xs px-2.5 py-1 rounded-md border border-neutral-800 hover:bg-neutral-800/50 disabled:opacity-50"
          >
            Clear
          </button>
          {(status === "submitted" || status === "streaming") && (
            <button
              type="button"
              onClick={stop}
              className="text-xs px-2.5 py-1 rounded-md border border-neutral-800 hover:bg-neutral-800/50"
            >
              Stop
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 md:p-4 space-y-3 bg-neutral-900/20">
        {messages.map((m: any) => {
          const isUser = m.role === "user";
          const textParts = (m.parts || [])
            .filter((p: any) => p.type === "text")
            .map((p: any) => (p && typeof p === "object" && "text" in p ? (p.text as string) ?? "" : ""));
          return (
            <div key={m.id} data-message-id={m.id} className={`mb-2 flex ${isUser ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] md:max-w-[80%] whitespace-pre-wrap rounded-lg border px-3 py-2 ${isUser ? "bg-blue-500/10 border-blue-400/30" : "bg-neutral-900/70 border-neutral-700"}`}>
                {textParts.length > 0 ? textParts.join("\n\n") : ""}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="p-2 md:p-3 border-t border-neutral-800/70 bg-neutral-900/40 backdrop-blur-sm shrink-0">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregunta, aprende y crea looks increíbles..."
              rows={1}
              className="placeholder:text-neutral-500 flex w-full rounded-md border border-neutral-800 bg-neutral-900/80 px-3 py-2 text-base md:text-sm transition-colors outline-none focus:ring-2 focus:ring-neutral-700 resize-none max-h-52 overflow-y-auto"
            />

            <div className="p-2 flex items-center justify-between">
              <div className="flex gap-2 items-center">
                {/* Tabs pill */}
                <div className="inline-flex items-center gap-1 bg-neutral-800 text-neutral-300 p-[3px] border border-neutral-700 rounded-full shadow">
                  <button type="button" className="h-8 w-10 rounded-full inline-flex items-center justify-center bg-neutral-900 text-neutral-100 border border-neutral-700 shadow-sm" aria-label="Chat activo">
                    {/* message-square icon */}
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                  <button type="button" className="h-8 w-10 rounded-full inline-flex items-center justify-center hover:bg-neutral-900/50 text-neutral-400" aria-label="Canvas (pronto)" disabled>
                    {/* cpu icon */}
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width="16" height="16" rx="2" /><rect x="8" y="8" width="8" height="8" rx="1" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* sparkles */}
                <button type="button" className="inline-flex items-center justify-center h-8 w-8 rounded-full border border-neutral-700 bg-neutral-900/50 hover:bg-neutral-800/70" aria-label="Sugerencias">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                    <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
                    <path d="M20 3v4" /><path d="M22 5h-4" /><path d="M4 17v2" /><path d="M5 18H3" />
                  </svg>
                </button>
                {/* paperclip */}
                <button type="button" className="inline-flex items-center justify-center h-8 w-8 rounded-full border border-neutral-700 bg-neutral-900/50 hover:bg-neutral-800/70" aria-label="Adjuntar">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                    <path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-blue-500 hover:bg-blue-500/90 text-white disabled:opacity-50 border border-blue-400/40 shadow"
            aria-label="Enviar"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <path d="m5 12 7-7 7 7" /><path d="M12 19V5" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}

