-- Illustrative, for demo purposes: not deployed, run or tested by analyst-starter. See examples/illustrative/README.md.
-- E0: "Two paths, one touches the source" and "Permissions and privacy". Postgres.

-- A narrow role for the refresh workers: it can read the tables the skills name, nothing else.
CREATE ROLE analyst_refresh LOGIN;  -- password set from the credential vault, never in Git
GRANT USAGE ON SCHEMA billing TO analyst_refresh;
GRANT SELECT ON billing.subscriptions, billing.invoices TO analyst_refresh;
ALTER ROLE analyst_refresh SET default_transaction_read_only = on;

-- Rows that keep their owner: a query sees only rows for the workspace it runs as.
ALTER TABLE billing.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY by_workspace ON billing.subscriptions
  FOR SELECT TO analyst_refresh
  USING (workspace_id = current_setting('analyst.workspace_id')::uuid);
