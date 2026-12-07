---
name: metric
description: Definitions of the metrics this analyst starter reports, starting with MRR (monthly recurring revenue). Use when writing or checking SQL, answers or charts that mention MRR, active subscriptions, usage tiers or snapshot months.
license: MIT
metadata:
  version: "1.0"
---

# Metric definitions

## MRR (monthly recurring revenue)

MRR for a snapshot month is the sum, over counted subscriptions, of each
subscription's recurring price expressed per month, in USD.

- Grain: one value per subscription per snapshot month. Tier and workspace
  totals are sums over that grain.
- Snapshot date: the first instant of the month after the snapshot month.
  MRR for 2026-01 is read as of 2026-02-01T00:00:00Z.
- Counted: a subscription counts only if its latest event at or before the
  snapshot date is `active`. Any other latest event contributes 0.
- Annual plans are normalised to monthly: the annual price divided by 12.
- Internal accounts are excluded.
- Refunds are excluded from MRR. They are a cash event, not a change to the
  recurring price.
- Currency is USD; amounts are not rounded before summing.

## Active subscriptions

The count of subscriptions that meet the "Counted" rule above, at the same
snapshot date and grain.
