-- Illustrative, for demo purposes: not deployed, run or tested by analyst-starter. See examples/illustrative/README.md.
-- E0: "The cache scales sideways". DuckDB, run by a stateless query worker for one request.

INSTALL httpfs; LOAD httpfs;
CREATE SECRET datasets (TYPE s3, PROVIDER credential_chain);  -- the worker's own cloud identity, no stored keys

-- One tenant's prefix only. Saved datasets are Parquet files written by the refresh workers.
SELECT snapshot_month, tier, SUM(mrr_usd) AS mrr_usd
FROM read_parquet('s3://example-analyst-datasets/tenant=acme/demo.subscriptions/*.parquet')
WHERE status = 'active'
GROUP BY snapshot_month, tier
ORDER BY snapshot_month, mrr_usd DESC;
