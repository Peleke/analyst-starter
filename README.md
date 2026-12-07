# analyst-starter

A local-first TypeScript quickstart for a data analyst agent. You ask a question in plain language and get back an answer, the SQL behind it, the rows, the dataset's freshness and the grain (what one row means).

This tag (`e9-surfaces`) covers the interface layer: **one contract, three surfaces**. A single Zod schema defines the `ask` call. Zod is a TypeScript schema library that validates data at runtime and produces static types. Three surfaces expose that call:

- a CLI
- an MCP server. MCP is the Model Context Protocol, the standard way to give an AI agent tools. The server is built on the MCP TypeScript SDK v2 (`@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.4).
- an HTTP API with an OpenAPI description. OpenAPI is the standard machine-readable format for HTTP APIs.

Around the MCP server it also has the pieces that make it safe to hand to an AI app:

- a **query guard** (`packages/core/src/guard.ts`): one SELECT statement, under a row cap and a size cap;
- **callers**: every call runs as a caller, and a workspace the caller doesn't hold is refused (`forbidden`);
- a **stateless remote transport** (`apps/mcp/src/http.ts`): MCP Streamable HTTP through the SDK's `createMcpHandler`, a new server per request, with Host/Origin checks and a bearer-token check in front;
- a **credentials boundary**: a test fails the build if the MCP server can import `packages/credentials`.

The agent and data loop is not in this tag. `ask` is answered by a **stub** that replays a recorded, synthetic fixture (see [What's stubbed](#whats-stubbed)).

Contents: [What's stubbed](#whats-stubbed) · [Folders](#folders) · [Quick start](#quick-start) · [Episodes](#episodes) · [How the contract reaches each surface](#how-the-contract-reaches-each-surface) · [Running each surface](#running-each-surface) · [Tests](#tests) · [Build path](#build-path) · [License](#license)

## What's stubbed

- **The answer.** `stubHandler` returns `fixtures/mrr-by-tier.json` for any question, in any workspace the caller holds; a workspace the caller doesn't hold is refused. Otherwise it only reacts to `--chart`: `bar` or `line` adds a `chartSpec` (x `snapshot_month`, y `mrr_usd`, series `tier`: one bar or line per tier), and `none` or no flag leaves it out. The numbers, dataset id and freshness timestamp are invented.
- **Data, SQL execution and the agent.** None exist at this tag. The query guard is built and tested, but nothing calls it yet: the stub runs no SQL. The locked, read-only cache it guards arrives with the data layer.
- **Sign-in.** A static dev token map for HTTP MCP, and the local dev caller everywhere else. No OAuth server, no protected-resource metadata.
- **Credentials.** `packages/credentials` holds none; it marks the boundary the test enforces.
- **The trace.** `demo:e0` times the three hops that exist (input validation, handler, output validation). They are measured live, but the handler hop is a fixture read.

To replace the stub, implement `AskHandler` (`packages/core/src/ask.ts`; `ask(input, caller)`) and pass it to `createApp`, `createServer({ handler })` (`apps/mcp/src/server.ts`), or the CLI context's `handler`.

## Folders

| Path | What it is |
|---|---|
| `packages/core` | The contract (`contract.ts`, including `Caller`), `runAsk` (validate, then answer) and `answer` (answer already-valid input), the local dev caller (`caller.ts`), the query guard (`guard.ts`), the stub handler, canonical JSON + sha256, and the OpenAPI emitter. |
| `packages/credentials` | A placeholder for the refresh workers' credential store. No vault and no secrets. The MCP server must never import it (`tests/boundaries.test.ts`). |
| `apps/cli` | `analyst ask "<question>" [--workspace W] [--chart bar\|line\|none]`, built on Stricli (a typed CLI framework). |
| `apps/mcp` | An MCP server (`McpServer` from SDK v2) exposing one tool, `ask`, over stdio (`stdio.ts`, `serveStdio`) and over stateless Streamable HTTP (`http.ts`, `createMcpHandler`), with the dev token map and bearer check (`auth.ts`). Also exports in-process, stdio and HTTP clients. |
| `apps/api` | Hono (a small web framework) app with `POST /ask`. `openapi.json` is emitted from the contract. `src/gen/openapi.ts` is generated from `openapi.json`. |
| `fixtures` | `mrr-by-tier.json`: the recorded answer the stub replays. It answers "last month's MRR by usage tier, with a bar chart of the month-over-month numbers over the preceding year": 12 monthly snapshots × 3 tiers (2025-02 to 2026-01) and a chart spec for bars grouped by tier. Synthetic, and labelled as such in the file. |
| `skills/metric` | `SKILL.md`, an [Agent Skill](https://agentskills.io/specification): the plain-text definition of MRR as this starter uses it, for an agent to load when it writes or checks SQL. |
| `scripts` | The demos, the OpenAPI emitter, `lib/surfaces.ts` (sends one call through all three surfaces) and `lib/round-robin.ts` (spreads one client's requests over several servers). |
| `tests` | `bun test` suites (see [Tests](#tests)). |

## Quick start

Requires [bun](https://bun.sh) 1.3.6, the version pinned in `.bun-version` and `packageManager` (CI installs the same one). Docker is not needed for this tag.

```sh
git clone <this repo> analyst-starter && cd analyst-starter
bun install
bun run analyst ask "What was MRR by tier last month?" --chart bar
```

**Time from clone to first answer, measured on one laptop (Apple silicon, macOS).** Each run covers clone + `bun install` + the first `ask`:

| Package cache | Time |
|---|---|
| Empty (packages downloaded from the npm registry) | 2.7 s |
| Warm | 0.3 s |

The clone was local, so cloning from a remote adds network time on top. These times were measured on the SDK v1 dependency set and have not been re-measured for v2.

## Episodes

The demos, by episode.

### E0 · `bun run demo:e0`

Sends one question through the stub and prints the time spent at each hop, then the dataset, freshness, grain, SQL, rows and answer. The 36 rows print as the grid the grouped bar chart draws: snapshot month down, tier across.

```
trace
  1  validate input (contract)                              0.302 ms
  2  handler: stub (replays fixtures/mrr-by-tier.json)      0.056 ms
  3  validate output (contract)                             0.201 ms
     total                                                  0.558 ms
```

Timings vary run to run; they are sub-millisecond because nothing but validation and a fixture read happens.

The planner, executor and verifier hops arrive with the agent loop.

### E1 · `bun run demo:e1`, step by step

The demo starts the MCP server over stdio, the way an AI app runs a local server (`StdioClientTransport` spawns `bun apps/mcp/src/stdio.ts`), and acts as the app. It sends three requests. Run it with:

```sh
bun run demo:e1
```

![screencap: demo:e1 in a terminal, all three requests](docs/img/demo-e1.png)

**Step 1. List the tools.** Request: `tools/list`.

```
tools/list → 1 tool(s)
  ask: Answer a question about the data, with the SQL, rows and freshness behind it.
    input:  question, workspace, chart
    output: answer, sql, datasetId, freshness, grain, rows, chartSpec
```

The server lists one tool, and its input and output fields are the contract's `AskInput` and `AskOutput`, converted to JSON Schema by the SDK.

**Step 2. Call `ask`.** Request: `tools/call ask { question: "What was MRR last month, by usage tier?", chart: "bar" }`.

```
tools/call ask { question: "What was MRR last month, by usage tier?", chart: "bar" }
  ok=true
  answer:    Active MRR for 2026-01 was 45,310 USD: Enterprise 22,500, Pro 18,170, Starter 4,640. Over the 12 snapshot months from 2025-02 it rose every month, from 27,930 to 45,310 USD (+62%).
  sql:       SELECT snapshot_month, tier, COUNT(*) AS active_subscriptions, SUM(mrr_usd) AS mrr_usd FROM subscriptions WHERE status = 'active' AND snapshot_month BETWEEN '2025-02' AND '2026-01' GROUP BY snapshot_month, tier ORDER BY snapshot_month, mrr_usd DESC
  dataset:   demo.subscriptions
  freshness: 2026-02-01T06:00:00Z
  grain:     one row per tier per snapshot month, 2025-02 to 2026-01
```

A valid call reaches the handler and comes back as `structuredContent`, which the SDK has checked against `AskOutput`.

**Step 3. Send a bad input.** Request: `tools/call ask { question: "" }`.

```
tools/call ask { question: "" }   (bad input)
  ok=false  isError text: Input validation error: Invalid arguments for tool ask: question: Too small: expected string to have >=1 characters
```

The SDK validates the arguments against `AskInput` before the handler runs and returns the failure as a tool result with `isError: true`, naming the field (`question`).

To do the same by hand, open the server in the MCP Inspector: `bunx @modelcontextprotocol/inspector bun apps/mcp/src/stdio.ts`.

![screencap: the MCP Inspector listing ask and rejecting an empty question](docs/img/inspector-e1.png)

### E1 · `bun run demo:e1:http`, step by step

The demo starts two copies of the remote MCP server (`bun apps/mcp/src/http.ts`) as separate processes on two free ports, called pod a and pod b. It connects one MCP client through a round-robin fetch, so consecutive requests land on different processes. Run it with:

```sh
bun run demo:e1:http
```

![screencap: demo:e1:http, the routing table and the two 401s](docs/img/demo-e1-http.png)

**Step 1. Start the two processes.** Command, run by the demo twice: `bun apps/mcp/src/http.ts` with `PORT=0`.

```
started 2 processes: bun apps/mcp/src/http.ts (pod a, pod b), each on its own port
```

**Step 2. Discover the server. Pod a answers.** Request: `server/discover`, sent with `Authorization: Bearer dev-token-a`.

```
one client (protocol era: modern), requests spread round-robin over the two processes:
  POST server/discover  → pod a  200  application/json  session: none
```

The client speaks the current protocol revision (2026-07-28), which has no `initialize` handshake: it asks once what the server supports, and the reply carries no session ID.

**Step 3. First `ask`. Pod b answers.** Request: `tools/call ask { question: "What was MRR last month, by usage tier?", chart: "bar" }`.

```
  POST tools/call ask   → pod b  200  application/json  session: none
```

Pod b never saw the discover request and answers anyway: each request carries its own protocol envelope, and the factory builds a fresh server for it.

**Step 4. Second `ask`. Pod a answers.** Same request.

```
  POST tools/call ask   → pod a  200  application/json  session: none
```

The requests alternate between the two processes, and each reply is one JSON body, not an SSE stream: the SDK's default, since the `ask` handler sends no notifications before its result.

**Step 5. Compare the two answers (pod b's and pod a's).**

```
ask answered by: pod b, pod a
ok: true, true
same payload: yes  sha256 903ad1b8d9244e8436ee7f07fe9ef9dbe96551597ed6ab587fb96605c1952146
```

Either copy gives the same answer: the sha256 of the canonical payload is identical, and equal to the hash `demo:e9` reports for the CLI and the HTTP API.

**Step 6. No token. Pod b refuses.** Request: `tools/list` with no `Authorization` header.

```
bearer check, in front of the MCP handler:
  no token    → 401  www-authenticate: Bearer error="invalid_token", error_description="Missing Authorization header"
```

The bearer check (`requireBearerAuth` from the SDK) runs in front of the MCP handler, so MCP never sees the request.

**Step 7. Wrong token. Pod b refuses.** Request: `tools/list` with `Authorization: Bearer not-a-token`.

```
  wrong token → 401  www-authenticate: Bearer error="invalid_token", error_description="Unknown or expired token."
```

The token verifier finds no caller for the token and throws `OAuthError(InvalidToken)`; the SDK turns it into the 401 challenge.

Sign-in is a **static dev token map** (`apps/mcp/src/auth.ts`: `dev-token-a` for `workspace-a`, `dev-token-b` for `workspace-b`). There is no OAuth server. For a remote server the MCP spec bases sign-in on OAuth 2.1; a deployment verifies the token with its authorization server and builds the caller from the token, in place of the map.

### E9 · `bun run demo:e9`

Sends the same question through each surface:

- **CLI:** a separate `bun` process.
- **MCP:** an in-process client, over a linked in-memory transport.
- **HTTP:** a real request to a server on a free local port.

It then prints the sha256 of each payload's **canonical JSON**, meaning JSON with object keys sorted at every depth, so that key order can't make equal payloads look different.

```
cli   ok=true  3827 bytes  sha256 903ad1b8d9244e8436ee7f07fe9ef9dbe96551597ed6ab587fb96605c1952146
mcp   ok=true  3827 bytes  sha256 903ad1b8d9244e8436ee7f07fe9ef9dbe96551597ed6ab587fb96605c1952146
http  ok=true  3827 bytes  sha256 903ad1b8d9244e8436ee7f07fe9ef9dbe96551597ed6ab587fb96605c1952146

identical across surfaces: yes
```

The script exits non-zero if the hashes differ.

## How the contract reaches each surface

`packages/core/src/contract.ts` defines `AskInput`, `AskOutput` and a `capabilities` map. Every surface is derived from these.

- **HTTP.**
  1. `bun run gen` writes `apps/api/openapi.json` from the Zod schemas, using `z.toJSONSchema` (`packages/core/src/jsonschema.ts`).
  2. It then runs `openapi-typescript`, which generates the `paths` type.
  3. `openapi-ts-router` types the Hono route against `paths`. A wrong path, a missing body schema or a wrong success response fails `tsc`.
  4. At runtime the router validates the body with the same Zod `AskInput`.
- **MCP.** `registerTool("ask", { inputSchema: AskInput, outputSchema: AskOutput }, …)` hands the contract's Zod schemas to the SDK, and nothing else defines the tool's schema. The SDK derives the JSON Schema that `tools/list` shows, validates every call's arguments before the handler runs, types the handler's input, and checks each result's `structuredContent` against `AskOutput`. A test checks the listed schemas equal `AskInput.toJSONSchema()` and `AskOutput.toJSONSchema()`.
- **CLI.** The route map is declared with `satisfies Record<CapabilityName, Command>`, so a capability missing from the CLI fails `tsc`. Flag values pass through as strings and the contract validates them.
- **Validation.** The CLI and the HTTP API validate in core (`runAsk`) and return the contract's error payload. The MCP SDK validates with the same `AskInput` before the tool handler runs, so the MCP handler calls core's `answer` and does not validate again.

Two choices differ from the obvious default:

- **openapi-ts-router needs a codegen step.** It types routes from OpenAPI `paths`, so the chain is Zod → `openapi.json` → generated types → router. It fits, at the cost of one `bun run gen` after a contract change. CI runs `bun run gen` and fails if the committed files differ.
- **MCP reports bad input in the SDK's words, not the contract's.** `McpServer.registerTool` validates arguments itself and reports a failure as its own text (`Input validation error: Invalid arguments for tool ask: <field>: …`), before the handler runs. The earlier version of this starter used the SDK's low-level `Server` so that MCP returned the contract's error payload byte for byte. It now uses `McpServer`, as the SDK documents: the schema is declared once, the SDK validates and lists it, and the MCP error names the same field as the CLI and HTTP errors (`tests/surfaces.test.ts` checks the field). A refusal from the handler (`forbidden`) is still the contract's payload on all three.

## Running each surface

```sh
# CLI
bun run analyst ask "What was MRR by tier last month?" --workspace demo --chart line

# HTTP (port 8787, or set PORT)
bun run api
curl -s localhost:8787/ask -H 'content-type: application/json' \
  -d '{"question":"What was MRR by tier last month?","chart":"bar"}'

# MCP over stdio. Point an MCP client at this command:
bun run mcp
# or open it in the MCP Inspector:
bunx @modelcontextprotocol/inspector bun apps/mcp/src/stdio.ts

# MCP over Streamable HTTP (port 8788, or set PORT); send a dev token.
# A request in the 2026-07-28 revision carries its protocol envelope in params._meta
# and gets one JSON body back:
bun run mcp:http
curl -s localhost:8788/mcp -H 'authorization: Bearer dev-token-a' \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -H 'mcp-protocol-version: 2026-07-28' -H 'mcp-method: tools/list' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"curl","version":"0"},"io.modelcontextprotocol/clientCapabilities":{}}}}'
```

A request without the `_meta` envelope is taken as the 2025 revision; the SDK serves it statelessly too, but replies as an SSE stream (`text/event-stream`).

**Who is asking.** Every call runs as a caller (`Caller`: an id and the workspaces it holds). Over HTTP MCP the caller comes from the bearer token: the check in front of the handler verifies it and passes the result to `handler.fetch(request, { authInfo })`, and the per-request factory builds the server for that caller. The CLI, the HTTP API and stdio MCP have no sign-in yet, so they run as the **local dev caller** (`devCaller` in `packages/core/src/caller.ts`, workspace `demo`). The MCP spec has a stdio server take its credentials from its environment; the dev caller stands in for that.

An invalid input, such as `--chart pie` or an empty question, returns the contract's error payload on the CLI and the HTTP API:

```json
{"error":{"code":"invalid_input","message":"Input does not match the contract.","issues":[{"path":"chart","message":"Invalid option: expected one of \"bar\"|\"line\"|\"none\""}]}}
```

Each surface reports the error in its own way:

- **CLI:** the payload on stderr, exit code 1.
- **MCP:** the SDK's validation text, with `isError: true`. It names the same field: `Input validation error: Invalid arguments for tool ask: chart: Invalid option: expected one of "bar"|"line"|"none"`.
- **HTTP:** the payload as the body, status 400.

A workspace the caller doesn't hold (`--workspace workspace-b` as the dev caller) is refused with code `forbidden` and one payload on all three (HTTP status 403; on MCP the payload as text, with `isError: true`).

## Tests

`bun test` runs 85 tests in 14 files. `bunx tsc --noEmit` type-checks the repo. CI (`.github/workflows/ci.yml`) runs both, plus the `bun run gen` drift check and the build-path replay.

- `tests/contract.test.ts`:
  - the fixture survives a JSON round trip through the contract
  - invalid inputs are rejected
  - canonical JSON ignores key order
  - the committed `openapi.json` matches what the contract emits
  - the stub's chart behaviour
- `tests/fixture.test.ts`: the synthetic fixture adds up. 12 consecutive months with one row per tier, and the answer's totals and per-tier values recomputed from the rows.
- `tests/skills.test.ts`: every `skills/*/SKILL.md` has the frontmatter the Agent Skills spec requires (`name` matching its folder, `description`) plus `metadata.version`. A minimal parser reads it; there is no YAML dependency.
- `tests/surfaces.test.ts`:
  - three valid calls produce identical canonical payloads on CLI, MCP and HTTP
  - three invalid calls are rejected on all three: the CLI and HTTP with one contract payload, MCP with the SDK's text naming the same field
  - a workspace the dev caller doesn't hold is refused with one `forbidden` payload on all three
  - the stdio MCP server (spawned as a process) matches HTTP
- `tests/mcp-validation.test.ts`: a spy handler records every input that reaches it. Five bad calls never reach it, and a valid call reaches it once; each bad call comes back as `isError` naming the failing field, and the connection still answers afterwards.
- `tests/transports.test.ts`: stdio, in-process and Streamable HTTP give the same answer (and the same rejection) for the same call.
- `tests/guard.test.ts`: property tests with fast-check (1,000 generated inputs each): generated reads are accepted; generated non-SELECT statements, multi-statement inputs and reads with a second statement appended are refused; arbitrary text never throws. Example tests pin the edge cases and the two caps.
- `tests/caller.test.ts`: the stub answers from the caller's workspaces only; an MCP server built for user A refuses workspace B with `forbidden`.
- `tests/mcp-http.test.ts`: the remote transport. Two servers answering one client's alternating requests identically, no session header, one JSON body per reply, 405 on GET; 401 with no token or a wrong token, `forbidden` across workspaces, and the handler reached without the bearer check refusing every call; 403 for a foreign Host or Origin.
- `tests/boundaries.test.ts`: walks every import reachable from `apps/mcp/src/*` and fails if `packages/credentials` is in the graph. A fixture that does import it checks that the walk flags it.
- `tests/capabilities/`: one file per surface. Each fails if its surface exposes a capability the contract doesn't define, or drops one. Each surface is enumerated from the running object:
  - `cli.test.ts`: CLI route map entries, and the CLI's parameters are exactly the contract's input fields
  - `mcp.test.ts`: MCP `tools/list`, and the listed input and output schemas are the contract's
  - `http.test.ts`: Hono's registered routes and `openapi.json` operations

  `drift.test.ts` checks the shared `drift()` helper itself.

## Build path

The history is the build, in order: each step is one commit with a `Step: <id>` trailer and a tag `path/NN-slug`. Check out a tag to start from that step (`git checkout path/03-ask-tool`). The `v2/` prefix marks the build path on MCP SDK v2; `bun run path` uses `path/*` tags when they exist and `step/*` tags otherwise.

`path.manifest.json` lists the steps, the command each one runs and its golden output in `goldens/`.

| Tag | Step | What it adds | Command shown |
|---|---|---|---|
| `path/01-contract` | `e0/01-contract` | the Zod contract and the 12-month synthetic fixture | `bun test tests/contract.test.ts` |
| `path/02-stub` | `e0/02-stub` | `runAsk` and the stub handler | `bun run demo:e0` |
| `path/03-ask-tool` | `e1/01-ask-tool` | `McpServer` with `registerTool("ask", { inputSchema: AskInput, outputSchema: AskOutput })`, over stdio with `serveStdio` | three `echo … \| bun run mcp`: `tools/list`, a good `tools/call`, `{"question":""}` |
| `path/04-demo` | `e1/02-demo` | the in-process and stdio MCP clients, `demo:e1` | `bun run demo:e1` |
| `path/05-http-stateless` | `e1/03-http-stateless` | `createMcpHandler(factory)` on Bun, Host/Origin checks, no auth yet | `bun run demo:e1:http` |
| `path/06-tests` | `e1/04-tests` | the E1 rules as tests (L1–L5) | `bun test tests/capabilities/mcp.test.ts tests/mcp-validation.test.ts tests/mcp-http.test.ts tests/transports.test.ts` |
| `path/07-caller` | `e1/05-caller` | `Caller`, `forbidden`, `workspaceFor` | `bun test tests/caller.test.ts` |
| `path/08-as-caller` | `e1/06-as-caller` | `runAsk` and `answer` run as a caller; the stub refuses other workspaces | `bun test tests/contract.test.ts tests/mcp-validation.test.ts` |
| `path/09-mcp-caller` | `e1/07-mcp-caller` | the MCP server answers as the caller its transport gives it | `bun test tests/caller.test.ts` |
| `path/10-bearer` | `e1/08-bearer` | the bearer check in front of the handler, `authInfo` into the factory | `bun run demo:e1:http` |
| `path/11-guard` | `e1/09-guard` | the query guard: one SELECT, row and size caps | `bun test tests/guard.test.ts` |
| `path/12-no-credentials` | `e1/10-no-credentials` | `packages/credentials`, the import-graph test | `bun test tests/boundaries.test.ts` |
| `path/13-metric-skill` | `e1/11-metric-skill` | `skills/metric/SKILL.md`, the MRR definition as an Agent Skill | `bun test tests/skills.test.ts` |
| `path/14-cli` | `e9/01-cli` | the CLI surface | `bun run analyst ask "What was MRR by tier last month?" --chart bar` |
| `path/15-http` | `e9/02-http` | the HTTP surface and `bun run gen` | `bun run gen` |
| `path/16-demo-e9` | `e9/03-demo-e9` | `demo:e9` | `bun run demo:e9` |
| `path/17-readme-license` | `docs/01-readme-license` | README and license | `bun run analyst ask "What was MRR by tier last month?" --chart pie` |
| `path/18-path` | `meta/01-path` | this replay gate | `bun run path --list` |

```sh
bun run path --list                 # the steps
bun run path --check e9/01-cli      # replay one step (or a range: 05..08)
bun run path --check-all            # replay every step (CI runs this)
```

A replay checks out the step in a temporary worktree, then runs `bun install --frozen-lockfile`, `bun run gen` where the step has it, `git status --porcelain` (must be empty), `tsc --noEmit`, `bun test`, and the step's command. That command's output must equal the golden; timings are masked.

## License

MIT. See `LICENSE`.
