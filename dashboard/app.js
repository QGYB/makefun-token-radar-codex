const root = document.querySelector('#content')
const data = globalThis.TOKEN_RADAR
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const short = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 })
const money = value => value == null ? '—' : usd.format(value)
const compact = value => value == null ? '—' : short.format(value)
const times = (value, digits = 2) => value == null ? '—' : value.toFixed(digits) + '×'
const signed = (value, unit = '%') => value == null ? '—' : (value > 0 ? '+' : '') + value.toFixed(2) + unit
const age = days => days == null ? 'Unreported' : days < 365 ? days + ' d' : (days / 365).toFixed(1) + ' y'
const category = row => row.category ?? 'Uncategorized'
const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const route = values => '#' + new URLSearchParams(values).toString()
const params = () => new URLSearchParams(location.hash.slice(1))
const sortDefault = { board: 'rank', live: 'mcap' }
let list

function options(values, defaultLabel, selected) {
  return '<option value="">' + defaultLabel + '</option>' + values.map(value =>
    `<option${value === selected ? ' selected' : ''}>${esc(value)}</option>`).join('')
}

function hero() {
  const market = data.groups[0].bands
  const max = Math.max(...market.map(band => band.anchor))
  return `<section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">DefiLlama snapshot · radar-3</span>
      <h1>Token launch radar</h1>
      <p>Protocols with no recorded token, ranked by what a token could be worth if their snapshot fundamentals held.</p>
      <div class="stats">
        <span><strong>${data.watchCount}</strong> watchlist</span>
        <span><strong>${data.earlyCount}</strong> early picks / ${data.earlyPool} candidates</span>
        <span><strong>${data.universe}</strong> protocols scanned</span>
      </div>
    </div>
    <figure class="chart">
      <figcaption>Live peer prices by TVL</figcaption>
      ${market.map(band => `<div class="bar-row"><span>${esc(band.label)}</span><span class="bar-track" aria-hidden="true"><i style="width:${100 * band.anchor / max}%"></i></span><strong>${times(band.anchor)}</strong></div>`).join('')}
      <p>Median market cap / TVL · ${data.pricedCount} priced peers</p>
    </figure>
  </section>`
}

const boardColumns = [
  ['rank', 'Rank', row => row.rank, true],
  ['name', 'Protocol', row => row.name],
  ['category', 'Category', category],
  ['cohort', 'Cohort', row => row.cohort],
  ['tvl', 'TVL', row => row.tvl_usd, true],
  ['growth', '7d TVL', row => row.change_7d, true],
  ['relative', 'vs. peers', row => row.model.relative, true],
  ['age', 'Tracked', row => row.model.ageDays, true],
  ['value', 'Implied value', row => row.implied_value_usd, true],
]
const liveColumns = [
  ['name', 'Protocol', row => row.name],
  ['category', 'Category', category],
  ['symbol', 'Ticker', row => row.symbol],
  ['tvl', 'TVL', row => row.tvl_usd, true],
  ['growth', '7d TVL', row => row.change_7d, true],
  ['mcap', 'Recorded cap', row => row.mcap_usd, true],
  ['ratio', 'Cap / TVL', row => row.mcap_usd > 0 && row.tvl_usd > 0 ? row.mcap_usd / row.tvl_usd : null, true],
]

function growthCell(value, unit) {
  const tone = value > 0 ? 'positive' : value < 0 ? 'negative' : 'quiet'
  return `<td class="num ${tone}">${signed(value, unit)}</td>`
}

function boardRow(row, back) {
  const detail = route({ view: 'detail', slug: row.slug, back })
  return `<tr>
    <td class="num quiet">${row.rank}</td>
    <td><a class="protocol" href="${esc(detail)}">${esc(row.name)}</a></td>
    <td class="quiet">${esc(category(row))}</td>
    <td><span class="tag ${row.cohort}">${row.cohort === 'early' ? 'Early' : 'Watchlist'}</span></td>
    <td class="num">${compact(row.tvl_usd)}</td>
    ${growthCell(row.change_7d)}${growthCell(row.model.relative, ' pp')}
    <td class="num quiet">${age(row.model.ageDays)}</td>
    <td class="num lead" title="${money(row.implied_value_usd)}">${compact(row.implied_value_usd)}</td>
  </tr>`
}

function liveRow(row) {
  return `<tr><td class="protocol">${esc(row.name)}</td><td>${esc(category(row))}</td><td>${esc(row.symbol ?? '—')}</td>
    <td class="num">${compact(row.tvl_usd)}</td>${growthCell(row.change_7d)}
    <td class="num lead">${money(row.mcap_usd)}</td><td class="num">${times(liveColumns.at(-1)[2](row))}</td></tr>`
}

function renderList(view, state) {
  const live = view === 'live'
  const rows = live ? data.live : data.board
  const categories = [...new Set(rows.map(category))].sort()
  const chains = [...new Set(rows.flatMap(row => row.chains))].sort()
  list = { view, rows, columns: live ? liveColumns : boardColumns }
  root.innerHTML = `${live ? `<section class="page-head"><span class="eyebrow">Observed market</span>
    <h1>Live tokens</h1><p>${data.live.length} protocols with recorded token evidence. Market caps are observed snapshot values where reported.</p></section>` : hero()}
    <section class="panel" aria-labelledby="list-title">
      <div class="panel-head"><h2 id="list-title">${live ? 'Token evidence' : 'Ranked board'}</h2><span id="result-count" role="status"></span></div>
      <form id="filters" class="filters" aria-label="Filter protocols">
        <label>Search<input name="q" type="search" placeholder="Protocol name or slug" value="${esc(state.get('q') ?? '')}"></label>
        <label>Category<select name="category">${options(categories, 'All categories', state.get('category'))}</select></label>
        <label>Chain<select name="chain">${options(chains, 'All chains', state.get('chain'))}</select></label>
        ${live ? '' : `<label>Cohort<select name="cohort"><option value="">All cohorts</option>
          <option value="watchlist"${state.get('cohort') === 'watchlist' ? ' selected' : ''}>Watchlist</option>
          <option value="early"${state.get('cohort') === 'early' ? ' selected' : ''}>Early</option></select></label>`}
        <label>Minimum TVL ($M)<input name="min" type="number" min="0" step="any" placeholder="Any" value="${esc(state.get('min') ?? '')}"></label>
        <a class="button" href="${route({ view })}">Reset</a>
      </form>
      <div class="table-scroll"><table aria-labelledby="list-title"><thead id="table-head"></thead><tbody id="table-body"></tbody></table></div>
    </section>`
  const form = document.querySelector('#filters')
  form.addEventListener('submit', event => event.preventDefault())
  form.addEventListener('input', () => {
    const next = params()
    next.set('view', view)
    for (const [key, value] of new FormData(form)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    replaceList(next)
  })
  document.querySelector('#table-head').addEventListener('click', event => {
    const key = event.target.closest('button')?.dataset.key
    if (!key) return
    const next = params()
    const column = list.columns.find(item => item[0] === key)
    const current = sortState(next)
    const direction = current.key === key ? (current.desc ? 'asc' : 'desc') : column[3] && key !== 'rank' ? 'desc' : 'asc'
    next.set('view', view)
    next.set('sort', key)
    next.set('dir', direction)
    replaceList(next)
    document.querySelector(`button[data-key="${key}"]`)?.focus()
  })
  populate(state)
}

function replaceList(state) {
  history.replaceState(null, '', route(state))
  populate(state)
}

function sortState(state) {
  const key = list.columns.some(column => column[0] === state.get('sort')) ? state.get('sort') : sortDefault[list.view]
  return { key, desc: state.get('dir') ? state.get('dir') === 'desc' : key === 'mcap' }
}

function populate(state) {
  const { view, rows, columns } = list
  const { key, desc } = sortState(state)
  const q = (state.get('q') ?? '').trim().toLowerCase()
  const minimum = Math.max(0, Number(state.get('min')) || 0) * 1e6
  const chosen = rows.filter(row =>
    (!q || `${row.name} ${row.slug} ${row.symbol ?? ''}`.toLowerCase().includes(q))
    && (!state.get('category') || category(row) === state.get('category'))
    && (!state.get('chain') || row.chains.includes(state.get('chain')))
    && (view === 'live' || !state.get('cohort') || row.cohort === state.get('cohort'))
    && row.tvl_usd >= minimum)
  const accessor = columns.find(column => column[0] === key)[2]
  chosen.sort((a, b) => {
    const x = accessor(a)
    const y = accessor(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null) || a.slug.localeCompare(b.slug)
    const order = typeof x === 'number' ? x - y : String(x).localeCompare(String(y))
    return (desc ? -order : order) || a.slug.localeCompare(b.slug)
  })
  document.querySelector('#result-count').textContent = `${chosen.length} of ${rows.length} protocols`
  document.querySelector('#table-head').innerHTML = '<tr>' + columns.map(([id, title, , numeric]) =>
    `<th scope="col"${id === key ? ` aria-sort="${desc ? 'descending' : 'ascending'}"` : ''}${numeric ? ' class="num"' : ''}><button type="button" data-key="${id}">${title}${id === key ? ` <span aria-hidden="true">${desc ? '↓' : '↑'}</span>` : ''}</button></th>`).join('') + '</tr>'
  const returnState = route(state).slice(1)
  document.querySelector('#table-body').innerHTML = chosen.length
    ? chosen.map(row => view === 'live' ? liveRow(row) : boardRow(row, returnState)).join('')
    : `<tr><td colspan="${columns.length}" class="empty">No matching protocols. Change a filter or reset the board.</td></tr>`
}

function factor(label, value, note) {
  return `<div class="factor"><dt>${label}</dt><dd class="factor-value">${value}</dd><dd class="factor-note">${note}</dd></div>`
}

function renderDetail(state) {
  const row = data.board.find(item => item.slug === state.get('slug'))
  if (!row) {
    root.innerHTML = '<section class="page-head"><h1>Protocol unavailable</h1><a class="crumb" href="#view=board">Open ranked board</a></section>'
    return
  }
  const m = row.model
  const back = new URLSearchParams(state.get('back') ?? '')
  back.set('view', 'board')
  const percent = value => (100 * value).toFixed(1) + '%'
  root.innerHTML = `<section class="page-head">
    <a class="crumb" href="${esc(route(back))}">Ranked board / Protocol detail</a>
    <div class="detail-title">
      <div><span class="eyebrow">Rank ${row.rank} · ${row.cohort} · No token recorded</span>
      <h1>${esc(row.name)}</h1><p>${esc(category(row))} · ${esc(row.chains.join(', ') || 'Chain unreported')}</p></div>
      <div class="value-block"><strong>${compact(row.implied_value_usd)}</strong><span>Conditional implied value</span></div>
    </div>
  </section>
  <div class="detail-grid">
    <section class="panel" aria-labelledby="breakdown-title">
      <div class="panel-head"><h2 id="breakdown-title">Valuation breakdown</h2><span>radar-3</span></div>
      <dl class="factors">
        ${factor('Snapshot TVL', money(row.tvl_usd), 'DefiLlama liquidity as of ' + esc(data.asOf))}
        ${factor('Size-adjusted peer price', times(m.price.effective, 5), `${esc(m.price.label)} · Category median ${times(m.price.local.median, 4)} (n=${m.price.local.count}) · Market anchor ${times(m.price.anchor, 4)} (band n=${m.price.broad.count}) · Category weight ${percent(m.price.weight)}`)}
        ${factor('Relative momentum', times(m.momentum, 5), `7d TVL ${signed(row.change_7d)} · Category median ${signed(m.weekly)} · Difference ${signed(m.relative, ' pp')}${m.relative == null ? ' · Neutral fallback' : ''}`)}
        ${factor('Listing maturity', times(m.maturity, 5), m.ageDays == null ? 'Listing date unreported · neutral factor' : `${m.ageDays.toLocaleString('en-US')} days since first tracked · ${esc(row.listed_at)}`)}
        ${factor('Launch readiness', times(m.readiness, 5), `${percent(m.tokenShare)} of category TVL has recorded token evidence · ${compact(m.tokenTvl)} / ${compact(m.totalTvl)}`)}
      </dl>
      <div class="equation">
        <div>${money(row.tvl_usd)} × ${m.price.effective.toFixed(7)} ≈ ${money(m.base)} base</div>
        <div>${money(m.base)} × ${m.momentum.toFixed(5)} × ${m.maturity.toFixed(5)} × ${m.readiness.toFixed(5)} ≈ <strong>${money(row.implied_value_usd)}</strong></div>
        <p>Display factors rounded · result uses full precision</p>
        <details class="audit"><summary>Inspect full-precision calculation</summary><p>
          ${row.tvl_usd} × ${m.price.effective} × ${m.momentum} × ${m.maturity} × ${m.readiness}<br>
          Unrounded: ${m.raw}<br>Board value: ${money(row.implied_value_usd)}
        </p></details>
      </div>
    </section>
    <section class="panel" aria-labelledby="plan-title">
      <div class="panel-head"><h2 id="plan-title">Farm plan</h2><span>${row.farm_steps.length} steps</span></div>
      <p class="plan-note">Illustrative budgets · verify current terms, availability and fees before signing.</p>
      <ol class="steps">${row.farm_steps.map(step => {
        const parts = step.split(' · ')
        const rest = parts.pop()
        const time = parts.pop()
        const separator = rest.indexOf('. ')
        return `<li><div><div class="step-title">${esc(parts.join(' · '))}</div>
          <div class="step-meta">${esc(time)} · ${esc(rest.slice(0, separator))}</div><p>${esc(rest.slice(separator + 2))}</p></div></li>`
      }).join('')}</ol>
    </section>
  </div>`
}

// The board and this UI consume the same serialized calculations. Keep these
// method notes aligned with the scoring function in lib/model.ts.
function renderModel(state) {
  const test = data.diagnostic
  root.innerHTML = `<section class="page-head"><span class="eyebrow">Valuation methodology</span>
    <h1>How the radar works</h1><p>Conditional value = TVL × peer price × relative momentum × listing maturity × readiness, rounded to whole dollars.</p></section>
    <div class="method-grid">
      <article class="panel"><h2>Peer price</h2><p>Median live cap / TVL in the same category and TVL band, geometrically blended with the same-size market median. Category weight is n / (n + 5). An empty market band uses the all-size market median.</p></article>
      <article class="panel"><h2>Relative momentum</h2><p>Subtract the median weekly TVL change in the category from the protocol’s change. Each point below the median cuts the factor by 0.018. Each point above adds 0.012. Clamp to 0.45–1.75×. Missing change gives 1×.</p></article>
      <article class="panel"><h2>Listing maturity</h2><p>Days since first tracked proxy for operating history. The factor is 0.70 + 0.90 × ln(1 + min(days, 1095) / 180) / ln(1 + 1095 / 180). Missing dates use 1×.</p></article>
      <article class="panel"><h2>Launch readiness</h2><p>0.90 + 0.20 × the share of category TVL with recorded token evidence. This is a bounded valuation adjustment for issuance precedent. The result describes value conditional on issuance.</p></article>
    </div>
    ${test.count ? `<p class="validation"><strong>Peer pricing check</strong> · Leave-one-out median absolute log error across ${test.count} live peers:
      <strong>${test.banded.toFixed(2)}</strong> size-aware vs. <strong>${test.flat.toFixed(2)}</strong> flat category baseline. This tests peer pricing on observed caps.</p>` : ''}
    <section class="panel" aria-labelledby="peer-title">
      <div class="panel-head"><h2 id="peer-title">Peer multiples</h2><span>${data.pricedCount} priced live peers · ${data.groups.length} categories</span></div>
      <label class="model-filter">Category<select id="peer-filter">${options(data.groups.map(group => group.category), 'All categories', state.get('category'))}</select></label>
      <div class="table-scroll"><table aria-labelledby="peer-title"><thead><tr><th>Category</th><th>TVL band</th><th class="num">Local peers</th>
        <th class="num">Local median</th><th class="num">Market peers</th><th class="num">Market anchor</th><th class="num">Applied multiple</th><th class="num">Token TVL share</th></tr></thead>
        <tbody id="peers"></tbody></table></div>
    </section>`
  function peerRows(filter) {
    document.querySelector('#peers').innerHTML = data.groups.filter(group => !filter || group.category === filter)
      .flatMap(group => group.bands.map(band => `<tr><td>${esc(group.category)}</td><td>${esc(band.label)}</td>
        <td class="num">${band.local.count}</td><td class="num">${times(band.local.median, 4)}</td>
        <td class="num">${band.broad.count}</td><td class="num">${times(band.anchor, 4)}</td>
        <td class="num lead">${times(band.effective, 4)}</td><td class="num">${(group.tokenShare * 100).toFixed(1)}%</td></tr>`)).join('')
  }
  const filter = document.querySelector('#peer-filter')
  peerRows(filter.value)
  filter.addEventListener('change', () => {
    history.replaceState(null, '', route(filter.value ? { view: 'model', category: filter.value } : { view: 'model' }))
    peerRows(filter.value)
  })
}

function render() {
  const state = params()
  const view = state.get('view')
  const active = view === 'model' || view === 'live' ? view : 'board'
  for (const link of document.querySelectorAll('nav a')) {
    if (link.dataset.view === active) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (view === 'detail') renderDetail(state)
  else if (view === 'model') renderModel(state)
  else renderList(active, state)
  window.scrollTo(0, 0)
}

if (data) {
  document.querySelector('#date').textContent = 'AS OF ' + data.asOf + ' UTC'
  document.querySelector('.skip').addEventListener('click', event => {
    event.preventDefault()
    root.focus()
  })
  window.addEventListener('hashchange', render)
  render()
} else {
  root.textContent = 'Snapshot data is missing. Open the dashboard in the generated output directory.'
}
