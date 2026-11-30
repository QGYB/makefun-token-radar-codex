# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/QGYB/makefun-token-radar-codex/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/QGYB/makefun-token-radar-codex/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

radar-3 estimates what a token could be worth if a protocol issued one and its snapshot fundamentals held. It covers the entire supplied watchlist and selects the 160 highest-valued eligible protocols below the watchlist floor.

## Run

Use Node 22.18+ with the sealed competition snapshot. The program uses only standard library APIs.

```sh
node main.ts --input /path/to/snapshot.json --output out
```

Open `out/dashboard/index.html` directly in a browser. The board and dashboard share a generated dataset. The program also copies the checked-in screenshots and assembles the judge dossier. The grader defaults are `/input/snapshot.json` and `/output`.

To regenerate the local page before taking replacement screenshots, add `--preview`. Run again without that flag to include the images in the dossier.

## Reading the radar

- The ranked board preserves model rank when you sort or filter it. View, filters and sort order live in the URL.
- Select a protocol to inspect its TVL, peer multiple, relative momentum, listing maturity, issuance precedent and final multiplication. The linked detail includes a seven-step pilot plan with estimated cash and time budgets.
- Method & peers explains the equations and shows the sample sizes and ratios behind each category and size band.
- Live tokens shows observed token evidence and recorded caps where available.

Peer pricing uses the median cap/TVL within each size band, with thin category samples blended toward market peers of the same size. Weekly TVL growth is measured in percentage points versus the category median. Time since first tracked proxies for operating history. Category tokenization contributes a bounded valuation adjustment for issuance precedent. Missing growth or dates use neutral multipliers.

The method view includes a leave-one-out diagnostic on traded peers. It measures the pricing base against observed caps. The other factors express valuation assumptions for protocols with no recorded token.

The snapshot reflects recorded token evidence as of the date shown. Farm plans describe category-specific trial workflows. Verify access, product terms, fees and redemption availability before using live funds. A plan can be completed as a preview where a live pilot exceeds the budget or access is unavailable.
