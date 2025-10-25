import { Cloud, BracketsAngle, Cpu, Brain, MicrophoneStage, VideoCamera, Lightning, RocketLaunch } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type Item = { name: string; icon: ReactNode; url?: string; tag?: string };

const ITEMS: Item[] = [
  { name: "Cloudflare Workers", icon: <Cloud size={16} weight="bold" />, url: "https://developers.cloudflare.com/workers/" },
  { name: "Cloudflare Agents", icon: <RocketLaunch size={16} weight="bold" />, url: "https://developers.cloudflare.com/agents/" },
  { name: "Hono", icon: <BracketsAngle size={16} weight="bold" />, url: "https://hono.dev/" },
  { name: "Groq LLM", icon: <Cpu size={16} weight="bold" />, url: "https://groq.com/" },
  { name: "LangChain", icon: <Brain size={16} weight="bold" />, url: "https://js.langchain.com/" },
  { name: "LangGraph", icon: <Brain size={16} />, url: "https://langgraph.dev/" },
  { name: "LangSmith", icon: <Lightning size={16} weight="bold" />, url: "https://www.langchain.com/langsmith" },
  { name: "ElevenLabs TTS", icon: <MicrophoneStage size={16} weight="bold" />, url: "https://elevenlabs.io/" },
  { name: "MediaPipe FaceMesh", icon: <VideoCamera size={16} weight="bold" />, url: "https://developers.google.com/mediapipe" },
  { name: "React", icon: <BracketsAngle size={16} />, url: "https://react.dev/" },
  { name: "TailwindCSS", icon: <BracketsAngle size={16} />, url: "https://tailwindcss.com/" }
];

export default function PoweredByInfo() {
  return (
    <div className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 backdrop-blur-sm p-3 md:p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium text-neutral-200">Powered by</h3>
        <span className="text-[11px] text-neutral-400">Makieye • stack</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {ITEMS.map((it) => (
          <a
            key={it.name}
            href={it.url}
            target="_blank"
            rel="noreferrer noopener"
            className="group inline-flex items-center gap-2 rounded-md border border-neutral-700/80 bg-neutral-900/60 px-2.5 py-2 text-xs text-neutral-200 hover:border-neutral-500 hover:bg-neutral-800/70 transition-colors"
          >
            <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-neutral-800 border border-neutral-700 text-neutral-100">
              {it.icon}
            </span>
            <span className="truncate">{it.name}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

{/* <a href="https://groq.com" target="_blank" rel="noopener noreferrer">
  <img
    src="https://console.groq.com/powered-by-groq-light.svg"
    alt="Powered by Groq for fast inference."
  />
</a> */}
