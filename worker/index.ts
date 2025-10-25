import { routeAgentRequest } from "agents";
export { MyAgent } from "./agents/myAgent";
export { Chat } from "../src/server";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/agents")) {
      const res = await routeAgentRequest(request, env, { cors: true });
      if (res) return res;
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({ name: "Cloudflare" });
    }

		return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
