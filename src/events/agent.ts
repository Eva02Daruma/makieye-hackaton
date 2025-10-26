const eventName = "makieye:agent:system_message" as const;

export type AgentSuggestion = {
  label: string;
  prompt: string;
};

export type AgentSystemMessagePayload = {
  text: string;
  suggestions?: AgentSuggestion[];
};

export function emitAgentSystemMessage(payload: AgentSystemMessagePayload) {
  try {
    window.dispatchEvent(
      new CustomEvent<AgentSystemMessagePayload>(eventName, { detail: payload })
    );
  } catch {}
}

export function subscribeAgentSystemMessage(
  handler: (payload: AgentSystemMessagePayload) => void
) {
  const listener = (event: Event) => {
    const custom = event as CustomEvent<AgentSystemMessagePayload>;
    if (custom?.detail) handler(custom.detail);
  };
  window.addEventListener(eventName, listener as EventListener);
  return () => window.removeEventListener(eventName, listener as EventListener);
}
