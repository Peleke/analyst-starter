// Sends one `ask` through each surface and returns the JSON payload it produced.
// Used by `bun run demo:e9` and by the tests.
import { callJson, inProcessClient } from "@analyst/mcp";
import { createApp } from "@analyst/api";

export interface AskArgs {
  question: string;
  workspace?: string;
  chart?: string; // string, not the enum: invalid values must reach each surface
}

export interface SurfaceReply {
  surface: "cli" | "mcp" | "http";
  ok: boolean;
  payload: unknown;
}

const cliEntry = new URL("../../apps/cli/src/bin.ts", import.meta.url).pathname;

/** CLI: spawns `bun apps/cli/src/bin.ts ask ...` as a separate process. */
export async function viaCli(args: AskArgs): Promise<SurfaceReply> {
  const argv = ["ask", args.question];
  if (args.workspace !== undefined) argv.push("--workspace", args.workspace);
  if (args.chart !== undefined) argv.push("--chart", args.chart);
  const proc = Bun.spawn([process.execPath, cliEntry, ...argv], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { surface: "cli", ok: code === 0, payload: JSON.parse(code === 0 ? stdout : stderr) };
}

/** Starts the HTTP server on a free port and an in-process MCP client; `close()` stops both. */
export async function openSurfaces() {
  const server = Bun.serve({ port: 0, fetch: createApp().fetch });
  const mcp = await inProcessClient();
  const base = `http://localhost:${server.port}`;

  const body = (args: AskArgs) =>
    Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));

  return {
    cli: viaCli,
    async mcp(args: AskArgs): Promise<SurfaceReply> {
      return { surface: "mcp", ...(await callJson(mcp, "ask", body(args))) };
    },
    async http(args: AskArgs): Promise<SurfaceReply> {
      const res = await fetch(`${base}/ask`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body(args)),
      });
      return { surface: "http", ok: res.ok, payload: await res.json() };
    },
    async all(args: AskArgs): Promise<SurfaceReply[]> {
      return Promise.all([this.cli(args), this.mcp(args), this.http(args)]);
    },
    async close() {
      await mcp.close();
      await server.stop(true);
    },
  };
}
