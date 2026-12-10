# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yuliaarkin/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yuliaarkin/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks pre-token protocols by implied launch value, with a farm plan for each. Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## How it works

The program reads the sealed DefiLlama snapshot (`input/snapshot.json` in the bounty kit: 758 protocols at or above $5M TVL, 40 on the watchlist) and scores every rankable pre-token protocol — 198 rows: the whole 40-protocol watchlist plus 158 early protocols below the floor. Wrapped, staked and bridged products of tokens that already trade are excluded, the same rule the watchlist was built with.

Implied value is a model, not a promise:

```
implied = round(TVL × category_multiple × growth × maturity × chain_factor)
```

- **category_multiple** — the market's own multiple for the protocol's category: the median FDV/TVL of the live-token protocols in that category (at least 3 comparables), else the global median. Lending trades near 0.13× TVL, bridges near 0.56× — one flat multiple would misprice both.
- **growth** — 1 + clamp(7-day TVL change, −60%, +120%) / 100 × 0.5.
- **maturity** — 0.6 + min(age, 1095 days) / 1095 × 0.4; a protocol that has run longer with no token scores higher.
- **chain_factor** — 1 + 0.02 per extra chain, up to 1.08.

Each row carries a six-step farm plan derived from the protocol's own record (category, chains, TVL, age): what to do, what it costs, how long it takes. The dashboard (`dashboard/`, static, no network) shows the ranked board, a detail view per protocol with the model breakdown, filters, and the comparables table behind every multiple.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Requires Node.js 22.18 or later. The program writes `board.json`, `data.js`, `dashboard/` and `screenshots/` copies, and `dossier.json` to the output directory.

## Files

- `main.ts` — entrypoint: reads the snapshot, writes the board, dashboard data and dossier.
- `lib/model.ts` — the scoring model (radar-2) and farm-plan derivation.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — the static dashboard (index.html, app.css, app.js).
- `screenshots/` — the board, a detail view and a filtered view.

---
<sub>Entered on [make.fun](https://make.fun/?ref=jrw26f7h&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
