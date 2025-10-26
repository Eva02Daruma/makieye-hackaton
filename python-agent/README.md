# Makieye Python Agent (FastAPI + LangGraph)

Este servicio orquesta el agente de maquillaje con LangGraph/LangChain/LangSmith.

## Características
- **LLM**: OpenAI (gpt-4o-mini) o Groq (llama-3.1-8b-instant) según env.
- **Visión multimodal**: si el usuario captura una foto, se envía como `image_url` al LLM.
- **Tools**:
  - `set_phase(phase)` → cambia fase del canvas (face_analysis, blush, etc.)
  - `toggle_guides(enabled)` → muestra/oculta guías
  - `call_blush()` → atajo a fase "blush"
  - `save_profile(shape?, skin_group?, undertone?)` → guarda perfil en D1 (via Worker)
  - `get_profile()` → lee perfil guardado (forma rostro, tono piel, undertone, ojos)
- **LangSmith tracing**: opcional (configura LANGCHAIN_* vars).

## Requisitos
- Python 3.10+
- pip install -r requirements.txt

## Variables de entorno
```bash
# Requeridas
AGENT_SHARED_SECRET=dev123  # mismo valor que Worker
WORKER_BASE_URL=http://localhost:5173  # (dev) o https://tu-worker (prod)
GROQ_API_KEY=gsk_...  # O OPENAI_API_KEY

# Opcionales
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
GROQ_MODEL=llama-3.1-8b-instant
LANGCHAIN_API_KEY=...
LANGCHAIN_PROJECT=makieye
LANGCHAIN_TRACING_V2=true
```

## Desarrollo local
```bash
cd python-agent
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

export AGENT_SHARED_SECRET=dev123
export WORKER_BASE_URL=http://localhost:5173
export GROQ_API_KEY=gsk_...

uvicorn app.main:app --reload --port 8000
```

O desde el package.json del proyecto:
```bash
npm run dev:py
```

## Endpoints
- **GET /health** → `{ ok: true, worker: bool }`
- **POST /agent/chat**
  - Body: `{ messages: [{role, content}], context: { userId?, faceAnalysis? }, modelMode? }`
  - Respuesta: `{ messages: [{role:"ai", content}] }`
  - Si `context.faceAnalysis.image` está presente, se envía al LLM como multimodal.

## Flujo con imagen capturada
1. Usuario toma foto en `reactWebCam.tsx` → guarda en `faceAnalysis.image` (data URL base64)
2. UI envía `POST /api/agent/chat` (Worker) con `context.faceAnalysis.image`
3. Worker decide:
   - **Plus** → usa Workers AI (visión) directamente
   - **No Plus** → proxy a Python `/agent/chat`
4. Python agent:
   - Detecta `image` en context
   - Reemplaza último HumanMessage con content multimodal: `[{type:"text"}, {type:"image_url", image_url:{url:...}}]`
   - LLM (OpenAI/Groq vision) procesa texto + imagen
   - Devuelve respuesta + acciones `<makieye_action>{...}</makieye_action>`
5. UI parsea acciones y actualiza canvas

## Flujo con perfil del usuario
- Si el agente necesita personalizar consejos:
  - Usa tool `get_profile()` → hace GET `/api/profile/:userId` (Worker → D1)
  - Devuelve: "Perfil del usuario: Forma de rostro=oval, Tono de piel=medium, Undertone=warm, Forma de ojos=almond"
- Si el agente detecta características nuevas:
  - Usa tool `save_profile(shape="oval", skin_group="medium", undertone="warm")` → POST `/api/profile` (Worker → D1)

## Despliegue (Railway/Render/Cloud Run)
1. Sube carpeta `python-agent` al repositorio
2. Configura build command: `pip install -r requirements.txt`
3. Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Variables de entorno:
   - `AGENT_SHARED_SECRET` (mismo que Worker)
   - `WORKER_BASE_URL` (https://tu-worker)
   - `GROQ_API_KEY` o `OPENAI_API_KEY`
   - (Opcional) `LANGCHAIN_*`
5. En el Worker:
   - Setea `PY_AGENT_URL` = https://tu-python-agent
   - `wrangler secret put AGENT_SHARED_SECRET --env production`
6. Deploy Worker: `npm run deploy:prod`

## Notas
- Workers AI (Plus) ya tiene visión nativa; este Python agent añade visión para el modo "No Plus" si usas OpenAI gpt-4-vision o similar.
- Si usas Groq, revisa si el modelo tiene soporte de visión (no todos lo tienen).
- El Worker sigue manejando auth, D1, cookies y TTS; el Python solo orquesta el agente.
