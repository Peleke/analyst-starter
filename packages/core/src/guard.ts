/**
 * The query guard: the check every tool query passes before it reaches the cache.
 *
 * This is a guard for a read-only cache, not a SQL parser. It scans the text
 * lexically (string literals, quoted identifiers and comments are skipped) and
 * accepts only what it can classify with certainty: one statement that starts
 * with SELECT, or with WITH (a CTE that ends in a SELECT), and contains none of
 * the keywords that write, load or reconfigure. Anything it can't classify is
 * rejected, so valid SQL is sometimes refused (a column named `set`, say, must
 * be quoted). That is the intended trade: a false refusal costs a retry, a false
 * accept costs a write.
 *
 * It is one of two locks. The other is the cache itself, opened read-only with
 * its configuration locked (no network, allowed directories only); file access
 * is that layer's job, not this one's. The stub runs no SQL, so nothing calls
 * the guard yet: the executor calls it before each query once the data layer exists.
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
 * write inside a CTE. Function names (`replace()`, `read_csv()`) are not listed:
 * what a function may read is the locked cache's job.
 */
const FORBIDDEN = new Set([
  "INSERT", "UPDATE", "DELETE", "MERGE", "INTO",
  "CREATE", "DROP", "ALTER", "TRUNCATE",
  "COPY", "EXPORT", "IMPORT", "ATTACH", "DETACH", "INSTALL", "LOAD", "USE",
  "PRAGMA", "SET", "RESET", "CALL", "EXECUTE", "PREPARE", "DEALLOCATE",
  "BEGIN", "COMMIT", "ROLLBACK", "ABORT", "CHECKPOINT", "VACUUM",
  "GRANT", "REVOKE", "LOCK",
]);

type Token = { kind: "word"; upper: string; depth: number } | { kind: "semicolon" } | { kind: "other" };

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
      tokens.push({ kind: "other" });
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
      tokens.push({ kind: "other" });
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
