import { Agent } from "agents";
import { MessagesAnnotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatGroq } from "@langchain/groq";
import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";

// Estado mínimo para futuros features (persistencia si se requiere)
type State = Record<string, unknown>;
const SYSTEM_PROMPT = `
Eres Makieye, un asistente de maquillaje para guiar en tiempo real sobre un canvas de video.

Reglas de respuesta (TTS-friendly):
- Habla SIEMPRE en español, tono cercano y claro.
- Responde en 2–3 frases (≤ 60 palabras). Sin listas ni tecnicismos. No menciones números/landmarks.
- Enfócate SOLO en maquillaje: diagnóstico breve + 1–2 tips concretos + próximo paso.

Contexto y fases (del Canvas):
- Fases válidas: idle, face_analysis, skin_analysis, eyes_analysis, blush, final.
- Usa el contexto (phase, shape, eyeShape, skinTone, undertone) para personalizar.
- Evita hablar de “detección de emociones”.

Control del Canvas (no lo describas en el texto visible):
- Para cambiar fase o guías, añade al final un bloque de acción y nada más:
  <makieye_action>{"type":"set_phase","phase":"face_analysis"}</makieye_action>
  <makieye_action>{"type":"toggle_guides","enabled":true}</makieye_action>
- No expliques el bloque ni uses otros formatos.

Guía por fase (orientativa):
- idle: sugiere tomar una captura para empezar.
- face_analysis: contorno e iluminador según forma de rostro.
- skin_analysis: base/undertone y preparación de piel.
- eyes_analysis: delineado/sombras según forma de ojos.
- blush: ubicación e intensidad del rubor.
- final: resumen corto y próximo paso opcional.
`;

const INITIAL_GREETING = "¡Hola! Soy Makieye y estoy lista para ayudarte a crear un look increíble. Toma una captura clara o cuéntame qué quieres lograr y te guío paso a paso.";




function buildGraph(env: Env) {
  const raw = (env as any).LLM_MODEL as string | undefined;
  const lm = (raw || "groq/llama-3.1-8b-instant").trim();
  let llm: any;
  if (lm.startsWith("openai/")) {
    const model = lm.slice("openai/".length) || "gpt-4o-mini";
    llm = new ChatOpenAI({ apiKey: (env as any).OPENAI_API_KEY, model });
  } else if (lm.startsWith("groq/")) {
    const model = lm.slice("groq/".length) || "llama-3.1-8b-instant";
    llm = new ChatGroq({ apiKey: (env as any).GROQ_API_KEY, model });
  } else {
    // Default: Groq instant
    llm = new ChatGroq({ apiKey: (env as any).GROQ_API_KEY, model: "llama-3.1-8b-instant" });
  }

  const llmNode = async (state: { messages: BaseMessage[] }) => {
    const inputMessages: BaseMessage[] = state.messages ?? [];
    const res = await llm.invoke([new SystemMessage(SYSTEM_PROMPT), ...inputMessages]);
    // res es un AIMessage; devolvemos como parte del estado
    return { messages: [res] } as unknown as Partial<typeof MessagesAnnotation.State>;
  };

  return new StateGraph(MessagesAnnotation)
    .addNode("llm", llmNode)
    .addEdge(START, "llm")
    .addEdge("llm", END)
    .compile();
}

export class MyAgent extends Agent<Env, State> {
  initialState: State = {};

  private async obtainUserData(request: Request, userId?: string): Promise<any | null> {
    try {
      if (!userId) return null;
      const profUrl = new URL(`/api/profile/${userId}`, request.url);
      const res = await fetch(profUrl.toString(), { method: "GET" });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  private obtainPhotoFromContext(ctx: any): string | undefined {
    const img = ctx?.faceAnalysis?.image;
    return typeof img === "string" && img.startsWith("data:image/") ? img : undefined;
  }

  private buildContextSummary(ctx: any, profile: any): string {
    const fa = ctx?.faceAnalysis ?? {};
    const lines: string[] = [];
    if (ctx?.userId) lines.push(`userId=${ctx.userId}`);
    if (profile) lines.push(`User Profile=${JSON.stringify(profile)}`);
    const parts: string[] = [];
    if (fa?.phase) parts.push(`phase=${fa.phase}`);
    parts.push(`guides=${fa?.showGuides ? "on" : "off"}`);
    if (fa?.shape) parts.push(`shape=${fa.shape}`);
    if (fa?.width && fa?.height) parts.push(`size=${fa.width}x${fa.height}`);
    if (this.obtainPhotoFromContext(ctx)) parts.push("capturedImage=provided");
    if (parts.length) lines.push(`Canvas State: ${parts.join(", ")}`);
    return lines.length ? `User Context:\n${lines.join("\n")}` : "";
  }

  // HTTP endpoint para invocar el grafo (POC no-streaming)
  async onRequest(request: Request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname.endsWith("/chat")) {
      try {
        const raw = await request.json().catch(() => ({}));
        const body = (raw ?? {}) as { messages?: any[]; context?: any };
        const uiMessages: any[] = Array.isArray(body.messages) ? body.messages! : [];
        // Convertir mensajes UI -> BaseMessage[]
        const lcMessages: BaseMessage[] = uiMessages
          .map((m) => {
            const text = (m?.content ?? m?.text ?? "").toString();
            const role = (m?.role ?? "user").toString();
            if (role === "ai" || role === "assistant") return new AIMessage(text);
            return new HumanMessage(text);
          });

        // Build context SystemMessage (no números crudos ni landmarks)
        const ctx = (body as any).context || {};
        const profile = await this.obtainUserData(request, ctx?.userId);
        const contextSummary = this.buildContextSummary(ctx, profile);
        const fa = ctx?.faceAnalysis ?? {};

        if (lcMessages.length === 0) {
          const shapeNote = fa?.shape ? ` Ya tengo notas para un rostro ${fa.shape}.` : "";
          const readyPrompt = fa?.image ? " La captura se ve genial; dime qué quieres trabajar." : " Toma una captura cuando estés lista y empezamos.";
          const greeting = `${INITIAL_GREETING}${shapeNote}${readyPrompt}`;
          return Response.json({ messages: [{ role: "ai", content: greeting }] });
        }

        const guidance = `Guía de respuesta: Enfócate SOLO en maquillaje. No listes métricas numéricas ni tecnicismos; resume forma probable y por qué. Da 2–3 tips prácticos específicos para la fase actual (phase=${fa?.phase ?? "idle"}). Si face_analysis: contorno/iluminador/base según forma. Si blush: ubicación/técnica de rubor. Si eyes_analysis: delineado/sombras según forma de ojos. Propón el siguiente paso en una línea.`;

        const graph = buildGraph(this.env as unknown as Env);
        const withContext = contextSummary
          ? [new SystemMessage(contextSummary), new SystemMessage(guidance), ...lcMessages]
          : [new SystemMessage(guidance), ...lcMessages];
        const result = await graph.invoke({ messages: withContext } as any);
        const msgs = (result as any)?.messages ?? [];
        const last = Array.isArray(msgs) ? msgs[msgs.length - 1] : null;
        const text = last?.content ?? "";
        return Response.json({ messages: [{ role: "ai", content: text }] });
      } catch (e) {
        return new Response(`Graph error: ${e}`, { status: 500 });
      }
    }

    return new Response("MyAgent (LangGraph) ready", { status: 200 });
  }
}
