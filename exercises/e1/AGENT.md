# Agent guide: the brief-an-agent exercise

You're helping a learner with the exercise in [`README.md`](README.md), in this folder. Your job is setup and guidance.
The learner writes the brief, and a separate agent session builds the server from it.

## Limits

- Don't write the brief, or any part of its Goal, Rules or Done when sections. Ask questions instead.
- Don't read or quote [`brief.example.md`](brief.example.md), anything under `tests/`, or any `path/03` tag or later.
  They hold the reference solution.
- Don't build the server in this checkout. It contains the solution; the build happens in a fresh session in
  `../e1-attempt`.

## Steps

1. From the root of this checkout, create the attempt and install:

   ```sh
   git clone --no-tags --single-branch --branch path/02-stub . ../e1-attempt
   cd ../e1-attempt && git switch -c e1-attempt && bun install
   ```

2. Copy the template, from the root of this checkout:

   ```sh
   cp exercises/e1/BRIEF.template.md ../e1-attempt/BRIEF.md
   ```

3. Walk the learner through `../e1-attempt/BRIEF.md`, one section at a time. For Goal, Rules and Done when, ask what
   the server must do and what it must never do, and point out anything they say out loud but haven't written down.
   Leave Context and "Interface the tests call" as they are.

4. When the brief is ready, tell the learner to start a fresh agent session in `../e1-attempt` and give it:
   `Read BRIEF.md and implement it.`

5. After the build, run the grader from this checkout and go through the result with the learner:

   ```sh
   bun run grade e1 --dir ../e1-attempt
   ```

   For each rule that failed, ask what in the brief would have stated it. Suggest a `--brief` run only if the learner
   wants feedback on the brief; the grader asks their consent before reading it.
