# Illustrative configurations

**Everything in this folder is illustrative.** These files show the production design that the E0 overview describes: the read-only role, the cache, the workers, the network fence, infrastructure as code, traces, evals and the skill gate. The starter does not deploy, run or test any of them. They are here so the video and the docs can show a concrete file instead of a box in a diagram.

What runs today lives in `apps/`, `packages/`, `skills/` and `tests/`. Run `bun run demo:e0`, `bun run demo:e1` and `bun test` to see it.

Each file opens with the same label. Names, regions, account IDs, URLs and sizes are placeholders.

`bun run examples:check` checks syntax only: YAML and JSON parse, OpenTofu files pass `tofu fmt -check` when `tofu` is installed, and every file carries the label. Passing it does not mean a file would deploy.

| File | Shows | E0 beat |
|---|---|---|
| `postgres/read-only-role.sql` | a narrow read-only role for the refresh workers, and row-level security that filters rows by their owner | Two paths, one touches the source · Permissions and privacy |
| `cache/query-worker.sql` | a stateless DuckDB worker reading one tenant's Parquet datasets from object storage | The cache scales sideways |
| `k8s/query-workers-scaledobject.yaml` | query workers that scale on queue length, down to zero (KEDA) | Six workloads, one queue each |
| `k8s/refresh-egress-networkpolicy.yaml` | the network fence: only refresh workers may reach the source database | Tenants and secrets |
| `tofu/main.tf` | the dataset bucket and a per-tenant encryption key, as code | Tenants and secrets · Everything in Git |
| `argocd/analyst-staging.yaml` | an environment synced from a deploy repo (Argo CD) | Everything in Git |
| `otel/ask-span.json` | one span from one question, tagged with the dataset ID | Observability, two audiences · One trace per question |
| `evals/saved-query-eval-row.jsonl` | a checked saved query, stored as an eval row | Evals come first · Three eval loops |
| `ci/skill-gate.example.yml` | a CI job that gates a skill change on its evals (kept outside `.github/`, so it never runs) | Three eval loops |
| `incidents/alert-as-question.json` | an alert handed to the analyst as a question, with traces attached | Incidents as questions |
