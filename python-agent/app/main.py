import os
from typing import Any, Dict, List, Optional
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage

from .graph import build_graph

APP_TOKEN = os.getenv("AGENT_SHARED_SECRET", "")
WORKER_BASE_URL = os.getenv("WORKER_BASE_URL", "")

class UIMsg(BaseModel):
    role: str
    content: str

class ChatBody(BaseModel):
    messages: List[UIMsg] = []
    context: Dict[str, Any] = {}
    modelMode: Optional[str] = None

class ChatResponse(BaseModel):
    messages: List[UIMsg]

app = FastAPI(title="Makieye Python Agent", version="0.1.0")

@app.get("/health")
async def health():
    return {"ok": True, "worker": bool(WORKER_BASE_URL)}

@app.post("/agent/chat", response_model=ChatResponse)
async def chat(body: ChatBody, x_agent_token: Optional[str] = Header(default=None)):
    if APP_TOKEN and (x_agent_token or "") != APP_TOKEN:
        raise HTTPException(status_code=401, detail="invalid token")

    graph, SYSTEM_PROMPT, GUIDANCE = build_graph(body.context or {})

    # Login gating: si no hay sesión iniciada, devuelve solicitud de inicio de sesión
    ctx = body.context or {}
    is_logged_in = ctx.get("isLoggedIn", False)
    if not is_logged_in:
        gating = "Inicia sesión para empezar.\n\n<makieye_action>{\"type\":\"request_login\"}</makieye_action>"
        return ChatResponse(messages=[UIMsg(role="ai", content=gating)])

    # Convert UI messages to LangChain messages
    lc_messages = []
    for m in body.messages or []:
        role = (m.role or "user").lower()
        text = (m.content or "")
        if role in ("ai", "assistant"):
            lc_messages.append(AIMessage(text))
        else:
            lc_messages.append(HumanMessage(text))
    
    # If image is provided in context, attach it to the last user message (multimodal)
    fa = ctx.get("faceAnalysis") or {}
    image_url = fa.get("image")
    if image_url and lc_messages:
        # Replace last HumanMessage with multimodal content (text + image)
        last_idx = -1
        for i in range(len(lc_messages) - 1, -1, -1):
            if isinstance(lc_messages[i], HumanMessage):
                last_idx = i
                break
        if last_idx >= 0:
            old_text = lc_messages[last_idx].content or ""
            lc_messages[last_idx] = HumanMessage(
                content=[
                    {"type": "text", "text": old_text},
                    {"type": "image_url", "image_url": {"url": image_url}}
                ]
            )

    # Prepend system context
    is_logged_in = ctx.get("isLoggedIn", False)
    user_name = ctx.get("userName", "")
    sys = [SystemMessage(SYSTEM_PROMPT)]
    
    # If no previous messages, add explicit instruction for brief greeting
    if not lc_messages:
        if user_name:
            sys.append(SystemMessage(f"SALUDO INICIAL: Saluda al usuario por su nombre '{user_name}' con UNA frase corta (máximo 8 palabras). Ejemplo: '¡Hola {user_name}! Toma una foto para empezar.'"))
        else:
            sys.append(SystemMessage("SALUDO INICIAL: Responde con UNA frase corta (máximo 8 palabras). Ejemplo: '¡Hola! Toma una foto para empezar.'"))
    
    ctx_txt = []
    # Add login status as explicit boolean
    ctx_txt.append(f"Usuario ha iniciado sesión: {is_logged_in}")
    if user_name:
        ctx_txt.append(f"Nombre del usuario: {user_name}")
    if ctx.get("userId"):
        ctx_txt.append(f"userId={ctx['userId']}")
    if fa:
        phase = fa.get("phase", "idle")
        shape = fa.get("shape", "")
        guides = "on" if fa.get("showGuides") else "off"
        size = f"{fa.get('width','?')}x{fa.get('height','?')}"
        skin_group = fa.get("skinGroup", "")
        undertone = fa.get("undertone", "")
        ctx_txt.append(f"Canvas State: phase={phase}, guides={guides}, shape={shape}, size={size}")
        if skin_group or undertone:
            ctx_txt.append(f"Skin detected: group={skin_group}, undertone={undertone}")
            ctx_txt.append("IMPORTANTE: Detectaste características faciales. Usa save_profile para guardarlas en la base de datos.")
        if image_url:
            ctx_txt.append("Image captured: available for vision analysis")
    if ctx_txt:
        sys.append(SystemMessage("User Context:\n" + "\n".join(ctx_txt)))
    sys.append(SystemMessage(GUIDANCE))

    result = await graph.ainvoke({"messages": [*sys, *lc_messages]})
    last = result["messages"][-1]
    text = last.content if isinstance(last, (AIMessage, HumanMessage)) else str(last)
    return ChatResponse(messages=[UIMsg(role="ai", content=text)])
