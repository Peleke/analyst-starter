# How to Build an Analyst

[![ci](https://github.com/Peleke/analyst-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/Peleke/analyst-starter/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

An analyst agent answers biz intel questions against your own data, without touching it yourself. They're a big a deal: Databricks calls it the "next-phase evolution" of agentic BI, claiming  "demand is already there" (https://www.databricks.com/blog/what-is-agentic-bi).

Agentic BI is money you can't sleep on, but there's a lot you can't mess up:
- **Deployment**: Fast, secure, fault-tolerant MCP. Miss = undiscoverable.
- **Agents**: Skills and prompts; self-optimization; and behavioral guardrails. Miss = unusable.
- **Evals & Observability**: Proof your agent isn't broken. Miss = untrustworthy.
- **Access**: Protect your customers' data. Miss = unsurvivable.
- **Chrome**: Caching; refresh workers; OTel...Lorebook s***. Miss = unmaintainable.

That's a lot of know-how. Or, not...know...how, depending.

<p align="center">
  <img src="https://i.imgflip.com/b840py.jpg" alt="Gotchas, everywhere" width="400">
</p>

Lucky for you, we'll cover how it all fits together—_and_ how to build it, piece-by-piece—in [How to Build an Analyst](), the companion series to these repos.

## Table of Contents

- [Episodes](#episodes)
- [Getting Started](#getting-started)
  - [Layout](#layout)
  - [Setup](#setup)
  - [Run the Server](#run-the-server)
  - [Connect an AI App with stdio Transport](#connect-an-ai-app-with-stdio-transport)
  - [Run the Tests](#run-the-tests)
- [Roadmap](#roadmap)
  - [Episode 1: Build an MCP Server in TypeScript](#episode-1-build-an-mcp-server-in-typescript)
- [License](#license)

## Episodes

The series is in progress, and we'll update the repo as we publish episodes; each one gets a tutorial, README, and exercise.

| Episode | Tutorial | Tags | Exercise |
|---|---|---|---|
| Build an MCP Server in TypeScript: Your First Tool | [`episodes/e1/README.md`](episodes/e1/README.md) | `path/03-ask-tool` to `path/06-tests` | [`exercises/e1/README.md`](exercises/e1/README.md) |

## Getting Started

Following along is the best way to lock in. The sections below introduce the project and show you to how to navigate it.

### Layout

...

```
apps/mcp/               the MCP server: one tool, stdio and stateless HTTP transports, clients
apps/api/               the same contract as an HTTP API, with a generated OpenAPI spec
apps/cli/               the same contract as a command-line tool (bun run analyst)

packages/core/          the contract (Zod), runAsk, the stub handler, the query guard
packages/credentials/   a placeholder for database credentials; the MCP server never imports it

skills/metric/          what MRR means for this business, as an Agent Skill

fixtures/               the recorded 12-month dataset the stub replays

tests/                  the design rules as tests, one file per concern

episodes/               the written tutorial for each episode
exercises/              one exercise per episode: brief an agent, then grade its build
docs/walkthrough/       per-step detail: every file each step changes, and why
docs/ledger/            the rules each episode establishes
examples/illustrative/  production configuration the videos show; not deployed or tested

goldens/                the expected output of every build step, checked in CI
scripts/                the demos, the build-path replay, and the docs checks
```

Every surface (MCP, HTTP API, CLI) is derived from one file, `packages/core/src/contract.ts`. A test per surface fails if it exposes anything the contract doesn't define.

### Setup

You need [git](https://git-scm.com) and [Bun](https://bun.com) 1.3.6.

```sh
git clone https://github.com/Peleke/analyst-starter.git
cd analyst-starter
bun install
```

### Run the Server

Run with:

```sh
bun run mcp
```

This serves the MCP server over stdio, meaning an AI app or agent starts it as a child process, and communicates via JSON-RPC on its standard input and output. Servers with stdio transport are meant to be managed by the app or agent itself; when you start the server manually, it simply sits and waits for a request. 

To serve it over stateless HTTP instead:

```sh
bun run mcp:http
```

It listens on `http://127.0.0.1:8788/mcp`. Requests without a bearer token are rejected. You can find the two dev tokens in `apps/mcp/src/auth.ts`.

### Connect an AI App with stdio Transport

The version in [apps/mcp/src/stdio.ts](./apps/mcp/src/stdio.ts) is ready for consumption.

To use it from Claude Desktop, add it to Claude Desktop's config with two absolute paths. Run the commands below, and record the paths:

```sh
which bun

# from repo root
echo "$(pwd)/apps/mcp/src/stdio.ts"
```

Then, open whichever of the below is relevant, and update it as below.
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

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

You'll need to quit Claude Desktop completely. It should register the new server on restart.

You can now ask it: *"What was MRR by tier in January 2026?"*

<p align="center">
  <img src="docs/img/e1/hero.png" alt="The analyst answering a question in Claude Desktop" width="600">
</p>

...And receive the stubbed response. The [episode one tutorial](episodes/e1/README.md#connect-claude-desktop) walks through this end-to-end.

This proves that the server is wired up through stdio, but we'll replace the stubs with real data as we implement the roadmap. See the Roadmap section for deets.

### Run the Tests

Hitting it with Claude proves the server be serving, but the project includes obligatory granular tests, as well.

Run them with:

```sh
# NOTE: use this format to include output
$ bun test

Ran 108 tests across 16 files. 0 fail.
```

At time of writing, you should see the output above, but the number of tests may change as we move forward.

### Following Along

We've tagged each build step, mapped to episodes, with a tag, e.g.: `path/NN-slug`. 

The command:

```bash
$ git checkout <tag>
```

...Puts the repo in the state corresponding to the checkpoint at `<tag>`.

Each tutorial and README will tell you what to check out. Here's the index so far:

| Tag | Episode | What it adds | Run |
|---|---|---|---|
| `path/01-contract` | E0 | the `ask` contract (Zod) and 12 months of synthetic data | `bun test` |
| `path/02-stub` | E0 | the stub agent that replays a recorded answer | `bun run demo:e0` |
| `path/03-ask-tool` | E1 | the MCP server: one tool, `ask`, over stdio | `bun test` |
| `path/04-demo` | E1 | the MCP clients | `bun run demo:e1` |
| `path/05-http-stateless` | E1 | the stateless HTTP transport | `bun run demo:e1:http` |
| `path/06-tests` | E1 | the rules as tests | `bun test` |

## Roadmap

We're building as we go, so some parts come later. This is the captain's log, tracking state as we proceed.

### Episode 1: Build an MCP Server in TypeScript

> **12/14/2026**. Still finalizing renders; keep changing my mind. Hand-passing seeded descriptions, READMEs, etc. Just about through rewriting this one.

The installment associated with Episode 1 (deliberately) ships just the MCP server and its fixtures. Pay attention to:
- **Application**: The Zod schema; `registerTool` and `createServer` boilerplate; and transport configuration.
- **Approach**: The fixtures allow us to build an MCP server by mocking out the rest of the system. There's no actual data plane, access control, or cache involved...But the frontend doesn't need to know.

Specifically, here's what this is _not_:
- The "agent loop" behind both the programmatic and Claude Desktop demos simply replays `fixtures/mrr-by-tier.json`.
- There's no database or cache.
- It's local; the HTTP server works, but we haven't provided a functional deployment template.
- The auth fixture is inadequate for production. We check a bearer token against two static dev tokens. Don't do this in production. A real remote server would be built atop OAuth 2.1.

The point is: You don't need the system to build its subcomponents. You need its **shape**, and its **seams**.

## License

[MIT](LICENSE).
