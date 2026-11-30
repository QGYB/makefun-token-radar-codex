export interface Protocol {
  slug: string
  name: string
  category: string | null
  chains: string[]
  tvl_usd: number
  change_7d: number | null
  mcap_usd: number | null
  listed_at: string | null
  gecko_id: string | null
  symbol: string | null
}

interface Snapshot {
  as_of: string
  floor_usd: number
  protocols: Protocol[]
  watchlist: string[]
}

export function parseSnapshot(text: string): Snapshot {
  const snapshot: Snapshot = JSON.parse(text)
  if (!Array.isArray(snapshot.protocols) || !Array.isArray(snapshot.watchlist)
      || !Number.isFinite(Date.parse(snapshot.as_of)) || !(snapshot.floor_usd > 0)) {
    throw new Error('Invalid snapshot envelope')
  }
  return snapshot
}

// Global median ratios in the sealed sample are approximately
// 0.57, 0.26, 0.13 and 0.03. Using four broad bands
// captures the size effect without fitting a slope to a handful of names.
// Within a category the effect can differ: DEX medians are 0.08 and 1.44
// in the first two bands, while liquid staking falls to 0.02 in the last.
const bands = [
  { label: 'Under $20M', ceiling: 20e6 },
  { label: '$20M–<$100M', ceiling: 100e6 },
  { label: '$100M–<$500M', ceiling: 500e6 },
  { label: '$500M and up', ceiling: Infinity },
]
const bandOf = (tvl: number) => bands.findIndex(band => tvl < band.ceiling)
const categoryOf = (p: Protocol) => p.category ?? 'Uncategorized'
const tokenEvidence = (p: Protocol) => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

function median(values: number[]): number | null {
  if (!values.length) return null
  const ordered = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}

function summarize(peers: Protocol[]) {
  return {
    count: peers.length,
    median: median(peers.map(p => p.mcap_usd! / p.tvl_usd)),
  }
}

function blend(local: ReturnType<typeof summarize>, anchor: number) {
  // Five peers give equal weight to the category band and the market band.
  // A geometric blend keeps an outlying ratio from dominating a sparse cell.
  const weight = local.count / (local.count + 5)
  const effective = Math.exp(weight * Math.log(local.median ?? anchor)
    + (1 - weight) * Math.log(anchor))
  return { weight, effective }
}

// Hold out each priced token in turn and test the pricing base on its traded
// ratio. This is a cross-sectional diagnostic, never a launch-value backtest.
function pricingDiagnostic(priced: Protocol[]) {
  const flatErrors: number[] = []
  const bandErrors: number[] = []
  for (const target of priced) {
    const rest = priced.filter(peer => peer !== target)
    const market = summarize(rest).median
    if (market === null) continue
    const inCategory = rest.filter(peer => categoryOf(peer) === categoryOf(target))
    const sizeBand = bandOf(target.tvl_usd)
    const sameSize = (peer: Protocol) => bandOf(peer.tvl_usd) === sizeBand
    const flat = summarize(inCategory).median ?? market
    const anchor = summarize(rest.filter(sameSize)).median ?? market
    const adjusted = blend(summarize(inCategory.filter(sameSize)), anchor).effective
    const actual = target.mcap_usd! / target.tvl_usd
    flatErrors.push(Math.abs(Math.log(flat / actual)))
    bandErrors.push(Math.abs(Math.log(adjusted / actual)))
  }
  return { count: flatErrors.length, flat: median(flatErrors), banded: median(bandErrors) }
}

function calibrate(protocols: Protocol[]) {
  const live = protocols.filter(tokenEvidence)
  const priced = live.filter(p => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
  const globalMedian = summarize(priced).median
  if (globalMedian === null) throw new Error('Snapshot has no peers with usable caps and TVL')
  const globalBands = bands.map((_, i) => summarize(priced.filter(p => bandOf(p.tvl_usd) === i)))
  const categories = [...new Set(protocols.map(categoryOf))].sort()
  const groups = categories.map(category => {
    const population = protocols.filter(p => categoryOf(p) === category)
    const peers = priced.filter(p => categoryOf(p) === category)
    const totalTvl = population.reduce((sum, p) => sum + p.tvl_usd, 0)
    const tokenTvl = population.filter(tokenEvidence).reduce((sum, p) => sum + p.tvl_usd, 0)
    const weekly = median(population.flatMap(p => p.change_7d === null ? [] : [p.change_7d]))
    return {
      category, count: population.length, totalTvl, tokenTvl, weekly,
      tokenShare: totalTvl > 0 ? tokenTvl / totalTvl : 0,
      bands: bands.map(({ label }, i) => {
        const local = summarize(peers.filter(p => bandOf(p.tvl_usd) === i))
        const broad = globalBands[i]
        const anchor = broad.median ?? globalMedian
        return { label, local, broad, anchor, ...blend(local, anchor) }
      }),
    }
  })
  return { live, pricedCount: priced.length, groups, diagnostic: pricingDiagnostic(priced) }
}

// Milliseconds per UTC day. The listing date is an observable lower-resolution
// proxy for time tracked without recorded token evidence.
const DAY = 86_400_000

function factors(p: Protocol, group: ReturnType<typeof calibrate>['groups'][number], asOf: string) {
  const price = group.bands[bandOf(p.tvl_usd)]
  const relative = p.change_7d === null || group.weekly === null ? null : p.change_7d - group.weekly
  const delta = relative ?? 0
  // A 10-point underperformer loses 18%; a 10-point outperformer gains 12%.
  // Cap the effect at 0.45–1.75× so a flow spike cannot overwhelm the TVL base.
  const momentum = clamp(1 + delta * (delta < 0 ? 0.018 : 0.012), 0.45, 1.75)
  const listed = p.listed_at === null ? NaN : Date.parse(p.listed_at)
  const ageDays = Number.isFinite(listed) ? Math.max(0, Math.floor((Date.parse(asOf) - listed) / DAY)) : null
  // Start at 0.70× and reach 1.60× after three years (1,095 days).
  // A 180-day log scale rewards early operating history with diminishing returns.
  // Missing listing dates use the neutral multiplier and are explicitly marked.
  const maturity = ageDays === null ? 1 : 0.70
    + 0.90 * Math.log1p(Math.min(ageDays, 1095) / 180) / Math.log1p(1095 / 180)
  // Treat category issuance precedent as a modest valuation adjustment.
  // A ±10% range prevents this proxy from acting like a launch probability.
  const readiness = 0.90 + 0.20 * group.tokenShare
  const base = p.tvl_usd * price.effective
  const raw = base * momentum * maturity * readiness
  return { price, weekly: group.weekly, relative, momentum, ageDays, maturity, readiness,
    tokenShare: group.tokenShare, tokenTvl: group.tokenTvl, totalTvl: group.totalTvl, base, raw }
}

// Each profile specifies an entry action, an observable event or state,
// and an exit. They are category playbooks because the snapshot has no product
// endpoints, supported asset list, account restrictions or reward terms.
const profiles: Record<string, [string, string, string]> = {
  Dexs: ['swap the smallest permitted amount in a liquid pair after quoting both sides', 'record output, price impact and route from the receipt', 'swap the output back once and reconcile both fills'],
  Lending: ['supply a supported asset on the lending market with borrowing disabled', 'compare supplied balance and interest accrual', 'redeem the supplied balance and check available liquidity'],
  'Uncollateralized Lending': ['inspect borrower terms and use a capped deposit only if the pool is open and redeemable', 'record term, default provisions and eligible redemption date', 'request redemption under the documented loan terms'],
  'Risk Curators': ['open the curator’s lowest-minimum vault and check its collateral allocation before depositing', 'compare allocation caps, idle funds and withdrawal queue', 'redeem vault shares through the queue and record the settlement'],
  'Onchain Capital Allocator': ['inspect the allocator mandate and deposit into an open redeemable strategy', 'compare allocation weights and share price against entry', 'redeem strategy shares and record any queue or exit haircut'],
  Yield: ['deposit into an open yield vault after checking its strategy and fees', 'record share conversion and yield accrued after fees', 'withdraw the vault shares to the original asset'],
  'Yield Aggregator': ['deposit into one strategy vault after checking the underlying venues', 'compare underlying exposures and the vault share conversion', 'redeem shares and reconcile net yield after fees'],
  RWA: ['check access and redemption terms, then subscribe at the minimum only if within budget', 'record NAV publication cadence and redemption cutoffs', 'request redemption and check the cash settlement window'],
  CDP: ['run a collateral and liquidation simulation and use a borrow-free collateral position only if supported', 'review the collateral balance and oracle feed', 'withdraw collateral with debt at zero'],
  'Liquid Staking': ['preview mint and redemption quotes before minting a small liquid staking position', 'record the exchange rate, depeg and unstaking delay', 'redeem through the documented unstake route'],
  'Liquid Restaking': ['verify slashable operators and queue terms before entering a small liquid restaking position', 'check operator allocations and withdrawal eligibility', 'queue redemption and confirm settlement'],
  Restaking: ['review the operator and slashing rules, then delegate only if the documented unlock fits', 'record operator exposure and the unbonding clock', 'undelegate and claim after the unlock'],
  'Staking Pool': ['delegate a small amount only if the unbonding terms fit the trial', 'record validator uptime and reward accrual', 'undelegate and reconcile principal and rewards'],
  Bridge: ['quote bridge fees and a return route, then bridge the minimum supported amount', 'verify both chain receipts and destination balance', 'return over a documented route and reconcile both transfers'],
  'Canonical Bridge': ['quote the native bridge and verify the destination token before transferring', 'track message status and any challenge period', 'finalize the documented return and reconcile both receipts'],
  Derivatives: ['use paper trading to enter and close an unleveraged test position if a simulator is available', 'record funding and mark-to-index spread', 'close the simulated position and export fills'],
  'Basis Trading': ['inspect the spot and hedge legs and simulate one funding cycle before any deposit', 'compare basis, funding and collateral buffers', 'simulate both closing legs and reconcile net carry'],
  'Liquidity Manager': ['preview a managed range and enter a small position only if both assets and redemptions are supported', 'check range utilization and inventory drift', 'redeem the position and reconcile both assets'],
  CEX: ['check regional eligibility and inspect a spot order preview without funding an account', 'record published fees, order minimum and withdrawal constraints', 'cancel the order preview and save the fee comparison'],
  'Prediction Market': ['observe a market quote and simulate a capped position after checking its resolution rules', 'compare the simulated fill with market depth and spread', 'record the simulated exit and settlement terms'],
  'Options Vault': ['simulate a vault subscription after checking its option exposure and expiry', 'track premium, strikes and settlement terms', 'simulate vault redemption and reconcile the premium'],
  'Leveraged Farming': ['simulate an unleveraged deposit and compare lending costs and liquidation terms before using the product', 'record funding cost, collateral buffers and exit liquidity', 'discard the simulation and save the exit quote'],
  'Anchor BTC': ['compare mint and redemption quotes and record any custody or reserve disclosures', 'record the price discount and redemption minimum', 'simulate redemption to the native asset and retain the quote'],
  'Decentralized BTC': ['check signer and redemption rules, then preview a mint from the documented source network', 'compare reserve coverage and the burn-to-release path', 'simulate the burn and record the expected release amount'],
  'Crypto Card Issuer': ['check regional access and request an issuance and settlement quote without adding funds', 'record the card fee, funding spread and refund policy', 'archive the fee schedule and cancel any unfinished application'],
  'Governance Incentives': ['inspect an active gauge and compare its vote schedule and participation terms', 'record the vote cutoff and the reward distribution schedule', 'archive a simulated vote and check any real delegation can be revoked'],
  'Stablecoin Wrapper': ['compare wrap and unwrap quotes and preview redemption from the underlying asset', 'record conversion, reserve evidence and redemption limits', 'redeem any trial units and reconcile the returned stablecoin'],
  Payments: ['prepare a small self-payment if the service supports it, after checking settlement fees', 'check settlement status and reconcile the received amount', 'sweep any residual balance to the originating wallet'],
  Insurance: ['request a quote and review covered incidents and exclusions before signing anything', 'record the premium, deductible and claims window', 'archive the quote and let it expire without binding cover'],
}
const fallback: [string, string, string] = [
  'preview the smallest reversible position the product documents',
  'record the quoted terms and compare them against the receipt or preview',
  'close any trial position and confirm the final balance',
]

// Ranges are scenario budgets for one transaction, in USD. The snapshot
// carries no gas quotes. Ethereum gets a larger buffer than rollups and Solana.
function gasBudget(chain: string) {
  if (chain === 'Ethereum') return '$2–$12'
  if (chain === 'Solana') return '$0.02–$0.25'
  if (['Base', 'Arbitrum', 'Optimism', 'Linea', 'Unichain', 'Scroll', 'ZKsync Era', 'Starknet', 'Blast', 'Mantle'].includes(chain)) return '$0.05–$0.70'
  if (chain === 'Bitcoin') return '$1–$10'
  return '$0.10–$3'
}

function farmPlan(p: Protocol, ageDays: number | null) {
  const category = categoryOf(p)
  const [entry, check, exit] = profiles[category] ?? fallback
  const chain = p.chains[0] ?? 'the documented network'
  const gas = gasBudget(chain)
  // 1 ppm of TVL in $5 increments, bounded to keep the pilot small.
  const stake = clamp(5 * Math.round(p.tvl_usd / 5e6), 10, 150)
  // Observe two, three or four weekly cycles as listing history increases.
  const hold = ageDays === null || ageDays < 180 ? 14 : ageDays < 730 ? 21 : 28
  const paper = !Object.hasOwn(profiles, category) || ['CEX', 'Derivatives', 'Basis Trading',
    'Prediction Market', 'Insurance', 'Options Vault', 'Leveraged Farming', 'Anchor BTC',
    'Decentralized BTC', 'Crypto Card Issuer', 'Governance Incentives'].includes(category)
  return [
    `${p.name} on ${chain} · 10 min · $0. Verify the official app, chain, access and product terms. Check for existing token evidence and any published participation criteria.`,
    `Quote the ${category} path on ${chain} · 5 min · $0. Check the minimum, protocol fees and exit terms. ${paper ? 'Keep the exercise read-only or simulated.' : `Use a preview if the minimum exceeds $${stake} or the fees exceed your budget.`}`,
    `Pilot ${p.name} · 10 min · ${paper ? '$0 (simulation)' : `up to $${stake} principal + ${gas} gas per transaction`}. On ${chain}, ${entry}. Save the receipt or quoted result.`,
    `Review ${p.name} · day 7, 10 min · $0. On ${chain}, ${check}. Stop if the observed terms differ materially from the quote.`,
    `Observe ${p.name} for ${hold} days · 5 min weekly · $0 additional. Recheck ${category} terms and record changes, keeping the original pilot size fixed. Treat this as an observation window, with any actual lock governed by product terms.`,
    `Close the ${chain} trial · day ${hold}, 10 min${paper ? '' : ' plus documented settlement'} · ${paper ? '$0' : `${gas} gas per transaction plus quoted exit fees, if used`}. ${paper ? exit[0].toUpperCase() + exit.slice(1) + '.' : `If you entered, ${exit}. For a preview, archive the comparison and leave funds untouched.`}`,
    `Reconcile ${p.name} · 5 min after settlement · ${paper ? '$0' : `$0 to review or ${gas} gas to revoke an unused approval`}. Log net cost and receipts, and check official terms for any announced eligibility.`,
  ]
}

export function buildRadar(snapshot: Snapshot) {
  const { live, pricedCount, groups, diagnostic } = calibrate(snapshot.protocols)
  const groupByCategory = new Map(groups.map(group => [group.category, group]))
  const watchlist = new Set(snapshot.watchlist)
  const candidates = snapshot.protocols.filter(p => p.tvl_usd > 0 && !tokenEvidence(p))
  const scored = candidates.map(p => {
    const model = factors(p, groupByCategory.get(categoryOf(p))!, snapshot.as_of)
    return { ...p, model, implied_value_usd: Math.max(1, Math.round(model.raw)),
      cohort: watchlist.has(p.slug) ? 'watchlist' : 'early' }
  }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug, 'en'))
  const early = scored.filter(p => p.cohort === 'early' && p.tvl_usd < snapshot.floor_usd)
  // The competition brief asks for the best 160 already-scored early candidates.
  const earlySlugs = new Set(early.slice(0, 160).map(p => p.slug))
  const board = scored.filter(p => watchlist.has(p.slug) || earlySlugs.has(p.slug))
    .map((p, i) => ({ ...p, rank: i + 1, farm_steps: farmPlan(p, p.model.ageDays) }))
  return {
    board,
    radar: {
      board, live, groups, pricedCount, diagnostic,
      asOf: snapshot.as_of, floor: snapshot.floor_usd, universe: snapshot.protocols.length,
      watchCount: watchlist.size, earlyCount: earlySlugs.size, earlyPool: early.length,
    },
  }
}

type Board = ReturnType<typeof buildRadar>['board']

export function boardIssue(board: Board, snapshot: Snapshot): string | null {
  const slugs = new Set(board.map(row => row.slug))
  if (slugs.size !== board.length) return 'Repeated protocol'
  if (snapshot.watchlist.some(slug => !slugs.has(slug))) return 'Watchlist coverage is incomplete'
  if (board.length !== snapshot.watchlist.length + 160) return 'Early cohort is incomplete'
  if (board[0].implied_value_usd === board.at(-1)?.implied_value_usd) return 'Ranking is flat'
  for (const [i, row] of board.entries()) {
    const value = row.implied_value_usd
    if (row.rank !== i + 1 || !Number.isSafeInteger(value) || value < 1 || value > 100e12
        || (i > 0 && value > board[i - 1].implied_value_usd)) return `Invalid rank or value for ${row.slug}`
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12
        || row.farm_steps.some(step => step.trim().length < 20 || step.trim().length > 600)) {
      return `Invalid farm plan for ${row.slug}`
    }
  }
  return null
}

export function dataScript(radar: ReturnType<typeof buildRadar>['radar']): string {
  return `globalThis.TOKEN_RADAR = ${JSON.stringify(radar)};\n`
}
