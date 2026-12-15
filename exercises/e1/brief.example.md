# Brief: expose the analyst as an MCP server

This repo is a Bun + TypeScript workspace. `packages/core` holds the `ask` contract (Zod, `contract.ts`) and `runAsk`
(`ask.ts`), which validates input, runs a handler and validates its output. Add a new workspace package, `@analyst/mcp`
in `apps/mcp`, that serves the contract over MCP (Model Context Protocol), first over stdio and then over Streamable
HTTP. Use the MCP TypeScript SDK v2: `@modelcontextprotocol/server` and `@modelcontextprotocol/client` (2.4 or later),
and import Zod as `zod/v4`. Follow the SDK's own guides; don't hand-roll what it provides.

## Rules

1. **One contract; the tool's schema is the contract's Zod schema, and nothing else defines it.** Build an `McpServer`
   and register one tool per contract capability with `registerTool("ask", { description, inputSchema: AskInput,
   outputSchema: AskOutput }, handler)`, passing the Zod schemas from the contract. No hand-written schema: the SDK
   derives the JSON Schema that `tools/list` shows.
2. **The schema is the single source of validation.** The SDK validates every call before the handler runs, so the
   handler only sees valid input. Do not validate again in the handler: have it call the part of core that runs the
   handler and checks the output, not `runAsk`, which would validate twice.
3. **Errors are data the agent can act on.** A bad input comes back as a tool result with `isError: true` whose text
   names the failing field (the SDK's `Input validation error: …`), not as a JSON-RPC error and not as a thrown
   exception. A successful call returns the output as `structuredContent` (checked against `outputSchema`) and as text.
4. **Any copy of the server answers any request.** The HTTP transport is stateless: use the SDK's
   `createMcpHandler(factory)` with a per-request factory, so a new server serves each request and there is no
   session. Mount it on Bun at `/mcp`, with the SDK's Host and Origin checks in front. Each reply is one JSON body,
   GET gets 405, and two copies behind a round-robin give identical answers.
5. **The transport does not change the answer.** The same arguments return the same payload over stdio
   (`serveStdio`), over HTTP and in-process. Every transport builds the server from one factory, `createServer`.

## Interface the tests call

`@analyst/mcp` (`apps/mcp/src/index.ts`) must export:

- `createServer({ handler? })`: the `McpServer` with the `ask` tool.
- `inProcessClient({ handler? })`: an MCP client connected to a fresh server over the SDK's linked in-memory transport
  pair.
- `stdioClient()`: a client that spawns `bun apps/mcp/src/stdio.ts` and talks to it over stdio.
- `httpClient(url, fetch?)`: a client over Streamable HTTP that speaks the current protocol revision
  (`versionNegotiation: { mode: "auto" }`); `fetch` replaces the network call.
- `callJson(client, name, args)`: returns `{ ok, payload }`, where `payload` is `structuredContent` on success and the
  result's text on `isError` (parsed when it is JSON).
- `serveMcpHttp(port)`: starts the HTTP transport on `127.0.0.1` at path `/mcp` and returns the Bun server (port 0
  picks a free port).

Add `@analyst/mcp` to the root `devDependencies` (`workspace:*`) and the scripts `mcp` (stdio) and `mcp:http`.

## Done when

- `bun x tsc --noEmit` is clean and `bun test` passes.
- `echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | bun run mcp` lists the `ask` tool, and the same with a
  `tools/call` of `{"question":""}` returns `isError` naming `question`.
