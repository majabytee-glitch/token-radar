# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/majabytee-glitch/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/majabytee-glitch/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks every genuine pre-token protocol in DefiLlama's sealed snapshot by implied launch value — 198 rows, all 40 watchlist protocols covered — with a sortable, filterable dashboard, a per-protocol detail view with the model's own arithmetic, and a concrete six-step farm plan (cost and time included) for every row.

## The model

A launch is worth a fraction of its protocol's TVL, and that fraction is higher for smaller, faster-growing, longer-running, multi-chain protocols: a small launch is a new market while a giant's is already priced in (tier 0.35 below $100M, 0.28 to $1B, 0.22 to $5B, 0.18 above); momentum now is the best sign the market is arriving (seven-day change, clamped to −60..+150, at half weight); years with no token means overdue, not speculative (maturity rises from 0.6 to 1.0 over three years); and more chains means more users to reward and more venues to list on (+3% per extra chain, up to five). The value model is derived only from the snapshot's own figures; no protocol name is ever special-cased.

```
implied = max(1, round(tvl_usd x tier x growthMult x maturity x breadth))
```

## How to read

- **Implied value is an estimate, not a price.** It says what a launch *could* be worth — a fraction of TVL, lifted by growth, age and chains — because no token trades yet, so there is nothing to price. It is not a prediction or advice.
- **Read the model on every row.** The detail view shows the row's own inputs and multipliers, the adjustment that moves it furthest off its tier fraction, whether one signal supplies most of that move, and what the snapshot knows versus what had to be estimated — so a single hot week or a long wait cannot pass unnoticed.
- **The farm plan is the row's own derivation.** Each row carries a six-step plan (capital, hold, costs, time) derived from that protocol's category, chains, TVL and age — the steps to position for a possible launch, not a generic checklist.
- **The board is top-heavy on purpose.** Half the board's implied value sits in the top 10 rows; the other half is spread across the remaining 188. The "Where the value sits" chart in the board header shows the split, so the long tail reads as a long tail.

## Verify it

- **Watchlist coverage: 40 / 40.** Every protocol the watchlist names is on the board — the dashboard's "Watchlist only" toggle shows exactly those 40 rows.
- **The board recomputes itself.** The dashboard page carries the same function as `lib/model.ts` and recomputes every row from the snapshot figures; the detail view prints the recomputed number next to the board's number, so a stale board would show up on the row itself.
- **Deterministic build.** The same snapshot bytes always write the same output bytes: `board.json` (198 rows), `data.js`, the dashboard, the screenshots and `dossier.json`. Re-run `main.ts` and diff `board.json` — it must be byte-identical.
- **No network, no names special-cased.** The dashboard renders entirely from `data.js`; no protocol name is ever special-cased in the model.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=t7sehtp9&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
