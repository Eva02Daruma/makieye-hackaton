import os
from typing import Optional, Literal, List
import httpx
from langchain_core.tools import tool

PHASE = Literal["idle", "face_analysis", "skin_analysis", "eyes_analysis", "blush", "final"]

@tool
def set_phase(phase: PHASE) -> str:
    """Cambia la etapa visual del canvas. No describas la acción; solo devuelve el bloque de acción para que la UI lo ejecute."""
    return f"<makieye_action>{{\"type\":\"set_phase\",\"phase\":\"{phase}\"}}</makieye_action>"

@tool
def toggle_guides(enabled: bool) -> str:
    """Muestra u oculta las guías del canvas. Devuelve el bloque de acción correspondiente."""
    flag = "true" if enabled else "false"
    return f"<makieye_action>{{\"type\":\"toggle_guides\",\"enabled\":{flag}}}</makieye_action>"

@tool
def call_blush() -> str:
    """Alias rápido para ir a la fase de rubor (blush)."""
    return set_phase.run("blush")


def make_save_profile_tool(worker_base_url: str, token: str, user_id: Optional[str]):
    """Crea una herramienta para guardar el perfil facial en el Worker (D1)."""

    @tool
    def save_profile(shape: Optional[str] = None, skin_group: Optional[str] = None, undertone: Optional[str] = None) -> str:
        """Guarda en el perfil del usuario su forma de rostro y/o skintone. Usa esta herramienta cuando el usuario pida guardar o cuando completes una estimación estable."""
        if not user_id:
            return "Necesitas iniciar sesión para guardar tu perfil. <makieye_action>{\"type\":\"request_login\"}</makieye_action>"
        url = worker_base_url.rstrip("/") + "/api/profile"
        # DB actual no acepta 'olive' en undertone
        if undertone == "olive":
            undertone_mapped = "neutral"
        else:
            undertone_mapped = undertone
        payload = {
            "id": user_id,
            "shape": shape,
            "skinTone": skin_group,
            "undertone": undertone_mapped,
        }
        try:
            headers = {"content-type": "application/json", "x-agent-token": token}
            r = httpx.post(url, json=payload, headers=headers, timeout=10.0)
            if r.status_code // 100 == 2:
                return "Perfil guardado correctamente."
            return f"No pude guardar el perfil (HTTP {r.status_code})."
        except Exception:
            return "No pude conectar con el servidor para guardar tu perfil."

    return save_profile


def make_get_profile_tool(worker_base_url: str, token: str, user_id: Optional[str]):
    """Crea una herramienta para leer el perfil facial del usuario desde el Worker (D1)."""

    @tool
    def get_profile() -> str:
        """Lee el perfil del usuario (forma de rostro, tono de piel, undertone, forma de ojos) desde la base de datos. Úsala cuando necesites personalizar consejos o confirmar características."""
        if not user_id:
            return "No hay sesión activa. No se puede obtener el perfil."
        url = worker_base_url.rstrip("/") + f"/api/profile/{user_id}"
        try:
            headers = {"x-agent-token": token}
            r = httpx.get(url, headers=headers, timeout=10.0)
            if r.status_code // 100 == 2:
                data = r.json()
                shape = data.get("shape") or "no definida"
                skin = data.get("skinTone") or "no definido"
                under = data.get("undertone") or "no definido"
                eye = data.get("eyeShape") or "no definida"
                return f"Perfil del usuario: Forma de rostro={shape}, Tono de piel={skin}, Undertone={under}, Forma de ojos={eye}"
            return f"No pude obtener el perfil (HTTP {r.status_code})."
        except Exception:
            return "No pude conectar con el servidor para obtener el perfil."

    return get_profile


def build_tools(context: dict) -> List:
    worker_base = os.getenv("WORKER_BASE_URL", "")
    shared = os.getenv("AGENT_SHARED_SECRET", "")
    user_id = (context or {}).get("userId") if isinstance(context, dict) else None
    tools: List = [set_phase, toggle_guides, call_blush]
    if worker_base:
        tools.append(make_save_profile_tool(worker_base, shared, user_id))
        tools.append(make_get_profile_tool(worker_base, shared, user_id))
    return tools
