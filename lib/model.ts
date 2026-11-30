import { farmPlan } from './farm.ts'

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

export interface Snapshot {
  as_of: string
  floor_usd: number
  protocols: Protocol[]
  watchlist: string[]
}

export function parseSnapshot(source: string): Snapshot {
  const data: Snapshot = JSON.parse(source)
  if (!Array.isArray(data.protocols) || !Array.isArray(data.watchlist)
      || !Number.isFinite(Date.parse(data.as_of)) || !(data.floor_usd > 0)) {
    throw new Error('Invalid snapshot')
  }
  return data
}

export const categoryOf = (p: Protocol) => p.category ?? 'Uncategorized'
const hasToken = (p: Protocol) => p.mcap_usd != null || Boolean(p.gecko_id || p.symbol)
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x))
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = (sorted.length - 1) / 2
  return sorted.length ? (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2 : null
}

// Fixed, shared assumptions. A 10× difference in TVL implies roughly 2.5× cap
// before adjustments. Every cap is projected to the subject's size continuously.
export const assumptions = { elasticity: 0.4, bandwidth: 6, categoryWeight: 7, flow: 0.005, age: 0.3 }
const bands = [
  { label: '< $20M', max: 20e6 },
  { label: '$20M–<$100M', max: 100e6 },
  { label: '$100M–<$500M', max: 500e6 },
  { label: '≥ $500M', max: Infinity },
]
const bandOf = (tvl: number) => bands.findIndex(band => tvl < band.max)

function inputs(p: Protocol, date: number) {
  const listed = p.listed_at ? Date.parse(p.listed_at) : NaN
  const ageDays = Number.isFinite(listed) ? Math.max(0, Math.floor((date - listed) / 86_400_000)) : null
  const momentum = Math.exp(assumptions.flow * clamp(p.change_7d ?? 0, -20, 20))
  const maturity = Math.exp(assumptions.age * ((ageDays === null ? 1 : Math.min(2, Math.log1p(ageDays / 365))) - 1))
  return { ageDays, momentum, maturity }
}

function prepare(p: Protocol, date: number) {
  const factors = inputs(p, date)
  return { p, factors, category: categoryOf(p), size: Math.log(p.tvl_usd), adjustment: factors.momentum * factors.maturity }
}

type Priced = ReturnType<typeof prepare> & { cap: number }

function estimate(target: ReturnType<typeof prepare>, peers: Priced[]) {
  let localCount = 0
  let localWeight = 0
  let totalWeight = 0
  const votes = peers.map(peer => {
    const same = peer.category === target.category
    const distance = target.size - peer.size
    const weight = Math.exp(-Math.abs(distance) / assumptions.bandwidth) * (same ? assumptions.categoryWeight : 1)
    totalWeight += weight
    if (same) {
      localCount++
      localWeight += weight
    }
    return { peer, weight, logCap: Math.log(peer.cap / peer.adjustment) + assumptions.elasticity * distance }
  }).sort((a, b) => a.logCap - b.logCap)
  let passed = 0
  const pivot = votes.find(vote => (passed += vote.weight) >= totalWeight / 2)!
  const base = Math.exp(pivot.logCap)
  return {
    ...target.factors, base, readiness: 1, peerMultiple: base / target.p.tvl_usd,
    multiplier: target.adjustment, value: base * target.adjustment,
    peerCount: peers.length, localCount, localWeight: localWeight / totalWeight,
    pivot: pivot.peer.p.slug,
  }
}

function errors(records: number[]) {
  return {
    count: records.length,
    medianLog: median(records.map(Math.abs)),
    medianPct: median(records.map(error => Math.abs(Math.expm1(error)))),
    meanLog: records.reduce((sum, error) => sum + Math.abs(error), 0) / records.length,
  }
}

function summarize(peers: Priced[]) {
  return median(peers.map(peer => peer.cap / peer.p.tvl_usd))
}

function pricingDiagnostic(priced: Priced[], tokenShares: Map<string, number>) {
  const folds = priced.map(target => {
    const rest = priced.filter(peer => peer !== target)
    const local = rest.filter(peer => peer.category === target.category)
    const band = bandOf(target.p.tvl_usd)
    const sameBand = (peer: Priced) => bandOf(peer.p.tvl_usd) === band
    const market = summarize(rest)!
    const flat = summarize(local) ?? market
    const anchor = summarize(rest.filter(sameBand)) ?? market
    const cell = local.filter(sameBand)
    const weight = cell.length / (cell.length + 5)
    const old = Math.exp(weight * Math.log(summarize(cell) ?? anchor) + (1 - weight) * Math.log(anchor))
    const model = estimate(target, rest)
    const error = Math.log(model.value / target.cap)
    return { band, error, flat: Math.log(flat * target.p.tvl_usd / target.cap),
      banded: Math.log(old * target.p.tvl_usd / target.cap),
      readiness: error + Math.log(0.9 + 0.2 * (tokenShares.get(target.category) ?? 0)) }
  })
  const all = folds.map(fold => fold.error)
  const ordered = all.map(Math.abs).sort((a, b) => a - b)
  const ageGroups = [
    { label: 'Under 730 days', includes: (age: number | null) => age !== null && age < 730 },
    { label: '730 days or more', includes: (age: number | null) => age !== null && age >= 730 },
    { label: 'Missing listing date', includes: (age: number | null) => age === null },
  ]
  return {
    model: errors(all), flat: errors(folds.map(fold => fold.flat)), banded: errors(folds.map(fold => fold.banded)),
    readiness: errors(folds.map(fold => fold.readiness)),
    byBand: bands.map(({ label }, i) => {
      const set = folds.filter(fold => fold.band === i)
      return { label, ...errors(set.map(fold => fold.error)), old: errors(set.map(fold => fold.banded)).medianLog }
    }),
    byAge: ageGroups.map(({ label, includes }) => ({
      label, ...errors(folds.filter((_, i) => includes(priced[i].factors.ageDays)).map(fold => fold.error)),
    })),
    spread: Math.exp(ordered[Math.ceil(0.8 * ordered.length) - 1]),
  }
}

export function buildRadar(snapshot: Snapshot) {
  const { protocols, as_of, floor_usd } = snapshot
  const date = Date.parse(as_of)
  const watchlist = new Set(snapshot.watchlist)
  const live = protocols.filter(hasToken).sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || compare(a.slug, b.slug))
  const priced = live.filter(p => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0)
    .map(p => ({ ...prepare(p, date), cap: p.mcap_usd! }))
  if (priced.length < 2) throw new Error('At least two priced peers are needed')
  const groups = [...new Set(protocols.map(categoryOf))].sort(compare).map(category => {
    const population = protocols.filter(p => categoryOf(p) === category)
    const tvl = population.reduce((sum, p) => sum + p.tvl_usd, 0)
    const tokenTvl = population.filter(hasToken).reduce((sum, p) => sum + p.tvl_usd, 0)
    const peers = priced.filter(peer => peer.category === category)
    return { category, total: population.length, count: peers.length, median: summarize(peers),
      tokenShare: tvl > 0 ? tokenTvl / tvl : 0 }
  })
  const tokenShares = new Map(groups.map(group => [group.category, group.tokenShare]))
  const diagnostic = pricingDiagnostic(priced, tokenShares)
  const ranked = protocols.filter(p => p.tvl_usd > 0 && !hasToken(p)
      && (watchlist.has(p.slug) || p.tvl_usd < floor_usd))
    .map(p => {
      const model = estimate(prepare(p, date), priced)
      return { ...p, category: categoryOf(p), model, tokenShare: tokenShares.get(categoryOf(p)),
        cohort: watchlist.has(p.slug) ? 'watchlist' : 'early', implied_value_usd: Math.max(1, Math.round(model.value)) }
    }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || compare(a.slug, b.slug))
  const early = ranked.filter(p => p.cohort === 'early')
  const selectedEarly = new Set(early.slice(0, 160).map(p => p.slug))
  const board = ranked.filter(p => watchlist.has(p.slug) || selectedEarly.has(p.slug))
    .map((p, i) => ({ ...p, rank: i + 1, farm_steps: farmPlan(p) }))
  return { board, live, pricedCount: priced.length, groups, diagnostic, asOf: as_of, floor: floor_usd,
    universe: protocols.length, watchCount: watchlist.size, earlyPool: early.length, assumptions }
}

export function boardIssue(board: ReturnType<typeof buildRadar>['board'], snapshot: Snapshot) {
  const watch = new Set(snapshot.watchlist)
  const slugs = new Set(board.map(row => row.slug))
  if (board.length !== 200 || slugs.size !== 200 || watch.size !== 40
      || [...watch].some(slug => !slugs.has(slug))) return 'Expected 40 watchlist and 160 unique early rows'
  for (const [i, row] of board.entries()) {
    if (row.rank !== i + 1 || !Number.isSafeInteger(row.implied_value_usd)
        || row.implied_value_usd < 1 || row.implied_value_usd > 1e14
        || (i > 0 && row.implied_value_usd >= board[i - 1].implied_value_usd)) return `Invalid ranking at ${row.slug}`
    if (hasToken(row) || (!watch.has(row.slug) && row.tvl_usd >= snapshot.floor_usd)) return `Invalid cohort at ${row.slug}`
    if (row.farm_steps.length !== 7 || row.farm_steps.some(step => !/^.{20,600}$/u.test(step.trim()))) {
      return `Invalid farm plan at ${row.slug}`
    }
  }
  return null
}
