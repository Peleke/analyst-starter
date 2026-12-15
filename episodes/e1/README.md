# Build an MCP Server in TypeScript: Your First Tool

[Repo README](../../README.md) · [Exercise](../../exercises/e1/README.md)

MCP, the Model Context Protocol, gives an agent a standard way to find and call tools on a server: It bills itself the USB-C for agents and apps.

We use the MCP TypeScript SDK to implement and register our agent's `ask` tool, using a test fixture to build it out before we've got a proper data plane. Along the way, we'll:
- Manage schemas with Zod
- Serve over both stdio and HTTP
- Test behavior from the MCP Inspector
- Pin behavior with tests

This is the starter repo behind the demos in the video, with all the code and checkpoints to follow along.

## What You'll Build

Today, we build the analyst's front door: an MCP server that any AI app or agent can invoke.

At the end, you can ask Claude Desktop: *"What was MRR by tier in January 2026?"*

...And it'll call `ask`; receive a response from the tool containing SQL, rows and freshness; and generate a response for you with the data.

## Contents

- [Getting Started](#getting-started)
  - [1. Clone and Install](#1-clone-and-install)
  - [2. Verify Project Integrity](#2-verify-project-integrity)
  - [3. Request Trace & Input/Output Shapes](#3-request-trace--inputoutput-shapes)
  - [Interlude: Follow Along](#interlude-follow-along)
- [4. List the Server's Tools](#4-list-the-servers-tools)
- [5. Inspecting the Server](#5-inspecting-the-server)
  - [Interlude: Zod & Contracts](#interlude-zod--contracts)
- [6. Call It From an MCP Client](#6-call-it-from-an-mcp-client)
- [7. Connect Claude Desktop](#7-connect-claude-desktop)
  - [Interlude: Installing Claude Desktop](#interlude-installing-claude-desktop)
- [8. The Same Server Over HTTP](#8-the-same-server-over-http)
- [9. Proving It: The Rules as Tests](#9-proving-it-the-rules-as-tests)
- [10. Grade a Build Against the Rules](#10-grade-a-build-against-the-rules)
- [Summary](#summary)

## Getting Started

Before we begin, you'll need:

- [git](https://git-scm.com)
- [Bun](https://bun.com) 1.3.6: the version is pinned in `.bun-version`, and CI uses the same one
- [Claude Desktop](https://claude.com/download), for the Connect Claude Desktop step (macOS shown; the Windows config path is noted there)

This episode uses four tags:

| Tag | What it adds |
|---|---|
| `path/03-ask-tool` | the MCP server: one tool, `ask`, over stdio |
| `path/04-demo` | the MCP clients and `demo:e1` |
| `path/05-http-stateless` | the stateless HTTP transport and `demo:e1:http` |
| `path/06-tests` | the rules as tests |

We'll call you to them as we go.

### 1. Clone and Install

![Cloning the repo and running bun install](../../docs/img/setup/01-clone-install.gif)

Start by cloning the starter repo.

The repo holds the whole project, checkpointed step by step, so you can check out any stage of the build and run it.

```sh
git clone https://github.com/Peleke/analyst-starter.git
cd analyst-starter
```

Next, let's install the dependencies. We use [Bun](https://bun.com) as the runtime, package manager and test runner. If you've used npm, `bun install` does the same thing: it reads `package.json` and fetches the dependencies into `node_modules`.

```sh
bun install
```

You should see:

```text
bun install v1.3.6 (d530ed99)
# snip
244 packages installed [163.00ms]
```

The last line says every dependency is ready to go.

### 2. Verify Project Integrity

![bun test: 108 tests across 16 files, all passing](../../docs/img/setup/02-bun-test.gif)

Tests make sure we've pulled a working version before we build on it. They also catch regressions as we refactor and extend the code.

Let's run them:

```sh
bun test
```

You should see:

```text
 108 pass
 0 fail
 391 expect() calls
Ran 108 tests across 16 files.
```

> [!IMPORTANT]
> Bun runs every file named like `*.test.ts`. Five of them belong to this episode:
>
> - [`tests/capabilities/mcp.test.ts`](../../tests/capabilities/mcp.test.ts): rule 1
> - [`tests/mcp-validation.test.ts`](../../tests/mcp-validation.test.ts): rules 2 and 3
> - [`tests/mcp-http.test.ts`](../../tests/mcp-http.test.ts): rule 4
> - [`tests/transports.test.ts`](../../tests/transports.test.ts): rule 5
> - [`tests/capabilities/drift.test.ts`](../../tests/capabilities/drift.test.ts): checks a helper the rule 1 test uses

### 3. Request Trace & Input/Output Shapes

![The analyst's architecture, with the MRR question travelling through it](../../docs/img/setup/03-architecture-trace.gif)

In this step, you ask the analyst one question, to see what an answer contains before we put a server in front of it. The question is about MRR, monthly recurring revenue.

The full analyst has seven parts. The MCP server, which we're building today, is the "front door", where questions arrive. Everything behind it is a stub: the "backend" just replays a recorded answer. There's no data, yet; this lets us build the server without having to put together the rest of the system.

Let's ask a question about MRR, and inspect the answer. This way, we can see what an answer contains before building the schema describing its shape and the server that fulfills it. Again: this is just a test demonstrating the target behavior.

```sh
bun run demo:e0
```

You should see the following:

```text
$ bun scripts/demo-e0.ts
question  What was MRR by tier last month?
# snip
freshness 2026-02-01T06:00:00Z
# snip
answer    Active MRR for 2026-01 was 45,310 USD: Enterprise 22,500, Pro 18,170, Starter 4,640. Over the 12 snapshot months from 2025-02 it rose every month, from 27,930 to 45,310 USD (+62%).
```

The full output also prints:
- A timed trace
- The dataset
- The SQL
- The 36 rows backing the answer

> [!TIP]
> Every `bun run` command works the same way: Bun looks the name up in the `scripts` section of `package.json` and runs that command. Here, `demo:e0` is `bun scripts/demo-e0.ts`. It calls `runAsk` from [`packages/core/src/ask.ts`](../../packages/core/src/ask.ts), which does three things:
>
> 1. **Validate input:** checks the question against `AskInput`, in the contract ([`packages/core/src/contract.ts`](../../packages/core/src/contract.ts)).
> 2. **Run the handler:** here, the stub.
> 3. **Validate output:** checks what the handler returned against `AskOutput`.

### Interlude: Follow Along

First, let's check out the tag `path/03-ask-tool`:

```sh
git checkout path/03-ask-tool && bun install
```

This checkpoint contains a functional server, with the `ask` tool registered. We'll send a request manually before wiring up any AI.

Git will print a note about a *detached HEAD*. This is deliberate; accept it and move on.

> [!TIP]
> - A **tag** pins a single commit SHA...Forever. You don't "add commits" to a tag. That's how we checkpoint the precise state of the project.
> - A tag is _not_ a branch. Branches automatically advance as you add commits.

A few workflow notes:
- To make changes, **make a branch first**: `git switch -c my-new-branch`
- To go back: `git switch main`.

## 4. List the Server's Tools

![Checking out path/03-ask-tool, then listing the server's tools over stdio](../../docs/img/setup/04-checkout-tools-list.gif)

The README isn't included in the tag, so keep this open on a second screen.

Recall that MCP messages:
- Are **JSON-RPC** format;
- Name a `method`; and
- Carry an `id`.

The command below starts the MCP server, and sends such a message directly: `echo` accepts a string to send to stdout; the pipe (`|`) sends it to `bun run mcp` as stdin. This isn't just an excuse to slap the CLI; this is the stdio transport at work.

Read again: the standard output from `echo` is fed to the _standard input_ of our MCP server to elicit a response.

```sh
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | bun run mcp
```

You should see one long line:

```text
{"result":{"tools":[{"name":"ask","description":"Answer a question about the data, with the SQL, rows and freshness behind it.","inputSchema":{"type":"object", …
```

That covers the stdio part of the command above. Let's look at what `bun run mcp` actually does.

## 5. Inspecting the Server

`bun run mcp` is defined as follows in `package.json`:

```json
# snip
"mcp": "bun apps/mcp/src/stdio.ts",
```

It just runs [`apps/mcp/src/stdio.ts`](../../apps/mcp/src/stdio.ts):

```ts
// apps/mcp/src/stdio.ts
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

serveStdio(() => createServer());
```

This file does two things:
- Imports `serveStdio` from the MCP SDK, and our `createServer`.
- Serves the server on standard input and output.

`createServer` lives in [`apps/mcp/src/server.ts`](../../apps/mcp/src/server.ts):

```ts
// apps/mcp/src/server.ts
export function createServer({ handler = stubHandler }: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: "analyst-starter", version: "0.0.0" });

  server.registerTool(
    "ask",
    { description: capabilities.ask.description, inputSchema: AskInput, outputSchema: AskOutput },
    async (input) => {
      const result = await answer(input, handler);
      if (!result.ok) return refused(result.error);
      return { content: [{ type: "text", text: JSON.stringify(result.output) }], structuredContent: result.output };
    },
  );

  return server;
}
```

This file does three things:
- Creates one `McpServer`, named `analyst-starter`.
- Registers one tool, `ask`, with the contract's description and its two Zod schemas, `AskInput` and `AskOutput`.
- Answers each call through core's `answer`, and returns the result as `structuredContent`, or a contract error as a result marked `isError`.

Nothing we wrote handles `tools/list` explicitly. The SDK does, hydrating the enumeration from its list of registered tools.

### Interlude: Zod & Contracts

Every field in that reply comes from the contract. Here's `AskInput`:

```ts
// packages/core/src/contract.ts
export const AskInput = z.object({
  question: z.string().min(1).describe("The question, in plain language."),
  workspace: z.string().min(1).optional().describe("Workspace (tenant) to answer from."),
  chart: ChartKind.optional().describe("Ask for a chart spec alongside the rows."),
});
```

And here's the part of the reply it produced, pretty-printed, with notes:

```jsonc
{
  "result": {
    "tools": [
      {
        // how an agent refers to the tool
        "name": "ask",
        // capabilities.ask.description in contract.ts, word for word: the model reads this to decide whether to call the tool
        "description": "Answer a question about the data, with the SQL, rows and freshness behind it.",
        // what a call must send: JSON Schema the SDK generated from AskInput
        "inputSchema": {
          "type": "object",
          "properties": {
            // z.string().min(1) → "minLength": 1; .describe(...) → "description"
            "question": { "type": "string", "minLength": 1, "description": "The question, in plain language." },
            // .optional(): so it's missing from "required" below
            "workspace": { "description": "Workspace (tenant) to answer from.", "type": "string", "minLength": 1 },
            // ChartKind, z.enum(["bar", "line", "none"])
            "chart": { "description": "Ask for a chart spec alongside the rows.", "type": "string", "enum": ["bar", "line", "none"] }
          },
          // question is the only field a call must send
          "required": ["question"]
        },
        // what every answer contains: JSON Schema generated from AskOutput
        "outputSchema": { ... }
      }
    ]
  },
  "jsonrpc": "2.0",
  "id": 1
}
```

`outputSchema` is built the same way from `AskOutput`.

## 6. Call It From an MCP Client

![The demo starts the server as a child process and talks to it over stdin and stdout](../../docs/img/setup/05-stdio-local.gif)

The previous steps called the server manually. In this step, we'll drive it programmatically from a real MCP client; then, use Claude, a real agent, to do the same.

> [!TIP]
> First, let's check out the next tag:
>
> ```sh
> git checkout path/04-demo && bun install
> ```
>
> This tag adds the MCP clients (`apps/mcp/src/client.ts`) and a demo that uses one (`scripts/demo-e1.ts`).

Now, let's run the demo:

```sh
bun run demo:e1
```

![bun run demo:e1: listing the tools, a good call and a bad call](../../docs/img/setup/05-demo-e1.gif)

You should see:

```text
tools/list → 1 tool(s)
tools/call ask { question: "What was MRR last month, by usage tier?", chart: "bar" }
  ok=true
# snip
tools/call ask { question: "" }   (bad input)
  ok=false  isError text: Input validation error: Invalid arguments for tool ask: question: Too small: expected string to have >=1 characters
```

`stdioClient` starts our server as a child process, with the same command as `bun run mcp`, and connects over stdio. The demo then sends three requests:

```ts
// scripts/demo-e1.ts
const client = await stdioClient();
try {
  const { tools } = await client.listTools();
  // … print each tool's name, description, input and output fields
  const ok = await callJson(client, "ask", { question, chart: "bar" });
  // … print the answer, SQL, dataset, freshness and grain
  const bad = await callJson(client, "ask", { question: "" });
  // … print the error text
} finally {
  await client.close();
}
```

### Interpreting the Output

Each block of output is one round trip:
- **`tools/list`:** one tool, `ask`, with its description and fields from the contract.
- **`tools/call` with a question:** the call reaches the handler and gets the full answer. The answer matches `demo:e0` because the stub replays one recording for any question.
- **`tools/call` with an empty question:** the call never reaches the handler. The agent gets an error it can read (`question: Too small`), fix and retry, and the server keeps running.

Pay special attention to the last one. A malformed request from an agent is ordinary traffic: the SDK checks the arguments against `AskInput` and rejects them before our handler runs.

## 7. Connect Claude Desktop

![Claude Desktop gets the question, calls the ask tool, and answers from what it returns](../../docs/img/setup/06-desktop.gif)

In this step, you connect the server to Claude Desktop and ask it a question.

You stay on `path/04-demo`; the only new file is Claude Desktop's config.

> [!IMPORTANT]
> The steps below are for macOS. On Windows, the config file is `%APPDATA%\Claude\claude_desktop_config.json`.

### Interlude: Installing Claude Desktop

First, install Claude Desktop. Download it from [claude.com/download](https://claude.com/download), open the `.dmg`, and drag Claude to Applications.

![Downloading Claude Desktop, then dragging it to Applications](../../docs/img/setup/06-install.gif)

Next, let's find two absolute paths. Claude Desktop starts the server outside your shell, so it needs the full path to `bun` and to the server's entry file. From the repo root, run:

```sh
which bun
echo "$PWD/apps/mcp/src/stdio.ts"
```

Now, let's add the server to the config. In Claude Desktop, open Settings → Developer → Edit Config. That opens `~/Library/Application Support/Claude/claude_desktop_config.json`, and creates it if it doesn't exist. Add the server, with your two paths:

```json
{
  "mcpServers": {
    "analyst": {
      "command": "/Users/you/.bun/bin/bun",
      "args": ["/Users/you/analyst-starter/apps/mcp/src/stdio.ts"]
    }
  }
}
```

Then quit Claude Desktop completely with ⌘Q (closing the window isn't enough) and open it again.

To check the connection, open Settings → Developer again: `analyst` should be in the list of servers.

Finally, let's ask a question. In a new chat in the Chat tab, ask:

```text
What was MRR by tier in January 2026?
```

![Claude Desktop calling the analyst ask tool](../../docs/img/setup/06-desktop-calling.png)

![Claude Desktop's answer, built from the tool's reply](../../docs/img/setup/06-desktop-answer.png)

The text varies across runs, but the numbers stay consistent, due to our fixture.

Here's what happened:
- Claude Desktop launched; read its config; and started the server.
- It received your question; consulted its list of tools; and matched `ask`, based on its description.
- The request follows the same path as in the demo, and Claude generates its answer from the response.

> [!TIP]
> **Ask about "last month" instead:** the stub returns January 2026 whatever you ask. Claude notices, because the reply carries its own period and refresh date: "So it has nothing for last month, and the tool's answer quietly used January 2026 instead."
>
> ![Claude Desktop noticing the reply is for January 2026](../../docs/img/setup/06-miss-answer.png)

## 8. The Same Server Over HTTP

![The client sends requests to the server's address over HTTP instead of starting it](../../docs/img/setup/07-http.gif)

In this step, you serve the same server over HTTP, so a client can reach it over a network instead of starting it. This enables the general public to use it. With a network involved, we have to consider concurrent usage. We choose to make our server stateless, so a single replica can answer any request.

The main differences between stdio and HTTP transports are summarized below:

| | stdio | HTTP |
|---|---|---|
| Who starts the server | the client, as a child process | you; it keeps running on its own |
| How a client finds it | a command to run | a URL: `http://127.0.0.1:<port>/mcp` |
| How messages travel | JSON-RPC over stdin and stdout | JSON-RPC in the body of an HTTP `POST` |
| Who can call it | only the process that started it | anything that can reach the port |
| What guards it | nothing extra | path, `Host` and `Origin` checks; auth comes in a later episode |

> [!TIP]
> First, let's check out the next tag:
>
> ```sh
> git checkout path/05-http-stateless && bun install
> ```
>
> This tag adds the HTTP transport (`apps/mcp/src/http.ts`, served by `bun run mcp:http`), an HTTP client, and a demo. The server itself doesn't change.

Now, let's run the demo:

```sh
bun run demo:e1:http
```

![bun run demo:e1:http: two copies answering alternating requests](../../docs/img/setup/07-demo-e1-http.gif)

The demo starts two copies of the server, each on its own port. It labels them `pod a` and `pod b`, after the name for one running copy in a cluster. You should see:

```text
started 2 processes: bun apps/mcp/src/http.ts (pod a, pod b), each on its own port
# snip
  POST server/discover  → pod a  200  application/json  session: none
  POST tools/call ask   → pod b  200  application/json  session: none
  POST tools/call ask   → pod a  200  application/json  session: none
# snip
same payload: yes  sha256 903ad1b8d9244e8436ee7f07fe9ef9dbe96551597ed6ab587fb96605c1952146
```

Each copy serves MCP over HTTP at `/mcp`, on 127.0.0.1. Before the SDK's handler sees a request, we check the path, then the `Host` and `Origin` headers:

```ts
// apps/mcp/src/http.ts
export function createHttpHandler() {
  return createMcpHandler(() => createServer());
}

export function mcpFetch(mcp: ReturnType<typeof createHttpHandler>) {
  return async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname !== MCP_PATH) return Response.json({ error: "not_found" }, { status: 404 });
    const rejected =
      hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
      originValidationResponse(request, localhostAllowedOrigins());
    return rejected ?? mcp.fetch(request);
  };
}
```

On localhost, the `Host` check stops a web page in your browser from calling the server. `createMcpHandler` builds a fresh server for each request and keeps nothing between them. That's why either copy can answer.

The demo sends one client's requests to the two copies in turn, like a load balancer, and fails unless both answers match and came from different copies.

### Interpreting the Output

Each `POST` line is one round trip:

- **`server/discover`:** asks a copy which protocol versions and capabilities it supports. Clients may skip it: in the current protocol revision (2026-07-28), every request carries its own protocol version, so there's no connection setup for a copy to remember.
- **`tools/call ask`:** the two calls landed on different copies, pod b and then pod a.
- **`session: none`:** no copy issued a session ID, so nothing ties the client to one copy.
- **The last line:** both payloads hash to the same `sha256`.

Anyone who can reach the port can now call `ask`. There's no auth yet; a later episode adds it.

## 9. Proving It: The Rules as Tests

![The five rules, each wired to the test file that pins it, turning green](../../docs/img/setup/08-rules-as-tests.gif)

In this step, you run the tests that pin the five rules. A demo shows a rule on one run; a test fails the build when a later change breaks it.

> [!TIP]
> First, let's check out the next tag:
>
> ```sh
> git checkout path/06-tests && bun install
> ```
>
> This tag adds five test files and a helper, `tests/capabilities/drift.ts`. Four files pin the rules; the fifth, `drift.test.ts`, checks the helper. No source file changes.

Now, let's run the four rule files:

```sh
bun test tests/capabilities/mcp.test.ts tests/mcp-validation.test.ts tests/mcp-http.test.ts tests/transports.test.ts
```

![The four rule test files: 25 tests passing](../../docs/img/setup/08-tests.gif)

You should see:

```text
 25 pass
 0 fail
 45 expect() calls
Ran 25 tests across 4 files.
```

Each rule maps to one file:

| Rule | File | What it asserts |
|---|---|---|
| one contract | `tests/capabilities/mcp.test.ts` | the listed `inputSchema` and `outputSchema` equal the JSON Schema of `AskInput` and `AskOutput` |
| the SDK validates first | `tests/mcp-validation.test.ts` | five bad calls never reach a spy handler; one valid call reaches it once |
| errors are data | `tests/mcp-validation.test.ts` | each bad call comes back marked `isError`, naming the field, and the connection still answers |
| any copy answers | `tests/mcp-http.test.ts` | two copies answer alternating requests identically, with no session ID; a foreign `Host` or `Origin` gets `403` |
| the transport doesn't change the answer | `tests/transports.test.ts` | stdio, in-process and HTTP return the same result and the same payload hash |

## 10. Grade a Build Against the Rules

That covers everything for the MCP server: All that's left is doing it yourself.

We've included an exercise to help: You can find [it here](../../exercises/e1/README.md).

Basically: You describe an MCP server like ours in a brief; your own coding agent implements it from a checkpoint _without_ any server code; and then you grade it.

![bun run grade e1: five rules, each passing](../../docs/img/setup/09-grade.gif)

Here, we'll run the grader against our reference build, so you can see what yours should look like.

First, let's leave the tags and switch back to the branch, where the grader lives:

```sh
git switch main && bun install
```

You're on a branch again, so there's no detached-HEAD note.

Now, let's run the grader:

```sh
bun run grade e1
```

You should see:

```text
grade e1: The analyst as an MCP server
# snip
  using this checkout's own tests
  L1  pass  One contract: the tool's schema is the contract's Zod schema, and nothing else defines it.
        ok    tests/capabilities/mcp.test.ts -t "MCP: "  (3 pass, 0 fail)
# snip
  ledger tests: 5/5 pass
```

The grader:
- Reads `exercises/e1/rules.json`, which maps each rule to the tests that decide it;
- Runs the corresponding tests; and
- Passes a rule only when all of its tests pass.

### Interpreting the Output

Each row is one rule, `pass` or `FAIL`, with one line per test entry under it. `L1` to `L5` are rules 1 to 5:

- **`using this checkout's own tests`:** there was no `--dir`. The exercise adds `--dir` to grade your agent's build instead.
- **`ok … (3 pass, 0 fail)`:** the file, the `-t` filter it ran with, and the count.
- **`ledger tests: 5/5 pass`:** the grade. If any rule fails, the command exits with an error.

## Summary

In this episode, you learned:

- How one Zod schema, the contract, defines an MCP tool: the JSON Schema an agent reads, the check on every call, and the handler's types.
- How the SDK rejects a bad call before the handler runs, and returns the error as data an agent can read.
- How to serve one server over stdio for a local app like Claude Desktop, and over stateless HTTP, where any copy can answer.
- How to pin design rules with tests, and grade a build against them.
