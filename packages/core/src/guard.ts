/**
 * The query guard: the check every tool query passes before it reaches the database.
 *
 * This is a lexical guard, not a SQL parser. It scans the text (string literals,
 * quoted identifiers and comments are skipped) and accepts only what it can
 * classify with certainty: one statement that starts with SELECT, or with WITH
 * (a CTE that ends in a SELECT), that contains none of the keywords that write,
 * load or reconfigure, and that calls only allowlisted functions. Anything it
 * can't classify is rejected, so valid SQL is sometimes refused (a column named
 * `set`, say, must be quoted). That is the intended trade: a false refusal costs
 * a retry, a false accept costs a write or a leak.
 *
 * Why functions are allowlisted: a statement that is "only a SELECT" can still
 * call a function, and functions can change session settings (`set_config`,
 * including the role), run SQL hidden in a string (`query_to_xml`), read server
 * files (`pg_read_file`), sleep, or take locks that outlive a rollback. Tested
 * against Postgres (PGlite 0.6.3): one guard-passing SELECT that switched the
 * role with `set_config` and read a file through `query_to_xml` succeeded inside
 * a read-only transaction. So the guard names the functions an analyst needs and
 * refuses every other call, any quoted name before a call, any `pg_` identifier
 * and recursive CTEs (unbounded work under a small result).
 *
 * It is one of several locks. The database layer adds the others: a read-only
 * role inside a read-only transaction that is always rolled back, and a
 * wall-clock deadline per query. The stub runs no SQL, so nothing calls the
 * guard yet: the executor calls it before each query once the database exists.
 */

/** Default row cap: enough for an aggregate, too few to page through raw rows. */
export const DEFAULT_MAX_ROWS = 1_000;
/** Default size cap on a result, in bytes of its JSON encoding (256 KiB). */
export const DEFAULT_MAX_BYTES = 256 * 1024;

export interface Caps {
  readonly maxRows: number;
  readonly maxBytes: number;
}
export const DEFAULT_CAPS: Caps = { maxRows: DEFAULT_MAX_ROWS, maxBytes: DEFAULT_MAX_BYTES };

export type GuardVerdict = { ok: true; sql: string } | { ok: false; reason: string };
export type CapVerdict = { ok: true; rows: number; bytes: number } | { ok: false; reason: string };

/**
 * Words that may not appear anywhere outside strings and comments: anything that
 * writes, changes schema, loads code or files, changes settings or controls a
 * transaction. INTO covers `SELECT ... INTO new_table`; the DML words cover a
 * write inside a CTE; RECURSIVE covers unbounded recursive CTEs. Function calls
 * are checked separately, against CALLABLE below.
 */
const FORBIDDEN = new Set([
  "INSERT", "UPDATE", "DELETE", "MERGE", "INTO",
  "CREATE", "DROP", "ALTER", "TRUNCATE",
  "COPY", "EXPORT", "IMPORT", "ATTACH", "DETACH", "INSTALL", "LOAD", "USE",
  "PRAGMA", "SET", "RESET", "CALL", "EXECUTE", "PREPARE", "DEALLOCATE",
  "BEGIN", "COMMIT", "ROLLBACK", "ABORT", "CHECKPOINT", "VACUUM",
  "GRANT", "REVOKE", "LOCK", "RECURSIVE",
]);

/**
 * Words that may stand directly before an opening parenthesis. Two kinds:
 * keywords whose next token can be a parenthesised expression or subquery, and
 * the functions an analyst's read needs (aggregates, window functions, dates,
 * numbers, text, conditionals, casts and type modifiers). A word before `(` that
 * is not listed is refused as a function call.
 */
const CALLABLE = new Set([
  // keywords followed by a parenthesised expression, list or subquery
  "SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "IN", "EXISTS", "ANY", "ALL", "SOME",
  "AS", "ON", "USING", "JOIN", "LATERAL", "OVER", "FILTER", "WITHIN", "GROUP", "BY",
  "HAVING", "CASE", "WHEN", "THEN", "ELSE", "UNION", "INTERSECT", "EXCEPT", "VALUES",
  "BETWEEN", "LIKE", "ILIKE", "IS", "DISTINCT", "LIMIT", "OFFSET", "ARRAY", "ROW",
  // aggregates
  "COUNT", "SUM", "AVG", "MIN", "MAX", "STRING_AGG", "ARRAY_AGG", "BOOL_AND", "BOOL_OR",
  "PERCENTILE_CONT", "PERCENTILE_DISC", "MODE", "STDDEV", "STDDEV_POP", "STDDEV_SAMP",
  "VARIANCE", "VAR_POP", "VAR_SAMP", "CORR", "COVAR_POP", "COVAR_SAMP",
  // window functions
  "ROW_NUMBER", "RANK", "DENSE_RANK", "PERCENT_RANK", "CUME_DIST", "NTILE", "LAG", "LEAD",
  "FIRST_VALUE", "LAST_VALUE", "NTH_VALUE",
  // conditionals and casts (and type modifiers: numeric(10,2), varchar(20))
  "COALESCE", "NULLIF", "GREATEST", "LEAST", "CAST",
  "NUMERIC", "DECIMAL", "VARCHAR", "CHAR", "CHARACTER", "TIMESTAMP", "TIMESTAMPTZ",
  // numbers
  "ABS", "ROUND", "CEIL", "CEILING", "FLOOR", "TRUNC", "MOD", "POWER", "SQRT", "EXP", "LN",
  "LOG", "SIGN", "DIV",
  // dates and times
  "NOW", "DATE_TRUNC", "DATE_PART", "EXTRACT", "AGE", "MAKE_DATE", "MAKE_TIMESTAMP",
  "MAKE_TIMESTAMPTZ", "MAKE_INTERVAL", "TO_CHAR", "TO_DATE", "TO_TIMESTAMP", "GENERATE_SERIES",
  // text
  "LOWER", "UPPER", "LENGTH", "CHAR_LENGTH", "SUBSTRING", "SUBSTR", "TRIM", "BTRIM", "LTRIM",
  "RTRIM", "CONCAT", "CONCAT_WS", "REPLACE", "SPLIT_PART", "LEFT", "RIGHT", "POSITION",
  "STRPOS", "LPAD", "RPAD", "INITCAP",
  // arrays
  "ARRAY_POSITION", "ARRAY_LENGTH", "CARDINALITY", "UNNEST",
]);

type Token =
  | { kind: "word"; upper: string; depth: number }
  | { kind: "semicolon" }
  | { kind: "open" }
  | { kind: "quoted" }
  | { kind: "other" };

/** Splits SQL text into words, semicolons and everything else, skipping strings and comments. */
function scan(sql: string): Token[] | { error: string } {
  const tokens: Token[] = [];
  let depth = 0; // parenthesis depth: tells a CTE body from the main statement
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    const next = sql[i + 1];
    if (/\s/.test(c)) {
      i++;
    } else if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end + 1;
    } else if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) return { error: "unterminated block comment" };
      // Some dialects nest block comments; this scanner doesn't, so it refuses them.
      if (sql.slice(i + 2, end).includes("/*")) return { error: "nested block comment" };
      i = end + 2;
    } else if (c === "'" || c === '"') {
      // A quoted string or identifier; a doubled quote is an escaped quote.
      let j = i + 1;
      for (;;) {
        if (j >= sql.length) return { error: "unterminated quote" };
        if (sql[j] === c) {
          if (sql[j + 1] === c) j += 2;
          else break;
        } else j++;
      }
      // An E'...' string takes backslash escapes, which this scanner doesn't model.
      const prev = tokens.at(-1);
      if (c === "'" && prev?.kind === "word" && prev.upper === "E" && /[eE]$/.test(sql.slice(0, i))) {
        return { error: "escape-string literal (E'...')" };
      }
      tokens.push({ kind: "quoted" });
      i = j + 1;
    } else if (c === "$" || c === "`" || c === "\\") {
      // Dollar quoting, backtick identifiers and backslashes aren't modelled: refuse.
      return { error: `unsupported character ${JSON.stringify(c)}` };
    } else if (c === ";") {
      tokens.push({ kind: "semicolon" });
      i++;
    } else if (c === "(" || c === ")") {
      depth += c === "(" ? 1 : -1;
      if (depth < 0) return { error: "unbalanced parentheses" };
      tokens.push(c === "(" ? { kind: "open" } : { kind: "other" });
      i++;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j]!)) j++;
      tokens.push({ kind: "word", upper: sql.slice(i, j).toUpperCase(), depth });
      i = j;
    } else {
      tokens.push({ kind: "other" });
      i++;
    }
  }
  if (depth !== 0) return { error: "unbalanced parentheses" };
  return tokens;
}

/**
 * Accepts exactly one statement that starts with SELECT or WITH and contains no
 * forbidden keyword. One trailing semicolon is allowed and removed.
 */
export function guardStatement(sql: string): GuardVerdict {
  const scanned = scan(sql);
  if (!Array.isArray(scanned)) return { ok: false, reason: `cannot classify: ${scanned.error}` };

  const semicolons = scanned.flatMap((t, i) => (t.kind === "semicolon" ? [i] : []));
  if (semicolons.length > 1 || (semicolons.length === 1 && semicolons[0] !== scanned.length - 1)) {
    return { ok: false, reason: "more than one statement" };
  }
  const tokens = semicolons.length === 1 ? scanned.slice(0, -1) : scanned;
  if (tokens.length === 0) return { ok: false, reason: "empty statement" };

  const first = tokens[0]!;
  if (first.kind !== "word" || (first.upper !== "SELECT" && first.upper !== "WITH")) {
    return { ok: false, reason: "not a SELECT: the statement must start with SELECT or WITH" };
  }
  const bad = tokens.find((t) => t.kind === "word" && FORBIDDEN.has(t.upper));
  if (bad?.kind === "word") return { ok: false, reason: `forbidden keyword: ${bad.upper}` };
  const pg = tokens.find((t) => t.kind === "word" && t.upper.startsWith("PG_"));
  if (pg?.kind === "word") return { ok: false, reason: `system name: ${pg.upper.toLowerCase()}` };
  for (let k = 1; k < tokens.length; k++) {
    if (tokens[k]!.kind !== "open") continue;
    const before = tokens[k - 1]!;
    if (before.kind === "quoted") return { ok: false, reason: "function call through a quoted name" };
    if (before.kind === "word" && !CALLABLE.has(before.upper)) {
      return { ok: false, reason: `function not allowed: ${before.upper.toLowerCase()}` };
    }
  }
  // WITH must end in a SELECT of its own, outside the CTE bodies' parentheses.
  if (first.upper === "WITH" && !tokens.some((t) => t.kind === "word" && t.upper === "SELECT" && t.depth === 0)) {
    return { ok: false, reason: "not a SELECT: WITH without a main SELECT" };
  }

  // Return the statement without its trailing semicolon, so it can be wrapped.
  const trimmed = sql.trim();
  const body = semicolons.length === 1 ? trimmed.slice(0, trimmed.lastIndexOf(";")).trimEnd() : trimmed;
  return { ok: true, sql: body };
}

/**
 * The SQL to send to the cache: the guarded statement wrapped so the database
 * returns at most `maxRows + 1` rows. The extra row is how `checkResult` tells
 * "exactly at the cap" from "over it".
 */
export function capQuery(sql: string, caps: Caps = DEFAULT_CAPS): GuardVerdict {
  const verdict = guardStatement(sql);
  if (!verdict.ok) return verdict;
  // A newline before the closing paren keeps a trailing `-- comment` from swallowing it.
  return { ok: true, sql: `SELECT * FROM (\n${verdict.sql}\n) AS capped LIMIT ${caps.maxRows + 1}` };
}

/** Checks a result against both caps. Over either cap is a refusal, not a truncation. */
export function checkResult(rows: readonly unknown[], caps: Caps = DEFAULT_CAPS): CapVerdict {
  if (rows.length > caps.maxRows) {
    return { ok: false, reason: `row cap: more than ${caps.maxRows} rows; aggregate instead` };
  }
  const bytes = new TextEncoder().encode(JSON.stringify(rows)).length;
  if (bytes > caps.maxBytes) {
    return { ok: false, reason: `size cap: ${bytes} bytes exceeds ${caps.maxBytes}; select fewer columns or aggregate` };
  }
  return { ok: true, rows: rows.length, bytes };
}
