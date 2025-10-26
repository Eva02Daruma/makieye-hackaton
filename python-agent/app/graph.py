import os
import httpx
from typing import TypedDict, Annotated, List, Dict, Any, Optional
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langchain_core.messages import BaseMessage, SystemMessage, HumanMessage, AIMessage
from langchain_core.tools import BaseTool
from langchain_openai import ChatOpenAI
from langchain_groq import ChatGroq

from .tools import build_tools

_WORKER_BASE_URL = os.getenv("WORKER_BASE_URL", "").rstrip("/")
_AGENT_SHARED_SECRET = os.getenv("AGENT_SHARED_SECRET", "")

# Hacer funcion para obtener de la api si el login status es True or False
def obtain_login_status(context: Dict[str, Any]) -> bool:
    try:
        return bool((context or {}).get("isLoggedIn", False))
    except Exception:
        return False

# Hacer funcion para obtener la foto actual del usuario y pasarla como parametro prompt
def obtainTakedPhoto(context: Dict[str, Any]):
    try:
        fa = (context or {}).get("faceAnalysis") or {}
        img = fa.get("image")
        return img if isinstance(img, str) and img else None
    except Exception:
        return None

def obtainCurrentCanvasState(context: Dict[str, Any]) -> Dict[str, Any]:
    try:
        fa = (context or {}).get("faceAnalysis") or {}
        return {
            "phase": fa.get("phase", "idle"),
            "showGuides": bool(fa.get("showGuides")),
            "shape": fa.get("shape"),
            "width": fa.get("width"),
            "height": fa.get("height"),
            "skinGroup": fa.get("skinGroup"),
            "undertone": fa.get("undertone"),
        }
    except Exception:
        return {"phase": "idle", "showGuides": False}

def PostNewCanvasState(context: Dict[str, Any]):
    """ Para que cuando se llame a una nueva state con el agente este sea enviado a la api o webhook para que el canvas del front cambie automaticamente   """
    try:
        state = obtainCurrentCanvasState(context)
        order = ["idle", "face_analysis", "skin_analysis", "eyes_analysis", "blush", "final"]
        curr = str(state.get("phase", "idle") or "idle")
        if curr in order:
            i = order.index(curr)
            nxt = order[i + 1] if i + 1 < len(order) else "final"
        else:
            nxt = "face_analysis"
        return f'<makieye_action>{{"type":"set_phase","phase":"{nxt}"}}</makieye_action>'
    except Exception:
        return '<makieye_action>{"type":"set_phase","phase":"face_analysis"}</makieye_action>'

# Obtener datos del usuario que inicio sesion desde la api para enviarlo como parametro prompt
def obtainUserData(context: Dict[str, Any]) -> Dict[str, Any]:
    try:
        uid = (context or {}).get("userId") or None
        user_name = (context or {}).get("userName") or None
        profile: Optional[Dict[str, Any]] = None
        if uid and _WORKER_BASE_URL:
            url = f"{_WORKER_BASE_URL}/api/profile/{uid}"
            headers = {"x-agent-token": _AGENT_SHARED_SECRET} if _AGENT_SHARED_SECRET else {}
            try:
                with httpx.Client(timeout=10.0) as client:
                    r = client.get(url, headers=headers)
                    if r.status_code // 100 == 2:
                        profile = r.json()
            except Exception:
                profile = None
        return {"userId": uid, "userName": user_name, "profile": profile}
    except Exception:
        return {"userId": None, "userName": None, "profile": None}


SYSTEM_PROMPT = """Eres Makieye, asistente de maquillaje. Guías en tiempo real sobre un canvas.

REGLAS DE RESPUESTA:
- Español, tono cercano y personal
- MÁXIMO 2 frases (≤30 palabras)
- Sin listas, tecnicismos ni números
- Enfoque: maquillaje práctico
- Usa el nombre del usuario si está disponible en el contexto
- Saludo inicial: 1 frase breve (ej: "¡Hola [nombre]! Toma una foto para empezar.")

CANVAS:
- Fases: idle, face_analysis, skin_analysis, eyes_analysis, blush, final
- Usa contexto (phase, shape, skinTone, undertone) para personalizar
- Cambia fase/guías con: <makieye_action>{"type":"set_phase","phase":"..."}</makieye_action>

TOOLS:
- call_blush: va a fase blush
- get_profile: lee perfil guardado
- save_profile: IMPORTANTE - guarda características detectadas (shape, skinTone, undertone). Llámala automáticamente cuando confirmes una detección.

GUÍA POR FASE:
- idle: pide captura
- face_analysis: contorno según forma
- skin_analysis: base/undertone
- eyes_analysis: delineado según forma
- blush: ubicación del rubor
- final: resumen breve
"""

GUIDANCE = "Da 1 tip concreto para la fase actual. Propón siguiente paso en 5 palabras."

class ChatState(TypedDict):
    messages: Annotated[List[BaseMessage], add_messages]


def _build_llm():
    if os.getenv("OPENAI_API_KEY"):
        model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        return ChatOpenAI(model=model, temperature=0.2)
    if os.getenv("GROQ_API_KEY"):
        model = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
        return ChatGroq(model=model, temperature=0)
    raise RuntimeError("Missing OPENAI_API_KEY or GROQ_API_KEY for the Python agent")


def build_graph(context: Dict[str, Any]):
    # Eval helpers (no side effects) con contexto explícito
    _ = obtain_login_status(context)
    _ = obtainTakedPhoto(context)
    tools: List[BaseTool] = build_tools(context or {})
    llm = _build_llm().bind_tools(tools)

    def llm_node(state: ChatState):
        res = llm.invoke(state["messages"])  # type: ignore[arg-type]
        return {"messages": [res]}

    tool_node = ToolNode(tools)

    def should_continue(state: ChatState):
        last = state["messages"][-1]
        if isinstance(last, AIMessage) and getattr(last, "tool_calls", None):
            return "tools"
        return END

    graph = StateGraph(ChatState)
    graph.add_node("llm", llm_node)
    graph.add_node("tools", tool_node)
    graph.add_edge(START, "llm")
    graph.add_conditional_edges("llm", should_continue, {"tools": "tools", END: END})
    graph.add_edge("tools", "llm")
    return graph.compile(), SYSTEM_PROMPT, GUIDANCE
