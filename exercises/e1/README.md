# Exercise: Brief an Agent to Build the MCP Server

## Overview

In the [E1 tutorial](../../episodes/e1/README.md), we built the analyst's MCP server, the front door any AI app can call. Its shape:

- **One tool, `ask`:** defined by the contract's Zod schema, and nothing else.
- **Validation first:** the SDK checks every call against that schema before our handler runs.
- **Errors as data:** a bad call comes back as a result the agent can read, naming the field it got wrong.
- **Two transports:** stdio for local apps like Claude Desktop, and stateless HTTP for the network, where any copy of the server can answer.
- **Tests for each rule:** five rules, each pinned by tests that fail if a later change breaks it.

Together, that's what let Claude Desktop ask *"What was MRR by tier in January 2026?"* and get back the answer with its SQL, dataset and freshness, while a malformed request stayed ordinary traffic.

Your starting point is `path/02-stub`, the checkpoint just before any of that. It has the contract, `runAsk` and the stub handler, so a question can already be answered in-process. It has no MCP at all: no server, no `ask` tool, no transports, no clients, and no tests for the rules. That gap is what your agent builds.

## The Task

You'll direct your coding agent to implement the MCP server from the tutorial, working from a brief you write. You don't write the server code yourself. Run the instructions below to get set up.

First, make a separate copy of the repo at the starting point. From the root of this checkout:

```sh
git clone --no-tags --single-branch --branch path/02-stub . ../e1-attempt
cd ../e1-attempt && git switch -c e1-attempt && bun install
```

A clone with no later history keeps the reference solution out of your agent's reach. A branch in this checkout wouldn't: your agent could read the later steps through git.

Next, copy the brief template into your attempt. Back in this checkout:

```sh
cp exercises/e1/BRIEF.template.md ../e1-attempt/BRIEF.md
```

> [!TIP]
> **Alternatively:** point your agent to [`AGENT.md`](AGENT.md), in this folder, to have it set up the attempt and guide you through the brief. It won't write the brief for you.

## Write the Brief

The brief is everything your agent will know about the job. [`BRIEF.template.md`](BRIEF.template.md) gives it a fixed shape, with comments in each section saying what goes there:

- **Context:** what the repo is and what's already in it. Filled in for you.
- **Goal:** what to build, in a few sentences.
- **Rules:** the constraints the server must keep. This is the part the grade tests most directly, so state each one plainly.
- **Interface the tests call:** the names the graded tests import. Filled in for you; leave it as it is, or the tests can't find your agent's code.
- **Done when:** how your agent can tell it's finished: what it should run, and what it should see.

Your agent reads the brief as its task and builds from it. Anything the brief doesn't say, the agent decides for itself, and that's where most failed rules come from.

Don't open [`brief.example.md`](brief.example.md) until you're done. It's the reference brief, and reading it first defeats the exercise.

## Let Your Agent Build

Start a fresh agent session in `../e1-attempt`, not in this checkout, and hand it the brief:

```text
Read BRIEF.md and implement it.
```

Intervene as you normally would, and keep notes on where you had to. Each intervention points at something the brief didn't say.

## Grade

From this checkout, grade the attempt:

```sh
bun run grade e1 --dir ../e1-attempt
```

To also get feedback on the brief itself:

```sh
bun run grade e1 --dir ../e1-attempt --brief ../e1-attempt/BRIEF.md
```

The tests check behaviour, not how your agent got there. A hand-written JSON Schema that happens to equal the contract's passes the one-contract test, and so does a server that validates in its handler, as long as bad input never reaches the handler. So read the diff as well as the score: a pass can hide a rule your brief never stated.

## How Grading Works

We grade with the test suite that pins the five rules in the reference build. The grader runs those tests against your agent's code, rule by rule, and prints `pass` or `FAIL` for each rule, with the tests behind it and their counts. A rule passes when all of its tests pass.

| Id | Rule | What the tests look for |
|---|---|---|
| L1 | One contract: the tool's schema is the contract's Zod schema, and nothing else defines it. | `tools/list` names exactly the contract's tools, and the listed schemas equal the JSON Schema of `AskInput` and `AskOutput` |
| L2 | The schema is the single source of validation: the SDK validates every call before the handler runs. | bad calls never reach a spy handler; a valid call reaches it once |
| L3 | Errors are data: a bad input is an `isError` tool result whose text names the failing field. | each bad call comes back as `isError` naming the field, and the connection still answers |
| L4 | Any copy answers: stateless HTTP, identical answers from two instances, no session header. | alternating requests over two servers get identical answers, with no session header; `GET` is refused |
| L5 | The transport doesn't change the answer. | stdio, in-process and HTTP give the same result for the same call |

### What the Grader Does

`bun run grade e1` runs `bun exercises/e1/grade.ts e1`: Bun looks up `grade` in `package.json`, and `e1` goes along as the episode to grade.

The grader loads the episode's ledger, `exercises/e1/rules.json`. Each rule has an id, the rule in one sentence, and the tests that decide it: a file, and optionally a filter on test names.

```jsonc
// exercises/e1/rules.json (L1 shown; L2 to L5 have the same shape)
{
  "id": "L1",
  "rule": "One contract: the tool's schema is the contract's Zod schema, and nothing else defines it.",
  "tests": [
    { "file": "tests/capabilities/mcp.test.ts", "filter": "MCP: " },
    { "file": "tests/capabilities/drift.test.ts" }
  ]
  // …
}
```

For each test entry, it runs `bun test` on the file, with the filter as `-t`, and counts what passed. An entry is `ok` only if the run exits cleanly, at least one test passed, and none failed. The `pass > 0` check stops a filter that matches no tests from passing on zero failures.

```ts
// exercises/e1/grade.ts
function runEntry(t: LedgerTest, base: string, cwd: string): EntryResult {
  const cmd = [process.execPath, "test", join(base, t.file)];
  if (t.filter) cmd.push("-t", t.filter);
  const r = exec(cmd, cwd);
  // … read "N pass" and "N fail" from the output
  return { test: t, ok: r.code === 0 && pass > 0 && fail === 0, pass, fail, failures };
}
```

A rule passes when every one of its entries is `ok`:

```ts
// exercises/e1/grade.ts
export function runLedger(rules: Rules, dir: string, base: string) {
  return rules.rules.map((r) => {
    const entries = r.tests.map((t) => runEntry(t, base, dir));
    return { id: r.id, rule: r.rule, ok: entries.every((e) => e.ok), entries };
  });
}
```

Without `--dir`, the grader runs this checkout's own tests. With `--dir ../e1-attempt`, it first copies the reference tests from the `path/06-tests` tag into your attempt, and removes them when it's done, so your agent's code is held to the same tests:

```ts
// exercises/e1/grade.ts
const m = materialize(rules, dir);
base = m.base;
source = `reference tests from ${m.tag}, copied into ${join(".grade", rules.episode)}/`;
```

### Feedback on the Brief

With `--brief`, you also get feedback on the brief: for each rule, whether your brief states it. The grader asks before it reads anything:

```text
Read your brief to check which rules you stated? It stays on this machine. [y/N]
```

Only `y` reads it; any other answer skips the brief and runs the tests. Nothing leaves your machine: the grader makes no network or model calls, and doesn't write the brief anywhere.

This feedback isn't part of the grade. It's a keyword match: for each rule, it looks for a few common phrasings ("stateless", "no session", "any copy of the server"). So it can miss a rule you stated in other words, and it can count a phrase you used to say something else. The phrase lists haven't been checked against real agent runs yet. To get the feedback without running the tests, add `--no-tests`.
