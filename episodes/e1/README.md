# E1: The Analyst as an MCP Server

The written version of episode 1 of *How to Build an Analyst*, a series where we build an AI agent that answers business questions from your data and shows its work: the SQL, the rows, and how fresh the data is.

[Repo README](../../README.md) · [Walkthrough](../../docs/walkthrough/e1.md) · [Exercise](../../exercises/e1/README.md)

## What You'll Build

You'll build the analyst's front door: an MCP server that any AI app (Claude, an IDE agent, your own harness) can call. It has:

- **One tool, `ask`:** defined by one Zod schema, the *contract*. The MCP SDK derives the JSON Schema the model reads, the check on every call, and the handler's types from it.
- **Validation before your code runs:** a malformed call never reaches the handler. It comes back as an error the agent can read and fix.
- **Two transports:** standard input/output for local apps, and stateless HTTP, where any copy of the server can answer any request.
- **Tests for its rules:** five design rules, each pinned by tests that fail if a later change breaks it.

We refer to the rules by id: L1 one contract, L2 the SDK validates first, L3 errors are data, L4 any copy answers, L5 the transport doesn't change the answer.

At the end, Claude Desktop asks *"What was MRR by tier in January 2026?"*, calls `ask`, and gets back the answer with its SQL, rows and freshness.

## Contents

- [Getting Started](#getting-started)
  - [Clone and Install](#clone-and-install)
  - [Verify Project Integrity](#verify-project-integrity)
  - [Ask One Question](#ask-one-question)
- [List the Server's Tools](#list-the-servers-tools)
- [Call It From an MCP Client](#call-it-from-an-mcp-client)
- [Connect Claude Desktop](#connect-claude-desktop)
- [The Same Server Over HTTP](#the-same-server-over-http)
- [Proving It: The Rules as Tests](#proving-it-the-rules-as-tests)
- [Grade a Build Against the Rules](#grade-a-build-against-the-rules)
- [Summary](#summary)
- [Test Yourself: Brief an Agent](#test-yourself-brief-an-agent)

## Getting Started

Before we begin, you'll need:

- [git](https://git-scm.com)
- [Bun](https://bun.com) 1.3.6: the version is pinned in `.bun-version`, and CI uses the same one
- [Claude Desktop](https://claude.com/download), for the Connect Claude Desktop step (macOS shown; the Windows config path is noted there)

### Clone and Install

![Cloning the repo and running bun install](../../docs/img/setup/01-clone-install.gif)

In this step, you clone the starter repo and install its dependencies. The repo holds the whole project, checkpointed step by step, so you can check out any stage of the build and run it.

First, let's clone it:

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
...
244 packages installed [163.00ms]
```

The last line says every dependency is in place.

### Verify Project Integrity

![bun test: 108 tests across 16 files, all passing](../../docs/img/setup/02-bun-test.gif)

In this step, you run the test suite. Tests catch regressions as you refactor and extend your code. They're also how we make sure we've pulled a working version before we build on it.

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

Bun runs every file named like `*.test.ts`. Five of them belong to this episode:

- [`tests/capabilities/mcp.test.ts`](../../tests/capabilities/mcp.test.ts): L1
- [`tests/mcp-validation.test.ts`](../../tests/mcp-validation.test.ts): L2 and L3
- [`tests/mcp-http.test.ts`](../../tests/mcp-http.test.ts): L4
- [`tests/transports.test.ts`](../../tests/transports.test.ts): L5
- [`tests/capabilities/drift.test.ts`](../../tests/capabilities/drift.test.ts): checks a helper the L1 test uses

A green run only means our tests pass. It doesn't mean they're correct, or that everything important is tested. Keep your head on a swivel.

### Ask One Question

![The analyst's architecture, with the MRR question travelling through it](../../docs/img/setup/03-architecture-trace.gif)

In this step, you ask the analyst one question, to see what an answer contains before we put a server in front of it. The question is about MRR, monthly recurring revenue.

The full analyst has seven parts, shown above. This episode builds one, the MCP server, where questions arrive. Everything behind it is a stub that replays a recorded answer.

Let's ask it:

```sh
bun run demo:e0
```

You should see (trimmed):

```text
$ bun scripts/demo-e0.ts
question  What was MRR by tier last month?
...
freshness 2026-02-01T06:00:00Z
...
answer    Active MRR for 2026-01 was 45,310 USD: Enterprise 22,500, Pro 18,170, Starter 4,640. Over the 12 snapshot months from 2025-02 it rose every month, from 27,930 to 45,310 USD (+62%).
```

The full output also prints a timed trace, the dataset, the SQL and the 36 rows behind the answer.

Every `bun run` command works the same way: Bun looks the name up in the `scripts` section of `package.json` and runs that command. Here, `demo:e0` is `bun scripts/demo-e0.ts`. It calls `runAsk` from [`packages/core/src/ask.ts`](../../packages/core/src/ask.ts), which does three things:

1. **Validate input:** checks the question against `AskInput`, in the contract ([`packages/core/src/contract.ts`](../../packages/core/src/contract.ts)).
2. **Run the handler:** here, the stub.
3. **Validate output:** checks what the handler returned against `AskOutput`.

Here's what's live and what's mocked:

```mermaid
flowchart LR
  Q["question + chart"] --> IN["validate input<br/>AskInput"]
  IN --> H["handler: stub<br/>replays fixtures/mrr-by-tier.json"]
  H --> OUT["validate output<br/>AskOutput"]
  OUT --> P["trace timing<br/>+ printing"]
  H -. "replaced by" .-> LOOP["agent loop<br/>planner · executor · verifier"]
  LOOP -.-> SK["skills/metric/SKILL.md<br/>(file exists, unread)"]
  LOOP -.-> C["cache<br/>demo.subscriptions"]
  C -.-> DB["source database<br/>(over the network)"]
  classDef live fill:#d1fae5,stroke:#059669,color:#064e3b
  classDef mock fill:#fef3c7,stroke:#d97706,color:#78350f
  classDef todo fill:#f3f4f6,stroke:#9ca3af,color:#4b5563,stroke-dasharray:4 3
  class Q,IN,OUT,P live
  class H mock
  class LOOP,SK,C,DB todo
```

Green runs for real, amber is mocked, and grey (dashed) isn't built yet. The stub listens only to `chart`; everything else is recorded from synthetic data.

## List the Server's Tools

![Checking out path/03-ask-tool, then listing the server's tools over stdio](../../docs/img/setup/04-checkout-tools-list.gif)

In this step, you check out the first tag with the MCP server, and ask it which tools it offers. Each build step is one commit with a git tag, named `path/NN-slug`, so you can put the tree back the way it was at that step.

First, let's check out the tag `path/03-ask-tool`:

```sh
git checkout path/03-ask-tool && bun install
```

Git will print a note about a *detached HEAD*:

- **What it means:** you're on a tag, not a branch. You can look around and run anything.
- **To keep changes:** make a branch first, with `git switch -c my-work`.
- **To go back:** `git switch main`.

The tags hold code only, so keep this tutorial open on GitHub.

This episode uses four tags:

| Tag | What it adds |
|---|---|
| `path/03-ask-tool` | the MCP server: one tool, `ask`, over stdio |
| `path/04-demo` | the MCP clients and `demo:e1` |
| `path/05-http-stateless` | the stateless HTTP transport and `demo:e1:http` |
| `path/06-tests` | the rules as tests |

The [walkthrough](../../docs/walkthrough/e1.md#the-checkpoints) lists all 18.

Next, let's send the server a request, playing the AI app ourselves. MCP messages are JSON-RPC: each request names a method and carries an `id` that its reply repeats.

```sh
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | bun run mcp
```

You should see one long line (trimmed):

```text
$ bun apps/mcp/src/stdio.ts
{"result":{"tools":[{"name":"ask","description":"Answer a question about the data, with the SQL, rows and freshness behind it.","inputSchema":{"type":"object", …
```

That line is the server's tool list: one tool, `ask`. The pipe (`|`) handed our `tools/list` request to the server's standard input. That's the *stdio* transport: no network, just the process's input and output.

`bun run mcp` runs [`apps/mcp/src/stdio.ts`](../../apps/mcp/src/stdio.ts):

```ts
// apps/mcp/src/stdio.ts
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

serveStdio(() => createServer());
```

This file does two things:

1. Imports `serveStdio` from the MCP SDK, and our `createServer`.
2. Serves the server on standard input and output.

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

1. Creates one `McpServer`, named `analyst-starter`.
2. Registers one tool, `ask`, with the contract's description and its two Zod schemas, `AskInput` and `AskOutput`.
3. Answers each call through core's `answer`, and returns the result as `structuredContent`, or a contract error as a result marked `isError`.

Nothing we wrote handles `tools/list`: the SDK answers it from the registered tools. Then the input ends, and the process exits.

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

`outputSchema` is built the same way from `AskOutput`. The [walkthrough](../../docs/walkthrough/e1.md#the-toolslist-reply-annotated) has the full reply, annotated. This one line is everything an agent knows about `ask` before it calls it, and all of it came from the contract.

## Call It From an MCP Client

![The demo starts the server as a child process and talks to it over stdin and stdout](../../docs/img/setup/05-stdio-local.gif)

In this step, you drive the same server from an MCP client: the part of an AI app that starts or connects to a server, lists its tools and calls them. The server doesn't change; only the caller does.

First, let's check out the next tag:

```sh
git checkout path/04-demo && bun install
```

This tag adds the MCP clients (`apps/mcp/src/client.ts`) and a demo that uses one (`scripts/demo-e1.ts`).

Now, let's run the demo:

```sh
bun run demo:e1
```

![bun run demo:e1: listing the tools, a good call and a bad call](../../docs/img/setup/05-demo-e1.gif)

You should see (trimmed):

```text
tools/list → 1 tool(s)
tools/call ask { question: "What was MRR last month, by usage tier?", chart: "bar" }
  ok=true
...
tools/call ask { question: "" }   (bad input)
  ok=false  isError text: Input validation error: Invalid arguments for tool ask: question: Too small: expected string to have >=1 characters
```

`stdioClient` does what an AI app does with a local server: it starts our server as a child process, with the same command as `bun run mcp`, and connects over stdio. The demo then sends three requests:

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

The last call matters most. A malformed request from an agent is ordinary traffic: the SDK checks the arguments against `AskInput` and rejects them before our handler runs.

## Connect Claude Desktop

![Claude Desktop gets the question, calls the ask tool, and answers from what it returns](../../docs/img/setup/06-desktop.gif)

In this step, you connect the server to Claude Desktop and ask it a question. You stay on `path/04-demo`; the only new file is Claude Desktop's config. The steps are for macOS; on Windows, the config file is `%APPDATA%\Claude\claude_desktop_config.json`.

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

Claude's wording varies from run to run; the numbers don't. They come from the tool's reply: $45,310 in total, the same numbers `demo:e1` printed, with the grain and freshness ("last refreshed on 1 Feb 2026").

At launch, Claude Desktop started the server from the config. When you asked, it listed the tools, picked `ask` from its description (the "Using Analyst: Ask" line), and called it. The call took the same path as in the demo, and the model wrote its answer from the structured reply.

> [!TIP]
> **Ask about "last month" instead:** the stub returns January 2026 whatever you ask. Claude notices, because the reply carries its own period and refresh date: "So it has nothing for last month, and the tool's answer quietly used January 2026 instead."
>
> ![Claude Desktop noticing the reply is for January 2026](../../docs/img/setup/06-miss-answer.png)

The contract our demo called is the one Claude Desktop reads.

## The Same Server Over HTTP

![The client sends requests to the server's address over HTTP instead of starting it](../../docs/img/setup/07-http.gif)

In this step, you serve the same server over HTTP, so a client can reach it over a network instead of starting it. Over HTTP, the server can run as several copies, and any copy can answer any request.

The main differences:

| | stdio | HTTP |
|---|---|---|
| Who starts the server | the client, as a child process | you; it keeps running on its own |
| How a client finds it | a command to run | a URL: `http://127.0.0.1:<port>/mcp` |
| How messages travel | JSON-RPC over stdin and stdout | JSON-RPC in the body of an HTTP `POST` |
| Who can call it | only the process that started it | anything that can reach the port |
| What guards it | nothing extra | path, `Host` and `Origin` checks; auth comes in a later episode |

First, let's check out the next tag:

```sh
git checkout path/05-http-stateless && bun install
```

This tag adds the HTTP transport (`apps/mcp/src/http.ts`, served by `bun run mcp:http`), an HTTP client, and a demo. The server itself doesn't change.

Now, let's run the demo:

```sh
bun run demo:e1:http
```

![bun run demo:e1:http: two copies answering alternating requests](../../docs/img/setup/07-demo-e1-http.gif)

The demo starts two copies of the server, each on its own port. It labels them `pod a` and `pod b`, after the name for one running copy in a cluster. You should see (trimmed):

```text
started 2 processes: bun apps/mcp/src/http.ts (pod a, pod b), each on its own port
...
  POST server/discover  → pod a  200  application/json  session: none
  POST tools/call ask   → pod b  200  application/json  session: none
  POST tools/call ask   → pod a  200  application/json  session: none
...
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

The demo sends one client's requests to the two copies in turn, like a load balancer, and fails unless both answers match and came from different copies. The [walkthrough](../../docs/walkthrough/e1.md#inside-the-http-demo) shows that code.

### Interpreting the Output

Each `POST` line is one round trip:

- **`server/discover`:** asks a copy which protocol versions and capabilities it supports. Clients may skip it: in the current protocol revision (2026-07-28), every request carries its own protocol version, so there's no connection setup for a copy to remember.
- **`tools/call ask`:** the two calls landed on different copies, pod b and then pod a.
- **`session: none`:** no copy issued a session ID, so nothing ties the client to one copy.
- **The last line:** both payloads hash to the same `sha256`.

Anyone who can reach the port can now call `ask`. There's no auth yet; a later episode adds it.

## Proving It: The Rules as Tests

![The five rules, each wired to the test file that pins it, turning green](../../docs/img/setup/08-rules-as-tests.gif)

In this step, you run the tests that pin the five rules. A demo shows a rule on one run; a test fails the build when a later change breaks it.

First, let's check out the next tag:

```sh
git checkout path/06-tests && bun install
```

This tag adds five test files and a helper, `tests/capabilities/drift.ts`. Four files pin the rules; the fifth, `drift.test.ts`, checks the helper. No source file changes.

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
| L1 one contract | `tests/capabilities/mcp.test.ts` | the listed `inputSchema` and `outputSchema` equal the JSON Schema of `AskInput` and `AskOutput` |
| L2 the SDK validates first | `tests/mcp-validation.test.ts` | five bad calls never reach a spy handler; one valid call reaches it once |
| L3 errors are data | `tests/mcp-validation.test.ts` | each bad call comes back marked `isError`, naming the field, and the connection still answers |
| L4 any copy answers | `tests/mcp-http.test.ts` | two copies answer alternating requests identically, with no session ID; a foreign `Host` or `Origin` gets `403` |
| L5 the transport doesn't change the answer | `tests/transports.test.ts` | stdio, in-process and HTTP return the same result and the same payload hash |

The valid call in L2 is a control: without it, "never reaches the handler" would also pass for a handler that never runs at all. The [walkthrough](../../docs/walkthrough/e1.md#the-tests-file-by-file) shows the code for each file.

A green run only means our tests pass, so we checked that these fail when a rule breaks, with two changes made and reverted before the step was committed. With the schema loosened to accept anything, 11 of 25 fail: every L2 and L3 test, and L1's `inputSchema` test. With an error path that throws a protocol error instead, 7 fail: every L3 test and the two bad calls in L5.

## Grade a Build Against the Rules

![bun run grade e1: five rules, each passing](../../docs/img/setup/09-grade.gif)

In this step, you run the exercise's grader on the reference build, so you know what passing looks like.

First, let's leave the tags and switch back to the branch, where the grader lives:

```sh
git switch main && bun install
```

You're on a branch again, so there's no detached-HEAD note.

Now, let's run the grader:

```sh
bun run grade e1
```

You should see (trimmed):

```text
grade e1: The analyst as an MCP server
...
  using this checkout's own tests
  L1  pass  One contract: the tool's schema is the contract's Zod schema, and nothing else defines it.
        ok    tests/capabilities/mcp.test.ts -t "MCP: "  (3 pass, 0 fail)
...
  ledger tests: 5/5 pass
```

The grader reads `exercises/e1/rules.json`, which maps each rule to the tests that decide it, runs those tests, and passes a rule only when all of its tests pass. [How Grading Works](../../exercises/e1/README.md#how-grading-works) has the details.

### Interpreting the Output

Each ledger row is one rule, `pass` or `FAIL`, with one line per test entry under it:

- **`using this checkout's own tests`:** there was no `--dir`. The exercise adds `--dir` to grade your agent's build instead.
- **`ok … (3 pass, 0 fail)`:** the file, the `-t` filter it ran with, and the count.
- **`ledger tests: 5/5 pass`:** the grade. If any rule fails, the command exits with an error.

## Summary

In this episode, you learned:

- How one Zod schema, the contract, defines an MCP tool: the JSON Schema an agent reads, the check on every call, and the handler's types.
- How the SDK rejects a bad call before the handler runs, and returns the error as data an agent can read.
- How to serve one server over stdio for a local app like Claude Desktop, and over stateless HTTP, where any copy can answer.
- How to pin design rules with tests, and grade a build against them.

## Test Yourself: Brief an Agent

Next, you direct an agent to build this server instead of writing it. You describe it in a brief, and your own coding agent implements it from a checkpoint before any server code exists.

Then you grade what it built, rule by rule. When a rule fails, the cause is usually in the brief: a constraint your ask implied, or left out, but never stated. Finding and closing those gaps is what the exercise trains.

Start here: [the exercise](../../exercises/e1/README.md).
