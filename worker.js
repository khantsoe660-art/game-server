import { DurableObject } from "cloudflare:workers";

// one Room object per room code
export class Room extends DurableObject {
  async fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      try { other.send(message); } catch (e) {}
    }
  }

  webSocketClose(ws) {
    try { ws.close(1000); } catch (e) {}
  }
}

export default {
  fetch(request, env) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("OK");
    const room = new URL(request.url).searchParams.get("room") || "1";
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  }
};
