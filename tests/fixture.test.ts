import { describe, expect, test } from "bun:test";
import fixture from "../fixtures/mrr-by-tier.json" with { type: "json" };

// The fixture is synthetic, but it has to add up: the answer's numbers are
// recomputed here from the rows, so a hand edit to one of them fails.
const { rows, answer } = fixture.response;
const tiers = ["Enterprise", "Pro", "Starter"];
const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 1 + i, 1)).toISOString().slice(0, 7));
const total = (month: string) => rows.filter((r) => r.snapshot_month === month).reduce((s, r) => s + r.mrr_usd, 0);
const mrr = (month: string, tier: string) => rows.find((r) => r.snapshot_month === month && r.tier === tier)?.mrr_usd;
const usd = (s: string) => Number(s.replaceAll(",", ""));

describe("fixture", () => {
  test("12 consecutive snapshot months, 2025-02 to 2026-01, each with one row per tier", () => {
    expect(rows).toHaveLength(36);
    expect([...new Set(rows.map((r) => r.snapshot_month))]).toEqual(months);
    for (const m of months) {
      expect(rows.filter((r) => r.snapshot_month === m).map((r) => r.tier).sort()).toEqual(tiers);
    }
    for (const r of rows) {
      expect(Number.isInteger(r.mrr_usd) && r.mrr_usd >= 0).toBe(true);
      expect(Number.isInteger(r.active_subscriptions) && r.active_subscriptions >= 0).toBe(true);
    }
  });

  test("the chart axes name columns the rows have", () => {
    for (const col of Object.values(fixture.chartAxes)) expect(Object.keys(rows[0]!)).toContain(col);
  });

  test("the answer's totals and per-tier values equal the sums of the rows", () => {
    const m = answer.match(
      /^Active MRR for (\d{4}-\d{2}) was ([\d,]+) USD: Enterprise ([\d,]+), Pro ([\d,]+), Starter ([\d,]+)\. Over the 12 snapshot months from (\d{4}-\d{2}) it rose every month, from ([\d,]+) to ([\d,]+) USD \(\+(\d+)%\)\.$/,
    );
    expect(m).not.toBeNull();
    const [, last, lastTotal, ent, pro, starter, first, fromTotal, toTotal, pct] = m!;
    expect(last).toBe("2026-01");
    expect(first).toBe("2025-02");
    expect([usd(ent!), usd(pro!), usd(starter!)]).toEqual([22500, 18170, 4640]);
    expect([mrr(last!, "Enterprise"), mrr(last!, "Pro"), mrr(last!, "Starter")]).toEqual([22500, 18170, 4640]);
    expect(usd(lastTotal!)).toBe(45310);
    expect(total(last!)).toBe(45310);
    expect(usd(fromTotal!)).toBe(total(first!));
    expect(usd(toTotal!)).toBe(total(last!));
    expect(Number(pct)).toBe(Math.round((total(last!) / total(first!) - 1) * 100));
    const totals = months.map(total);
    totals.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(totals[i]!));
  });
});
