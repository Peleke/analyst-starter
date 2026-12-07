// A client-side stand-in for a load balancer: a fetch that sends each POST to the
// next server in turn. A non-POST request goes to the first server and doesn't
// advance the turn (a stateless server answers it 405). Each POST is recorded with
// what came back: status, content type, and any session ID the server issued.

export interface Routed {
  readonly method: string; // the JSON-RPC method, e.g. "tools/call ask"
  readonly server: string; // the server's label
  readonly status: number;
  readonly contentType: string; // "application/json": one JSON body, no SSE stream
  readonly sessionId: string | null; // the mcp-session-id response header; null when none was issued
}

export function roundRobinFetch(servers: { label: string; url: string }[]) {
  const routed: Routed[] = [];
  const side: Promise<unknown>[] = [];
  let turn = 0;

  const fetchVia = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const path = new URL(url).pathname;
    if ((init?.method ?? "GET") !== "POST") {
      const res = fetch(new URL(path, servers[0]!.url), init);
      side.push(res.catch(() => undefined));
      return res;
    }
    const target = servers[turn++ % servers.length]!;
    const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string; params?: { name?: string } };
    const method = body.params?.name ? `${body.method} ${body.params.name}` : (body.method ?? "?");
    const res = await fetch(new URL(path, target.url), init);
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0]!;
    routed.push({ method, server: target.label, status: res.status, contentType, sessionId: res.headers.get("mcp-session-id") });
    return res;
  };

  /** Waits for any non-POST request still in flight. */
  const settle = () => Promise.all(side);
  return { fetch: fetchVia, routed, settle };
}
