import type { Protocol } from './model.ts'

// Each route gives a product action, a receipt or state to inspect, and an unwind.
type Route = [action: string, check: string, exit: string]
const routes: Record<string, Route> = {
  Dexs: ['Quote a stable-to-stable swap and its reverse at the same size', 'Compare minimum received, route and price impact with the preview', 'Reverse the swap only inside the round-trip loss budget'],
  Lending: ['Preview an unborrowed stablecoin supply position', 'Check reserve utilization, available cash and supplied balance', 'Redeem the supply position with debt at zero'],
  'Uncollateralized Lending': ['Model a subscription using the borrower terms and junior-loss waterfall', 'Locate the next redemption date and borrower default clause', 'Record the repayment schedule and expected redemption proceeds'],
  'Risk Curators': ['Preview shares in a curated vault with open withdrawals', 'Compare idle liquidity, collateral caps and the largest delegated market', 'Redeem shares and record any amount left pending'],
  'Onchain Capital Allocator': ['Preview entry into an open allocation strategy', 'Record the allocation mandate, biggest venue exposure and share NAV', 'Quote redemption and verify the queue clear date'],
  Yield: ['Preview a single-asset vault deposit and share mint', 'Compare net yield, share price and withdrawal fee with the entry quote', 'Redeem into the original asset and reconcile shares burned'],
  'Yield Aggregator': ['Preview a single-asset deposit and map every underlying strategy', 'Check net yield against the underlying venue after the aggregator fee', 'Verify the exit quote in base units and any strategy withdrawal delay'],
  RWA: ['Read the issuer eligibility and preview the minimum subscription', 'Record the last published NAV, dealing cutoff and settlement asset', 'Document the next redemption window and any transfer restrictions'],
  CDP: ['Simulate adding collateral with no new debt', 'Compare the collateral oracle quote with the exit quote', 'Remove simulated collateral and verify that debt stays zero'],
  'CDP Manager': ['Build a dry run for adding collateral to an existing vault', 'Inspect the transaction for extra debt, delegated permissions and liquidation distance', 'Drop the unsigned batch and log the collateral withdrawal path'],
  'Collateral Management': ['Simulate a collateral deposit and release with zero new debt', 'Inspect accepted collateral, loan-to-value and permission scope', 'Verify a collateral release without outstanding debt'],
  'Collateral Markets': ['Preview supplying collateral to the least complex isolated market', 'Check collateral factor, reserve cash and oracle update time', 'Verify the redemption capacity for the original asset'],
  'Liquid Staking': ['Preview a small stake and compare the two unstake routes', 'Track receipt-token exchange rate and the native underlying discount', 'Use the documented unstake or quote the secondary exit inside budget'],
  'Liquid Restaking': ['Preview deposit into a disclosed operator set', 'Record slashing exposure, share rate and withdrawal delay', 'Record the unbond and claim sequence before any commitment'],
  Restaking: ['Simulate delegation to one named operator', 'Check operator obligations, slashing conditions and opt-out delays', 'Verify undelegation and post-unlock claim are both supported'],
  'Staking Pool': ['Preview a delegation and locate the unbonding terms', 'Record validator commission, uptime and reward units', 'Verify when unstaked principal and rewards can be claimed'],
  Bridge: ['Quote a bridge transfer and a return using the same asset', 'Identify both network fees, the destination token and finality delay', 'Trace the return route and claim call without broadcasting'],
  'Canonical Bridge': ['Preview the canonical deposit and match source and destination token addresses', 'Check destination message status and any fraud-proof window', 'Identify the prove and finalize calls required by the reverse route'],
  'Cross Chain Bridge': ['Preview one transfer and compare the solver quote with the canonical route', 'Record cancellation deadline, minimum received and recovery procedure', 'Confirm return liquidity and the refund path for an expired quote'],
  Derivatives: ['Paper-trade entry and closure of an unlevered position', 'Record mark-to-index spread, funding and close liquidity', 'Close the paper position and calculate carry and round-trip fees'],
  'Interest Rate Derivatives': ['Simulate a fixed-versus-floating rate position through maturity', 'Compare funding leg, settlement index and margin requirements', 'Calculate break-even rates for closing early and holding to expiry'],
  'Basis Trading': ['Simulate matched spot and short exposure without borrowing', 'Record basis, funding direction and hedge drift', 'Close both paper legs and reconcile carry net of execution fees'],
  'Liquidity Manager': ['Preview one managed range using its actual token weights', 'Check out-of-range exposure and asset drift under a price move', 'Quote redemption into both assets and compare with holding'],
  CEX: ['Open an unsigned spot quote if regional access permits', 'Record minimum order, withdrawal network and quoted fee', 'Cancel the quote and tally the simulated round-trip cost'],
  'Prediction Market': ['Paper-trade a contract with an explicit resolution source and date', 'Record bid-ask spread, max loss and void rules', 'Compare unwinding into the bid with holding through resolution'],
  Options: ['Quote a defined-loss long option without signing', 'Record strike, implied volatility, expiry and bid depth', 'Compare close proceeds against the premium and exercise cost'],
  'Options Vault': ['Preview a subscription through one complete option epoch', 'Identify written strikes, max collateral draw and settlement asset', 'Locate the first redemption window after expiry'],
  'Leveraged Farming': ['Simulate the unlevered route and a stressed unwind', 'Record borrow APR, liquidation trigger and unwind impact', 'Reconcile both collateral and repayment legs in the simulation'],
  'Anchor BTC': ['Compare a mint quote with the native BTC release quote', 'Record custodian, reserves, confirmations and redemption dust limit', 'Quote release to a native BTC address and log the total fee'],
  'Decentralized BTC': ['Preview a BTC mint using a documented signer or proof route', 'Check signer threshold, reserves and destination asset identity', 'Simulate the burn and record the minimum native BTC release'],
  'Restaked BTC': ['Read the staking contract and preview a non-broadcast delegation', 'Check who can slash and whether the timelock is final', 'Verify the release script and calculate the earliest spend height'],
  'Crypto Card Issuer': ['Check eligibility and preview a card purchase in base and billing currencies', 'Record issuance fee, currency spread and dispute terms', 'Close the preview and document any refund or closure minimum'],
  'Governance Incentives': ['Preview a gauge vote and identify the full voting epoch', 'Check delegation scope and distribution claim conditions', 'Discard the vote and locate the delegation revocation path'],
  'Stablecoin Wrapper': ['Preview wrap and unwrap with the same underlying stablecoin', 'Record conversion rate, reserve evidence and redemption cap', 'Quote return to the original asset in base units'],
  'Stablecoin Issuer': ['Preview mint and redemption with one supported reserve asset', 'Check reserve disclosure date, minimum and redemption haircut', 'Quote return to the original reserve asset without assuming par'],
  'Algo-Stables': ['Simulate mint and redemption during a price dislocation', 'Check the collateral mix and where losses land if the peg breaks', 'Compare contract redemption with the secondary bid after fees'],
  'Dual-Token Stablecoin': ['Quote mint and redemption for both token legs', 'Track how the paired token absorbs a reserve shortfall', 'Stress a redemption and record any value left in the secondary token'],
  Payments: ['Preview an invoice and a self-payment without broadcasting', 'Compare sender debit with recipient credit and refund fees', 'Cancel the invoice and document the duplicate-payment path'],
  Insurance: ['Request an unsigned coverage quote on a supported policy', 'Record exclusions, deductible and the last date to file a claim', 'Let the quote expire and note the evidence needed for a claim'],
  CeDeFi: ['Preview a deposit and map each off-chain custody dependency', 'Check published reserves, custodian terms and redemption windows', 'Record the documented withdrawal and settlement path'],
  Chain: ['Simulate a native transfer on a documented test environment', 'Inspect fee asset, explorer receipt and finality assumptions', 'Verify the equivalent mainnet withdrawal or return route without signing'],
  Indexes: ['Preview buying an index share and inspect its basket', 'Compare quoted NAV with underlying weights and rebalance fees', 'Quote redemption and compare the proceeds with selling one share'],
  Farm: ['Preview depositing the smallest valid LP position', 'Check pool share, reward contract and pending withdrawal terms', 'Simulate unstaking and redeeming both LP assets in sequence'],
  Launchpad: ['Read an open sale’s eligibility and preview its smallest allocation', 'Record vesting schedule, refund terms and whether claims are transferable', 'Discard the unsigned subscription and document any refund deadlines'],
  'NFT Marketplace': ['Preview a bid on a liquid collection without signing', 'Compare bid depth, royalties and operator approvals', 'Discard the bid before it becomes fillable'],
  'OTC Marketplace': ['Request an indicative two-sided quote without signing a trade', 'Record quote expiry, counterparty settlement and any escrow step', 'Let the quote expire and confirm the cancel window'],
  Privacy: ['Review the product on a documented test environment with test funds', 'Check supported assets, fees and documented compliance terms', 'Discard the preview and verify the standard refund or withdrawal flow'],
  'Reserve Currency': ['Preview redemption or quote open-market sale against reserve NAV', 'Compare reserve assets with the reported circulating liabilities', 'Record exit slippage and any redemption restrictions'],
  Synthetics: ['Paper-trade a synthetic exposure and its reverse', 'Compare oracle price, executable quote and collateral support', 'Close in simulation and record settlement fees'],
  'Token Locker': ['Simulate a short lock on the documented test environment', 'Verify beneficiary, unlock block and early-release rules', 'Inspect the unlock and claim calls without committing funds'],
  'AI Agents': ['Preview the smallest documented service request with no funded delegation', 'Record any spending permission, per-call fee and task receipt format', 'Close the preview and locate revocation for any delegated permission'],
  'Decentralized AI': ['Preview one documented inference request on a test environment', 'Record price unit, result verification and credit expiry', 'Cancel unused credit in the preview and record refund eligibility'],
  DOR: ['Preview a request to one documented oracle or data provider', 'Check data freshness, source attribution and update costs', 'Discard the unsigned request and record stale-data behavior'],
}

const reversible = new Set(['Dexs', 'Lending', 'Risk Curators', 'Yield', 'Liquid Staking'])
const assetPilot = new Set(['Dexs', 'Lending', 'Risk Curators', 'Yield'])

export function farmPlan(p: Protocol): string[] {
  const category = p.category ?? 'Uncategorized'
  const [action, check, exit] = routes[category] ?? [
    'Locate the smallest documented reversible product action and simulate it',
    'Compare published fees, settlement timing and simulated state changes',
    'Archive the unwind quote and close the unsigned preview',
  ]
  const chain = p.chains[0] ?? 'the documented network'
  const pilot = reversible.has(category) && p.chains.length > 0
  const gas = chain === 'Ethereum' ? '$12' : chain === 'Bitcoin' ? '$10' : '$3'
  const principal = assetPilot.has(category) ? '$25' : '$15'
  const terms = pilot
    ? `Use at most ${principal} principal and ${gas} total quoted fees across entry, exit and any revocation. Preview only if costs, restrictions or exit liquidity exceed the limits.`
    : 'Use an unsigned preview or a paper ledger with $0 committed.'
  return [
    `Scope · 8 min · $0. Verify ${p.name}’s official product, contract and access terms on ${chain}. Check for a token or documented participation program before using the app.`,
    `Quote · 6 min · $0. ${action}. Record an entry quote, expiry and expected exit. ${terms}`,
    pilot
      ? `Pilot · 8 min · up to ${principal} plus the ${gas} fee budget. Enter only if unwind can be quoted within 14 days and adverse price impact is at most 1%. Save the quote and transaction receipt.`
      : 'Record · 8 min · $0. Save the unsigned request or paper fill, the output asset and the expected receipt. Skip the trial if the product path or terms cannot be verified.',
    `Inspect · day 1 · 5 min · $0. ${check}. If it disagrees with the entry terms, stop new activity and review the unwind immediately.`,
    'Recheck · day 7 · 5 min · $0. Refresh the exit quote and save the comparison. Start the unwind early if access terms change or expected exit proceeds drop by 2% from the first quote.',
    `Exit · by day 14 · 8 min · ${pilot ? 'within the remaining fee budget' : '$0 in preview'}. ${exit}. Log settlement time separately from the review window.`,
    `Reconcile · 5 min · $0 to review${pilot ? ', any revocation within the fee cap' : ''}. Log net fees, balance and any pending receipt for ${p.name}. Record eligibility only if the product publishes it.`,
  ]
}
