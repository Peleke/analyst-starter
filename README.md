# How to Build an Analyst

[![ci](https://github.com/Peleke/analyst-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/Peleke/analyst-starter/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Reference build for *How to Build an Analyst*, a video series where we build an AI agent that answers business questions from your data and shows its work: the SQL, the rows, and how fresh the data is. Each episode is a video, a written tutorial in [`episodes/`](episodes/), and a range of git tags you can check out and run. The [Episodes](#episodes) table lists them.

[![The analyst answering a question in Claude Desktop](docs/img/e1/hero.png)](episodes/e1/README.md)

The repo implements the analyst's front door: an MCP server with one tool, `ask`, defined by a single Zod schema (the contract). Any MCP client can call it: Claude Desktop, an IDE agent, or your own harness. Behind the server, the agent loop is a stub that replays a recorded answer; later episodes replace it.

## Layout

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

## Setup

You need [git](https://git-scm.com) and [Bun](https://bun.com) 1.3.6. The version is pinned in `.bun-version`, and CI uses the same one.

```sh
git clone https://github.com/Peleke/analyst-starter.git
cd analyst-starter
bun install
```

## Run the Server

```sh
bun run mcp
```

This serves the MCP server over stdio: an AI app starts it as a child process and speaks JSON-RPC on its standard input and output. Run on its own, it waits for a request.

To serve it over stateless HTTP instead:

```sh
bun run mcp:http
```

It listens on `http://127.0.0.1:8788/mcp`. Requests need a bearer token; the two dev tokens are in `apps/mcp/src/auth.ts`.

## Connect an AI App

To use the server from Claude Desktop, add it to Claude Desktop's config with two absolute paths: `which bun` prints the first, and the second is `apps/mcp/src/stdio.ts` in your clone.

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

The config file is `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and `%APPDATA%\Claude\claude_desktop_config.json` on Windows. Quit Claude Desktop completely and reopen it, then ask *"What was MRR by tier in January 2026?"*. The [E1 tutorial](episodes/e1/README.md#connect-claude-desktop) walks through it.

## Run the Tests

```sh
bun test
```

A clean run ends with `Ran 108 tests across 16 files.` and `0 fail`.

## Episodes

| Episode | Tutorial | Tags | Exercise |
|---|---|---|---|
| E1: The analyst as an MCP server | [`episodes/e1/README.md`](episodes/e1/README.md) | `path/03-ask-tool` to `path/06-tests` | [`exercises/e1/README.md`](exercises/e1/README.md) |

Each build step is one commit with a tag, named `path/NN-slug`. `git checkout <tag>` puts the whole tree back the way it was at that step. The [walkthrough](docs/walkthrough/e1.md#the-checkpoints) lists every tag.

## What This Repo Is Not

- **Not a working analyst yet:** the agent loop is a stub. It replays `fixtures/mrr-by-tier.json` for any question; no model is called and no SQL runs.
- **Not connected to a database:** there is no source database, cache or refresh worker. `packages/credentials` is a placeholder that marks the boundary the MCP server must not cross.
- **Not a sign-in system:** the HTTP server checks a bearer token against two static dev tokens. For a remote server, the MCP spec bases sign-in on OAuth 2.1, which the starter doesn't implement.
- **Not deployed:** `examples/illustrative/` shows production configuration from the videos. None of it runs; `bun run examples:check` checks syntax only.

## License

[MIT](LICENSE).
