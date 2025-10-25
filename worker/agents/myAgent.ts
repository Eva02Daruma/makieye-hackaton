import { Agent } from "agents";
import { MessagesAnnotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatGroq } from "@langchain/groq";

// Estado mínimo para futuros features (persistencia si se requiere)
type State = Record<string, unknown>;

const SYSTEM_PROMPT = `
Eres Makieye, un agente de belleza que guía maquillaje personalizado usando un canvas con MediaPipe.
Reglas clave:
- Guía paso a paso y adapta indicaciones a los rasgos del usuario.
- No coloques controles en el canvas: es solo guía visual.
- Colores UI: holo/transparente con efecto vidrio.
- Puedes pedir activar herramientas (rubor, intensidad, auto color, landmarks) que el sistema aplicará.
- Responde de forma breve y en español latino.
`;

function buildGraph(env: Env) {
  const modelName = (env as any).LLM_MODEL || "groq/llama-3.1-70b-versatile";
  const llm = new ChatGroq({ apiKey: (env as any).GROQ_API_KEY, model: modelName });

  const llmNode = async (state: typeof MessagesAnnotation.State) => {
    const msgs = (state.messages as any[]) || [];
    // Obtén el último mensaje del usuario o concatena breve contexto
    const lastUser = [...msgs].reverse().find((m) => m.role === "user" || m.role === "human");
    const userText = (lastUser?.content as string) || "Hola";

    const prompt = `${SYSTEM_PROMPT}\nUsuario: ${userText}`;
    const res = await llm.invoke(prompt);
    const content = typeof res?.content === "string" ? res.content : JSON.stringify(res?.content);
    return { messages: [{ role: "ai", content }] } as Partial<typeof MessagesAnnotation.State>;
  };

  return new StateGraph(MessagesAnnotation)
    .addNode("llm", llmNode)
    .addEdge(START, "llm")
    .addEdge("llm", END)
    .compile();
}

export class MyAgent extends Agent<Env, State> {
  initialState: State = {};

  // HTTP endpoint para invocar el grafo (POC no-streaming)
  async onRequest(request: Request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname.endsWith("/chat")) {
      try {
        const body = await request.json().catch(() => ({ messages: [] }));
        const messages = Array.isArray(body?.messages) ? body.messages : [];
        const graph = buildGraph(this.env as unknown as Env);
        const result = await graph.invoke({ messages });
        return Response.json(result);
      } catch (e) {
        return new Response(`Graph error: ${e}`, { status: 500 });
      }
    }

    return new Response("MyAgent (LangGraph) ready", { status: 200 });
  }
}
