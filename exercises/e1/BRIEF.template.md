# Brief: <your title>

<!-- Template for the brief-an-agent exercise. Your agent reads this file as its task.
     Fill in Goal, Rules and Done when. Context and the interface are filled in for you. -->

## Context

This repo is a Bun + TypeScript workspace. `packages/core` (`@analyst/core`) holds the `ask` contract (Zod, in
`contract.ts`), `runAsk` (in `ask.ts`, which validates input, runs a handler and validates its output) and a stub
handler that replays a recorded answer. There is no MCP code yet.

## Goal

<!-- What should your agent build? A few sentences: what the server is for, which transports it serves,
     and which libraries it should use. -->

## Rules

<!-- The constraints the server must keep, one per item. These are what the grade tests.
     Say each one plainly; anything you leave out, your agent will decide for itself. -->

1.

## Interface the tests call

<!-- Filled in for you: the graded tests import these names. Keep them as they are. -->

Add a workspace package, `@analyst/mcp`, in `apps/mcp`, listed in the root `devDependencies` (`workspace:*`). Its
`apps/mcp/src/index.ts` must export:

- `createServer({ handler? })`: an `McpServer` with the `ask` tool.
- `inProcessClient({ handler? })`: a client connected to a fresh server in the same process; `handler` replaces the
  stub.
- `stdioClient()`: a client that spawns `bun apps/mcp/src/stdio.ts` and talks to it over stdio.
- `httpClient(url, fetch?)`: a client over Streamable HTTP; `fetch` replaces the network call.
- `callJson(client, name, args)`: returns `{ ok, payload }`: `structuredContent` on success; when the call fails, the result's
  text (parsed when it is JSON).
- `serveMcpHttp(port)`: serves `/mcp` on `127.0.0.1` and returns the Bun server (port 0 picks a free port).

The tests also use `AskInput`, `AskOutput`, `stubHandler`, `canonicalJson` and `sha256` from `@analyst/core`, which
already exports them.

## Done when

<!-- How can your agent tell it's finished? What should it run, and what should it see? -->

-
