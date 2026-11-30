# Token Radar · radar-4

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/QGYB/makefun-token-radar-codex/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/QGYB/makefun-token-radar-codex/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

The board ranks the 40 snapshot watchlist protocols and 160 early candidates with TVL below $50M. It prices hypothetical market caps conditional on issuance. The snapshot can miss token evidence, and the board does not estimate launch probability.

## Run

Use Node 22.18 or newer. The program uses the standard library and runs offline.

```sh
node main.ts --input /path/to/snapshot.json --output /tmp/radar4-out
```

Open `dashboard/index.html` in the output directory. Add `--preview` to generate the dashboard, data and board without assembling the dossier. The production defaults are `/input/snapshot.json` and `/output`.

## Model

Each priced peer contributes an observed market cap adjusted to neutral growth and listing age, then rescaled by the subject-to-peer TVL ratio raised to 0.4. The weight decays with absolute log-TVL distance (scale 6), with a sevenfold boost for same-category peers. The weighted median forms the base. The subject’s bounded 7-day TVL growth and capped log-age factors scale the final estimate. Category token share appears as context. In leave-one-out scoring, applying it as a readiness multiplier raised median log error from 1.199 to 1.223, so readiness stays at 1×.

## Pricing diagnostic

Every priced protocol is removed from its own peer sample in turn. Median absolute log errors across 128 observations were 1.549 for the flat category median, 1.275 for radar-3’s banded pricing base, and 1.199 for radar-4’s full model. Median absolute percentage errors were 92.7%, 89.2%, and 83.7% respectively. The method view breaks the errors down by TVL and the detail view shows the scale of held-out error. Parameter choices were explored on this snapshot, so these are cross-sectional diagnostics with selection bias and no forward validation.

Each farm plan gives a category-specific product check, a simulated or capped pilot, and a documented unwind. Dollar figures are trial budgets. Verify access, terms, and exit quotes before signing anything.
