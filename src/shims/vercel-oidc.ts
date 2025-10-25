// Browser shim for @vercel/oidc used by @ai-sdk/gateway in client bundles
// Provides safe fallbacks so the app doesn't crash in browser
export function getContext(): { headers?: Record<string, string> } {
  return { headers: {} };
}

export async function getVercelOidcToken(): Promise<string> {
  // In browser we don't have an OIDC context; return empty to force API key path
  return '';
}
