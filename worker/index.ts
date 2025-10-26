import { ChatGroq } from "@langchain/groq";
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import apiApp from "../src/api/app";

// Inline system prompt (TTS‑friendly, alineado con myAgent)
// const SYSTEM_PROMPT = `
// Eres Makieye, un asistente de maquillaje para guiar en tiempo real sobre un canvas de video.

// Reglas de respuesta (TTS-friendly):
// - Habla SIEMPRE en español, tono cercano y claro.
// - Responde en 2–3 frases (≤ 60 palabras). Sin listas ni tecnicismos. No menciones números/landmarks.
// - Enfócate SOLO en maquillaje: diagnóstico breve + 1–2 tips concretos + próximo paso.
// - Si el usuario no ha iniciado sesión (User Context sin userId), indícale amablemente que debe iniciar sesión para continuar.

// Contexto y fases (del Canvas):
// - Fases válidas: idle, face_analysis, skin_analysis, eyes_analysis, blush, final.
// - Usa el contexto (phase, shape, eyeShape, skinTone, undertone) para personalizar.
// - Evita hablar de “detección de emociones”.

// Control del Canvas (no lo describas en el texto visible):
// - Para cambiar fase o guías, añade al final un bloque de acción y nada más:
//   <makieye_action>{"type":"set_phase","phase":"face_analysis"}</makieye_action>
//   <makieye_action>{"type":"toggle_guides","enabled":true}</makieye_action>
// - No expliques el bloque ni uses otros formatos.

// Guía por fase (orientativa):
// - idle: sugiere tomar una captura para empezar.
// - face_analysis: contorno e iluminador según forma de rostro.
// - skin_analysis: base/undertone y preparación de piel.
// - eyes_analysis: delineado/sombras según forma de ojos.
// - blush: ubicación e intensidad del rubor.
// - final: resumen corto y próximo paso opcional.
// `;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Simple chat endpoint using Groq + LangChain (no Agents routing)
    if (url.pathname === "/api/agent/chat" && request.method === "POST") {
      try {
        // Bridge LangSmith -> LangChain env names in Workers
        const proc = ((globalThis as any).process = (globalThis as any).process || { env: {} });
        proc.env = proc.env || {};
        if ((env as any).LANGSMITH_API_KEY) proc.env.LANGCHAIN_API_KEY = (env as any).LANGSMITH_API_KEY;
        if ((env as any).LANGSMITH_ENDPOINT) proc.env.LANGCHAIN_ENDPOINT = (env as any).LANGSMITH_ENDPOINT;
        if ((env as any).LANGSMITH_PROJECT) proc.env.LANGCHAIN_PROJECT = (env as any).LANGSMITH_PROJECT;
        if ((env as any).LANGSMITH_TRACING) proc.env.LANGCHAIN_TRACING_V2 = String((env as any).LANGSMITH_TRACING);

        const body = (await request.json().catch(() => ({}))) as { messages?: any[]; context?: any; modelMode?: string; modelId?: string };
        const uiMessages: any[] = Array.isArray(body.messages) ? body.messages! : [];
        const lcMessages: BaseMessage[] = uiMessages.map((m) => {
          const text = (m?.content ?? m?.text ?? "").toString();
          const role = (m?.role ?? "user").toString();
          if (role === "ai" || role === "assistant") return new AIMessage(text);
          return new HumanMessage(text);
        });

        const resolveGroqModel = (e: any): string => {
          const DEFAULT = "llama-3.1-8b-instant";
          const raw = e?.LLM_MODEL ? String(e.LLM_MODEL).trim() : "";
          if (!raw) return DEFAULT;
          // Accept only explicit groq/<model> or a known Groq model id; ignore other providers.
          if (raw.startsWith("groq/")) return raw.slice("groq/".length) || DEFAULT;
          const known = [
            "llama-3.1-8b-instant",
            "mixtral-8x7b-32768",
            "gemma2-9b-it"
          ];
          if (known.includes(raw)) return raw;
          return DEFAULT;
        };

        // Build context summary SystemMessage if provided
        const ctx = (body as any).context || {};
        // Sanitize/override session from cookie (do not trust front localStorage)
        try {
          const meUrl = new URL('/api/session/me', request.url);
          const meRes = await fetch(meUrl.toString(), { headers: { Cookie: request.headers.get('Cookie') || '' } });
          if (meRes.ok) {
            const meJson = (await meRes.json().catch(() => ({}))) as any;
            const uid = (meJson && typeof meJson === 'object' ? (meJson as any).userId : null) || null;
            if (uid) {
              (ctx as any).userId = uid;
              (ctx as any).isLoggedIn = true;
            } else {
              (ctx as any).isLoggedIn = false;
              if ((ctx as any).userId) delete (ctx as any).userId;
            }
          }
        } catch {}
        let profileText = "";
        try {
          const uid = (ctx as any)?.userId as string | undefined;
          if (uid) {
            const profUrl = new URL(`/api/profile/${uid}`, request.url);
            const profRes = await fetch(profUrl.toString(), { method: "GET" });
            if (profRes.ok) {
              const profJson = await profRes.json();
              profileText = `\nUser Profile: ${JSON.stringify(profJson)}`;
            }
          }
        } catch {}
        const fa = (ctx as any)?.faceAnalysis ?? {};
        const metricsTag = fa?.metrics ? ", metrics=available" : ""; // do not leak numbers
        const faSummary = fa ? `Canvas State: phase=${fa.phase ?? "idle"}, guides=${fa.showGuides ? "on" : "off"}, shape=${fa.shape ?? ""}, size=${fa.width ?? "?"}x${fa.height ?? "?"}${metricsTag}${fa.image ? ", capturedImage=provided" : ""}` : "";
        const contextSummary = `User Context:\nuserId=${(ctx as any)?.userId ?? ""}${profileText}\n${faSummary}`.trim();
        const guidance = `Guía de respuesta: Enfócate SOLO en maquillaje. No listes métricas numéricas ni tecnicismos; resume forma probable y por qué. Da 2–3 tips prácticos específicos para la fase actual (phase=${fa?.phase ?? "idle"}). Si phase=face_analysis: contorno/iluminador/base según forma. Si phase=blush: ubicación y técnica del rubor. Si phase=eyes_analysis: delineado/sombras según forma de ojos. Propón el siguiente paso en una línea.`;

        // Login gating: si no hay userId, no llames al modelo
        if (!(ctx as any)?.userId) {
          const gating = "¿Quieres que guarde tu progreso? Dime tu nombre o inicia sesión para continuar." +
            "\n\n<makieye_action>{\"type\":\"request_login\"}</makieye_action>";
          return Response.json({ messages: [{ role: "ai", content: gating }] });
        }
        // Decide provider based on modelMode
        const usePlus = String(body.modelMode || "").toLowerCase() === "plus";
        if (usePlus && (env as any).AI) {
          // Workers AI path (supports vision). Try to include capture image if provided.
          const modelIdRaw = (env as any).VISION_LLM_MODEL || body.modelId || "meta/llama-3.2-11b-vision-instruct";
          const modelId = modelIdRaw.startsWith("@cf/") ? modelIdRaw : `@cf/${modelIdRaw}`;
          // Build compact system and user content
          const sys = [SYSTEM_PROMPT, contextSummary, guidance].filter(Boolean).join("\n\n");
          // Get last user text
          let lastUser = "";
          for (let i = lcMessages.length - 1; i >= 0; i--) {
            if (lcMessages[i] instanceof HumanMessage) { lastUser = String(lcMessages[i].content ?? ""); break; }
          }
          // Workers AI multimodal expects input_text/input_image content types
          const contents: any[] = [{ type: "input_text", text: lastUser || "" }];
          if (fa?.image && typeof fa.image === "string") {
            contents.push({ type: "input_image", image_url: fa.image });
          }
          const aiInput = { messages: [ { role: "system", content: sys }, { role: "user", content: contents } ] } as any;
          try {
            const result = await (env as any).AI.run(modelId, aiInput);
            let text = "";
            if (result?.output_text) text = result.output_text;
            else if (result?.response) text = result.response;
            else if (Array.isArray(result?.choices)) text = String(result.choices?.[0]?.message?.content ?? "");
            else text = typeof result === "string" ? result : JSON.stringify(result);
            return Response.json({ messages: [{ role: "ai", content: text }] });
          } catch (e) {
            // Fall through to Groq path below if Workers AI fails (e.g., 1031)
          }
        }

        // If Python agent URL is configured, proxy basic mode first
        if (!usePlus && (env as any).PY_AGENT_URL) {
          try {
            const pyUrlBase = (env as any).PY_AGENT_URL as string;
            const pyUrl = new URL('/agent/chat', pyUrlBase).toString();
            const token = (env as any).AGENT_SHARED_SECRET || '';
            const proxied = await fetch(pyUrl, {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-agent-token': token },
              body: JSON.stringify({ messages: uiMessages, context: ctx, modelMode: body.modelMode || 'basic' })
            });
            if (proxied.ok) {
              const json = await proxied.json();
              return Response.json(json);
            }
          } catch {}
        }

        // Default Groq path
        if (!(env as any).GROQ_API_KEY) {
          return new Response("Missing GROQ_API_KEY", { status: 500 });
        }
        const llm = new ChatGroq({ apiKey: (env as any).GROQ_API_KEY, model: resolveGroqModel(env as any) });
        const messagesForLLM: BaseMessage[] = [
          new SystemMessage(SYSTEM_PROMPT),
          ...(contextSummary ? [new SystemMessage(contextSummary)] : []),
          new SystemMessage(guidance),
          ...lcMessages,
        ];
        const res = await llm.invoke(messagesForLLM);
        const text = (res?.content as string) ?? "";
        return Response.json({ messages: [{ role: "ai", content: text }] });
      } catch (e) {
        return new Response(`agent error: ${e}`, { status: 500 });
      }
    }

    // ElevenLabs TTS proxy (secure: uses Worker env secret)
    if (url.pathname === "/api/tts" && request.method === "POST") {
      try {
        if (!env.ELEVENLABS_API_KEY) {
          return new Response(null, { status: 204 });
        }
        const body = (await request.json().catch(() => ({}))) as any;
        const text = (body?.text ?? "").toString();
        const t = text.slice(0, 4000); // API text limit safeguard
        if (!t) return new Response(null, { status: 204 });
        const voice = (body?.voiceId as string) || ((env as any).ELEVENLABS_VOICE_ID as string) || "pNInz6obpgDQGcFmaJgB";
        const modelId = (body?.model_id as string) || ((env as any).ELEVENLABS_MODEL_ID as string) || "eleven_multilingual_v2";
        const languageCode = (body?.language_code as string) ?? ((env as any).ELEVENLABS_LANG_CODE as string) ?? 'es';
        const outputFormat = (body?.output_format as string) || ((env as any).ELEVENLABS_OUTPUT_FORMAT as string) || "mp3_44100_128";
        const latency = typeof body?.latency === "number" ? body.latency : undefined;
        const qs = new URLSearchParams();
        if (outputFormat) qs.set("output_format", outputFormat);
        if (typeof latency === "number") qs.set("optimize_streaming_latency", String(latency));
        const streamUrl = `https://api.elevenlabs.io/v1/text-to-speech/${voice}/stream?${qs.toString()}`;
        const payload: any = { text: t, model_id: modelId };
        if (languageCode) payload.language_code = languageCode;
        if (body?.voice_settings && typeof body.voice_settings === "object") payload.voice_settings = body.voice_settings;
        const res = await fetch(streamUrl, {
          method: "POST",
          headers: {
            accept: "audio/mpeg",
            "content-type": "application/json",
            "xi-api-key": env.ELEVENLABS_API_KEY as string
          },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          return new Response(null, { status: 204 });
        }
        return new Response(res.body, { status: 200, headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
      } catch (e) {
        return new Response(null, { status: 204 });
      }
    }

    if (url.pathname.startsWith("/agents")) {
      // Disabled in this POC to avoid Durable Object routing errors in dev.
      // Use /api/agent/chat instead.
      return new Response("Agents routing disabled. Use /api/agent/chat.", { status: 404 });
    }

    if (url.pathname.startsWith("/api/")) {
      // Delegate to Hono API app for remaining routes
      return apiApp.fetch(request, env);
    }

		return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
