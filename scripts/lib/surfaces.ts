// Sends one `ask` through each surface and returns the JSON payload it produced.
// Used by the tests.
import { callJson, inProcessClient } from "@analyst/mcp";

export interface AskArgs {
  question: string;
  workspace?: string;
  chart?: string; // string, not the enum: invalid values must reach each surface
}

export interface SurfaceReply {
  surface: "cli" | "mcp";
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

/** Starts an in-process MCP client; `close()` stops it. */
export async function openSurfaces() {
  const mcp = await inProcessClient();

  const body = (args: AskArgs) =>
    Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));

  return {
    cli: viaCli,
    async mcp(args: AskArgs): Promise<SurfaceReply> {
      return { surface: "mcp", ...(await callJson(mcp, "ask", body(args))) };
    },
    async all(args: AskArgs): Promise<SurfaceReply[]> {
      return Promise.all([this.cli(args), this.mcp(args)]);
    },
    async close() {
      await mcp.close();
    },
  };
}
