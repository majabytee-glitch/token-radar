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

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=t7sehtp9&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
