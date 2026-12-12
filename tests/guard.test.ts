// The query guard: one statement, a SELECT, under two caps.
// Property tests generate statements with fast-check; example tests pin the edge cases.
import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  capQuery,
  checkResult,
  DEFAULT_CAPS,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_ROWS,
  guardStatement,
} from "@analyst/core";
import fixture from "../fixtures/mrr-by-tier.json" with { type: "json" };

const RUNS = 1_000;

// ---- generators ------------------------------------------------------------

/** Whitespace and comments between tokens. */
const gap = fc.constantFrom(" ", "  ", "\n", "\t", " /* note */ ", " -- note\n");
/** The same text in a random case. */
const anyCase = (s: string) => fc.constantFrom(s, s.toLowerCase(), s.toUpperCase());

/** String literals that look dangerous but are data. */
const literal = fc.constantFrom("'active'", "'a; DROP TABLE t'", "'it''s'", "'-- not a comment'", "'/* x */ ; delete'", "'SET x = 1'");

const select = fc
  .tuple(
    fc.subarray(["tier", "mrr_usd", "COUNT(*) AS n", "SUM(mrr_usd) AS mrr", '"Update"'], { minLength: 1 }),
    fc.constantFrom("subscriptions", "demo.subscriptions", '"Accounts"'),
    fc.option(literal.map((l) => ` WHERE status = ${l}`), { nil: "" }),
    fc.constantFrom("", " GROUP BY tier", " ORDER BY 1 DESC", " LIMIT 10"),
  )
  .map(([cols, table, where, tail]) => `SELECT ${cols.join(", ")} FROM ${table}${where}${tail}`);

const withSelect = select.map((s) => `WITH t AS (${s}) SELECT * FROM t`);

/** One valid read: a SELECT or a WITH ... SELECT, padded, in any case, with or without one trailing semicolon. */
const validRead = fc
  .tuple(gap, fc.oneof(select, withSelect), fc.constantFrom("", ";", " ;", ";\n-- done\n"))
  .chain(([pad, sql, end]) => anyCase(sql).map((s) => `${pad}${s}${end}`));

/** Single statements that are not a read, including writes hidden inside a CTE or a SELECT. */
const nonSelect = fc
  .tuple(
    gap,
    fc.constantFrom(
      "INSERT INTO t VALUES (1)",
      "UPDATE t SET a = 1",
      "DELETE FROM t",
      "DROP TABLE t",
      "CREATE TABLE t AS SELECT 1",
      "ALTER TABLE t ADD COLUMN c INT",
      "TRUNCATE t",
      "MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN DELETE",
      "COPY t TO 'out.csv'",
      "EXPORT DATABASE 'dump'",
      "ATTACH 'other.db' AS o",
      "DETACH o",
      "INSTALL httpfs",
      "LOAD httpfs",
      "PRAGMA enable_external_access",
      "SET enable_external_access = true",
      "RESET lock_configuration",
      "CALL dbgen(sf = 1)",
      "BEGIN",
      "COMMIT",
      "CHECKPOINT",
      "VACUUM",
      "GRANT SELECT ON t TO u",
      "EXPLAIN SELECT 1",
      "DESCRIBE t",
      "SHOW TABLES",
      "SUMMARIZE t",
      "VALUES (1)",
      "FROM t",
      "TABLE t",
      "(SELECT 1)",
      "WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d",
      "WITH x AS (SELECT 1) INSERT INTO t SELECT * FROM x",
      "SELECT * INTO t2 FROM t",
      "WITH x AS (SELECT 1)",
    ),
    fc.constantFrom("", ";"),
  )
  .chain(([pad, sql, end]) => anyCase(sql).map((s) => `${pad}${s}${end}`));

/** A statement without its trailing semicolon (and the comment after it). */
const stripEnd = (sql: string) => sql.replace(/;\s*(--[^\n]*\n)?\s*$/, "");

/** Two or more statements of either kind, separated by semicolons. */
const multi = fc
  .tuple(fc.array(fc.oneof(validRead, nonSelect), { minLength: 2, maxLength: 4 }), gap, fc.constantFrom("", ";"))
  .map(([stmts, sep, end]) => stmts.map(stripEnd).join(`;${sep}`) + end);

/**
 * Calls a read must not make. Each one is valid inside a SELECT in Postgres and
 * none writes a row, so the keyword list alone would let them through.
 */
const disallowedCall = fc.constantFrom(
  "set_config('role', 'postgres', false)", // changes the role for the rest of the session
  "set_config('app.workspace', 'b', true)", // changes a setting a row policy may read
  "query_to_xml('select 1', true, false, '')", // runs SQL from a string the scan never sees
  "pg_read_file('PG_VERSION')", // reads a server file
  "pg_ls_dir('.')", // lists the data directory
  "pg_sleep(30)", // holds the query open
  "pg_advisory_lock(42)", // a lock that outlives ROLLBACK
  "current_setting('app.workspace')",
  "dblink('host=x', 'select 1')",
  "lo_import('/etc/hosts')",
  'pg_catalog.set_config(\'role\', \'postgres\', false)',
  '"set_config"(\'role\', \'postgres\', false)', // a quoted name is still a call
  "Set_Config ( 'role', 'postgres', false )",
);

/** A valid read with one disallowed call placed as a column, in the WHERE clause or in a CTE. */
const readWithCall = fc
  .tuple(disallowedCall, fc.constantFrom("column", "where", "cte"))
  .map(([call, at]) =>
    at === "column"
      ? `SELECT tier, ${call} AS x FROM subscriptions`
      : at === "where"
        ? `SELECT tier FROM subscriptions WHERE ${call} IS NOT NULL`
        : `WITH t AS (SELECT ${call} AS x) SELECT * FROM t`,
  );

// ---- properties ------------------------------------------------------------

describe("guardStatement (property)", () => {
  test("every generated read is accepted", () => {
    fc.assert(fc.property(validRead, (sql) => guardStatement(sql).ok), { numRuns: RUNS });
  });

  test("every generated non-SELECT statement is rejected", () => {
    fc.assert(fc.property(nonSelect, (sql) => !guardStatement(sql).ok), { numRuns: RUNS });
  });

  test("every generated multi-statement input is rejected", () => {
    fc.assert(fc.property(multi, (sql) => !guardStatement(sql).ok), { numRuns: RUNS });
  });

  test("a read with a second statement appended is rejected", () => {
    fc.assert(
      fc.property(validRead, nonSelect, gap, (read, extra, sep) => !guardStatement(`${stripEnd(read)};${sep}${extra}`).ok),
      { numRuns: RUNS },
    );
  });

  test("a read that calls a function outside the allowlist is rejected", () => {
    fc.assert(fc.property(readWithCall, (sql) => !guardStatement(sql).ok), { numRuns: RUNS });
  });

  test("arbitrary text never throws, and anything accepted starts with SELECT or WITH", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (text) => {
        const v = guardStatement(text);
        if (!v.ok) return true;
        return /^(select|with)\b/i.test(v.sql.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*/, ""));
      }),
      { numRuns: RUNS },
    );
  });
});

describe("guardStatement (examples)", () => {
  test("the fixture's recorded SQL passes", () => {
    expect(guardStatement(fixture.response.sql)).toEqual({ ok: true, sql: fixture.response.sql });
  });

  test("a stacked statement is named as such", () => {
    expect(guardStatement("SELECT 1; DROP TABLE t")).toEqual({ ok: false, reason: "more than one statement" });
  });

  test("semicolons and keywords inside strings and comments are data", () => {
    expect(guardStatement("SELECT 'a; DROP TABLE t' AS s -- ; delete\n").ok).toBe(true);
    expect(guardStatement('SELECT "delete" FROM t /* ; update */').ok).toBe(true);
  });

  test("a write inside a CTE is refused", () => {
    expect(guardStatement("WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d")).toEqual({
      ok: false,
      reason: "forbidden keyword: DELETE",
    });
  });

  test("the escape tested against Postgres is refused, and named", () => {
    // In PGlite 0.6.3 this one statement, inside BEGIN READ ONLY with SET LOCAL ROLE, switched
    // the role to postgres and read a server file. The guard refuses it before it reaches the database.
    expect(
      guardStatement(
        "SELECT set_config('role','postgres',true) r, query_to_xml('select pg_read_file(''PG_VERSION'') v',true,false,'') x",
      ),
    ).toEqual({ ok: false, reason: "function not allowed: set_config" });
    expect(guardStatement("SELECT pg_sleep(30)")).toEqual({ ok: false, reason: "system name: pg_sleep" });
    expect(guardStatement('SELECT "set_config"(\'role\', \'postgres\', false)')).toEqual({
      ok: false,
      reason: "function call through a quoted name",
    });
  });

  test("a recursive CTE is refused: unbounded work under a small result", () => {
    expect(
      guardStatement("WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT max(n) FROM r"),
    ).toEqual({ ok: false, reason: "forbidden keyword: RECURSIVE" });
  });

  test("the shapes an analyst's read needs pass", () => {
    for (const sql of [
      "SELECT tier, COUNT(*) AS n, SUM(mrr_usd) AS mrr FROM s GROUP BY tier",
      "SELECT row_number() OVER (PARTITION BY tier ORDER BY mrr_usd DESC) AS rn FROM s",
      "SELECT count(*) FILTER (WHERE status = 'active') FROM s",
      "SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY mrr_usd) FROM s",
      "SELECT CAST(mrr_usd AS numeric(12, 2)), mrr_usd::numeric(12, 2) FROM s",
      "SELECT date_trunc('month', effective_at) AS m, coalesce(nullif(x, 0), 1) FROM s",
      "SELECT * FROM generate_series(DATE '2025-01-01', DATE '2025-12-01', INTERVAL '1 month') AS g",
      "SELECT a FROM s WHERE a IN (1, 2) AND EXISTS (SELECT 1 FROM t WHERE t.id = s.id)",
      "WITH t AS (SELECT 1 AS a) SELECT a FROM t JOIN (SELECT 1 AS b) u ON (a = b)",
      "SELECT round(sum(price_cents) / 100.0, 2) FROM s",
    ]) {
      expect(guardStatement(sql)).toEqual({ ok: true, sql });
    }
  });

  test("text it cannot classify is refused, not guessed", () => {
    for (const sql of ["SELECT $$x$$", "SELECT E'\\''", "SELECT 'open", "SELECT 1 /* a /* b */ */", ""]) {
      expect(guardStatement(sql).ok).toBe(false);
    }
  });
});

describe("caps", () => {
  test("the defaults are named in code", () => {
    expect(DEFAULT_CAPS).toEqual({ maxRows: DEFAULT_MAX_ROWS, maxBytes: DEFAULT_MAX_BYTES });
    expect([DEFAULT_MAX_ROWS, DEFAULT_MAX_BYTES]).toEqual([1_000, 262_144]);
  });

  test("capQuery wraps the statement and asks for one row past the cap", () => {
    expect(capQuery("SELECT tier FROM t -- note;", { maxRows: 50, maxBytes: 1_000 })).toEqual({
      ok: true,
      sql: "SELECT * FROM (\nSELECT tier FROM t -- note;\n) AS capped LIMIT 51",
    });
    expect(capQuery("DROP TABLE t").ok).toBe(false);
  });

  test("row cap: n rows pass if and only if n <= maxRows (property)", () => {
    fc.assert(
      fc.property(fc.nat(60), fc.nat(60), (n, maxRows) => {
        const rows = Array.from({ length: n }, (_, i) => ({ i }));
        return checkResult(rows, { maxRows, maxBytes: 1_000_000 }).ok === n <= maxRows;
      }),
      { numRuns: RUNS },
    );
  });

  test("size cap counts the bytes of the JSON encoding", () => {
    const rows = [{ note: "é".repeat(100) }]; // 2 bytes per é in UTF-8
    const bytes = new TextEncoder().encode(JSON.stringify(rows)).length;
    expect(checkResult(rows, { maxRows: 10, maxBytes: bytes })).toEqual({ ok: true, rows: 1, bytes });
    expect(checkResult(rows, { maxRows: 10, maxBytes: bytes - 1 }).ok).toBe(false);
  });
});
