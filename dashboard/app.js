/* The offline snapshot supplies both the canonical ranks and the audit trail.
 * Each priced peer is normalized for growth and age, then scaled by
 * (subject TVL / peer TVL)^0.4. The weighted median projection is the base.
 * Weight decays with absolute log-TVL distance / 6. Same category gets 7×.
 * Subject factors restore bounded growth and log-age. Readiness stays at 1×.
 */
const data = globalThis.TOKEN_RADAR
const view = document.querySelector('#view')
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])
const money = value => value == null ? '—' : new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
}).format(value)
const integer = value => new Intl.NumberFormat('en-US').format(value)
const fixed = (value, digits = 2) => value == null ? '—' : value.toFixed(digits)
const times = (value, digits = 2) => value == null ? '—' : fixed(value, digits) + '×'
const pct = value => value == null ? '—' : fixed(value * 100, 1) + '%'
const flow = value => value == null ? '—' : (value > 0 ? '+' : '') + fixed(value, 2) + '%'
const tag = row => '<span class="tag ' + row.cohort + '">' + (row.cohort === 'watchlist' ? 'Watchlist' : 'Early') + '</span>'
const option = (value, label = value) => '<option value="' + safe(value) + '">' + safe(label) + '</option>'
const list = values => [...new Set(values)].sort()
const state = { search: '', cohort: '', category: '', chain: '', sort: 'rank', asc: true, page: 1 }
const pageSize = 12

function hero(label, title, description, stats, css = '') {
  return `<section class="hero ${css}"><div><div class="eyebrow">${label}</div><h1>${title}</h1><p>${description}</p></div>
    <dl class="hero-stats">${stats.map(([n, label]) => `<div><dt>${n}</dt><dd>${label}</dd></div>`).join('')}</dl></section>`
}

function board() {
  const { diagnostic, pricedCount, watchCount, earlyPool, floor } = data
  view.innerHTML = hero('Launch watch / Snapshot research', 'The opportunity board',
    'Compare protocols with no recorded token. Implied values are hypothetical market caps if a token were issued under snapshot conditions.',
    [[watchCount, 'Watchlist'], [data.board.length - watchCount, 'Early cohort'], [pricedCount, 'Priced peers']]) +
    `<div class="layout"><section class="card" aria-labelledby="board-heading">
      <div class="card-head"><h2 id="board-heading">Ranked protocols</h2><p class="summary" id="matches" role="status"></p></div>
      <div class="filters">
        <label>Search<input id="search" type="search" placeholder="Protocol or slug"></label>
        <label>Cohort<select id="cohort">${option('', 'All cohorts')}${option('watchlist', 'Watchlist')}${option('early', 'Early')}</select></label>
        <label>Category<select id="category">${option('', 'All categories')}${list(data.board.map(row => row.category)).map(x => option(x)).join('')}</select></label>
        <label>Chain<select id="chain">${option('', 'All chains')}${list(data.board.flatMap(row => row.chains)).map(x => option(x)).join('')}</select></label>
      </div>
      <div class="table-scroll"><table aria-label="Ranked protocols">
        <thead><tr>${[['rank','Rank'],['name','Protocol'],['','Cohort'],['category','Category'],['tvl_usd','TVL'],['change_7d','7d TVL'],['implied_value_usd','Implied cap']]
          .map(([key, label], i) => `<th scope="col" class="${i >= 4 ? 'num' : ''}"${key ? ' data-column="' + key + '"' : ''}>${key ? `<button type="button" data-sort="${key}">${label}<span></span></button>` : label}</th>`).join('')}</tr></thead>
        <tbody id="rows"></tbody>
      </table></div>
      <div class="pagination"><span id="page-label"></span><div><button type="button" id="prev">Previous</button> <button type="button" id="next">Next</button></div></div>
    </section><aside class="side">
      <section class="card pad"><h2>Pricing check</h2><p class="summary">Median absolute log error across ${pricedCount} held-out live peers. Smaller is better.</p>
        <div class="side-meter">${[['Flat category', diagnostic.flat], ['Size bands', diagnostic.banded], ['Continuous peers', diagnostic.model]]
          .map(([label, score]) => `<div><span>${label}</span><strong class="mono">${fixed(score.medianLog, 3)}</strong><meter max="2" value="${score.medianLog}" aria-label="${label}"></meter></div>`).join('')}</div>
        <a href="#method">See model and error by size</a></section>
      <section class="card pad side-note"><h2>What qualifies</h2><p>All ${watchCount} supplied watchlist names plus the 160 highest estimates from ${earlyPool} eligible protocols with TVL below ${money(floor)}. The snapshot can miss token evidence.</p></section>
    </aside></div>`
  for (const key of ['search', 'cohort', 'category', 'chain']) {
    const control = document.getElementById(key)
    control.value = state[key]
    control.addEventListener(key === 'search' ? 'input' : 'change', () => {
      state[key] = control.value
      state.page = 1
      renderRows()
    })
  }
  view.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.sort
    state.asc = state.sort === key ? !state.asc : ['rank', 'name', 'category'].includes(key)
    state.sort = key
    state.page = 1
    renderRows()
  }))
  for (const [id, delta] of [['prev', -1], ['next', 1]]) {
    document.getElementById(id).addEventListener('click', () => {
      state.page += delta
      renderRows()
    })
  }
  renderRows()
}

function renderRows() {
  const query = state.search.trim().toLowerCase()
  const rows = data.board.filter(row => (!state.cohort || row.cohort === state.cohort)
    && (!state.category || row.category === state.category)
    && (!state.chain || row.chains.includes(state.chain))
    && (!query || [row.name, row.slug].some(text => text.toLowerCase().includes(query))))
  rows.sort((a, b) => {
    const x = a[state.sort], y = b[state.sort]
    if (x == null || y == null) return Number(x == null) - Number(y == null) || a.rank - b.rank
    const diff = typeof x === 'number' ? x - y : x.localeCompare(y)
    return (state.asc ? diff : -diff) || a.rank - b.rank
  })
  const start = (state.page - 1) * pageSize
  const visible = rows.slice(start, start + pageSize)
  document.querySelector('#matches').textContent = rows.length + ' of ' + data.board.length + ' protocols · rank is always based on implied cap'
  document.querySelector('#rows').innerHTML = visible.map(row => `<tr>
    <td class="rank">${String(row.rank).padStart(2, '0')}</td>
    <td><a href="#protocol/${encodeURIComponent(row.slug)}">${safe(row.name)}</a></td>
    <td>${tag(row)}</td><td>${safe(row.category)}</td><td class="num">${money(row.tvl_usd)}</td>
    <td class="num ${row.change_7d > 0 ? 'positive' : row.change_7d < 0 ? 'negative' : ''}">${flow(row.change_7d)}</td>
    <td class="num value">${money(row.implied_value_usd)}</td></tr>`).join('') || '<tr><td colspan="7">No protocols match these filters.</td></tr>'
  document.querySelector('#page-label').textContent = rows.length ? `${start + 1}–${start + visible.length} of ${rows.length}` : '0 results'
  document.querySelector('#prev').disabled = state.page === 1
  document.querySelector('#next').disabled = start + pageSize >= rows.length
  view.querySelectorAll('[data-column]').forEach(header => {
    const active = header.dataset.column === state.sort
    if (active) header.setAttribute('aria-sort', state.asc ? 'ascending' : 'descending')
    else header.removeAttribute('aria-sort')
    header.querySelector('span').textContent = active ? (state.asc ? ' ↑' : ' ↓') : ''
  })
}

function detail(row) {
  const m = row.model
  const pivot = data.live.find(peer => peer.slug === m.pivot)
  const spread = data.diagnostic.spread
  const facts = [
    ['Snapshot TVL', money(row.tvl_usd)], ['7-day TVL change', flow(row.change_7d)],
    ['Days since listing', m.ageDays == null ? 'Unrecorded' : integer(m.ageDays)],
    ['Normalized peer multiple', times(m.peerMultiple, 3)], ['Peer-derived base', money(m.base)],
    ['Momentum', times(m.momentum, 3)], ['Maturity', times(m.maturity, 3)],
    ['Readiness (neutral)', times(m.readiness)], ['Combined adjustment', times(m.multiplier, 3)],
    ['Same-category peers', `${m.localCount} / ${m.peerCount} · ${pct(m.localWeight)} of weight`],
  ]
  view.innerHTML = '<a class="detail-link" href="#board">Back to opportunity board</a>' +
    hero(`Overall rank ${row.rank} / ${row.cohort === 'early' ? 'Early cohort' : 'Watchlist'}`, safe(row.name),
      safe(row.category) + ' · ' + safe(row.chains.join(', ') || 'Chain unrecorded'), [[money(row.implied_value_usd), 'Implied market cap']], 'detail-hero') +
    `<div class="layout detail"><aside class="side">
      <section class="card pad"><h2>Valuation breakdown</h2>
        <div class="formula mono">${money(m.base)} × ${times(m.multiplier, 3).slice(0, -1)} = ${money(row.implied_value_usd)}</div>
        <dl class="facts">${facts.map(([key, value]) => `<div><dt>${key}</dt><dd class="mono">${value}</dd></div>`).join('')}</dl>
        <p class="context">Median-setting peer <strong>${safe(pivot?.name ?? 'Unavailable')}</strong>${pivot ? ' · ' + times(pivot.mcap_usd / pivot.tvl_usd, 3) + ' observed cap/TVL' : ''}.</p>
        <p class="context">Token evidence covers ${pct(row.tokenShare)} of category TVL. <a href="#method">See peer method</a></p>
      </section>
      <section class="card pad side-note"><h2>Historical error context</h2>
        <p>80% of held-out live cap estimates were within ${times(spread, 1)} of actual. Applied symmetrically here, that is ${money(row.implied_value_usd / spread)}–${money(row.implied_value_usd * spread)}. This is an error illustration from the sealed snapshot.</p></section>
      </aside><section class="card pad"><h2>Seven-step farm plan</h2><p class="summary">A bounded research trial. Check product terms and any published eligibility before acting.</p>
      <ol class="plan">${row.farm_steps.map(step => {
        const stop = step.indexOf('. ')
        return `<li><strong>${safe(step.slice(0, stop))}</strong>${safe(step.slice(stop + 2))}</li>`
      }).join('')}</ol></section></div>`
}

function method() {
  const d = data.diagnostic
  view.innerHTML = hero('Model & peers', 'How the radar prices',
    'Every estimate is built from snapshot TVL, seven-day growth, listing history, and traded peer caps.',
    [[data.pricedCount, 'Priced peers'], [fixed(d.model.medianLog, 3), 'Median log error']]) +
    `<div class="layout method"><div class="side">
      <section class="card pad"><h2>From peer cap to implied cap</h2>
        <p>Divide each observed peer cap by its own growth and maturity factors. Project to the subject’s TVL using a 0.4 elasticity. A tenfold rise in TVL gives 2.51× projected cap at the same peer and factors.</p>
        <p>Take the weighted median of these projections. Weight is exp(−absolute log TVL distance ÷ 6), with a 7× boost for the same category. Thin categories draw most of their weight from the wider market.</p>
        <p>Apply the subject’s factors. Growth uses ±20 percentage points as limits (0.90–1.11×). Listing age uses a capped logarithm (0.74–1.35×). Missing growth or age receives 1× for its factor. Readiness is 1× throughout.</p>
      </section><section class="card pad"><h2>Peer sets</h2>
        <p>Raw cap/TVL and token-evidenced share are descriptive. The model uses normalized peer caps.</p>
        <label>Peer category<select id="peer-category" class="method-select">${data.groups.map(group => option(group.category)).join('')}</select></label>
        <div id="peer-summary" class="summary" aria-live="polite"></div>
      </section></div>
      <section class="card pad"><h2>Leave-one-out pricing</h2>
        <p>Remove each priced token from its own peer pool and compare the implied cap with the recorded cap. Parameters were explored on this snapshot. This is a cross-sectional diagnostic, with wide errors and no forward price validation.</p>
        <div class="formula mono">Median absolute percentage error · ${pct(d.model.medianPct)}</div>
        <div class="table-scroll"><table><thead><tr><th>TVL band</th><th class="num">Peers</th><th class="num">Size bands</th><th class="num">Continuous</th></tr></thead><tbody>
          ${d.byBand.map(b => `<tr><td>${safe(b.label)}</td><td class="num">${b.count}</td><td class="num">${fixed(b.old, 3)}</td><td class="num value">${fixed(b.medianLog, 3)}</td></tr>`).join('')}
          <tr><th scope="row">All sizes</th><td class="num">${d.model.count}</td><td class="num">${fixed(d.banded.medianLog, 3)}</td><td class="num value">${fixed(d.model.medianLog, 3)}</td></tr>
        </tbody></table></div>
        <p class="context">Flat category median baseline ${fixed(d.flat.medianLog, 3)}. Error is |ln(implied cap ÷ recorded cap)|.</p>
      </section></div>`
  const select = document.querySelector('#peer-category')
  select.value = data.groups.find(group => group.category === 'Dexs')?.category ?? data.groups[0].category
  function showPeers() {
    const group = data.groups.find(item => item.category === select.value)
    document.querySelector('#peer-summary').innerHTML = `<dl class="facts">
      <div><dt>Usable caps</dt><dd>${group.count} of ${group.total} protocols</dd></div>
      <div><dt>Median observed cap/TVL</dt><dd>${times(group.median, 3)}</dd></div>
      <div><dt>Category TVL with token evidence</dt><dd>${pct(group.tokenShare)}</dd></div></dl>`
  }
  select.addEventListener('change', showPeers)
  showPeers()
}

function live() {
  view.innerHTML = hero('Token evidence', 'Recorded tokens',
    'These protocols carry a recorded symbol, token identifier, or cap. Positive TVL and cap are required to train the peer model.',
    [[data.live.length, 'With evidence'], [data.pricedCount, 'Pricing peers']]) +
    `<section class="card single"><div class="card-head"><h2>Token-evidenced protocols</h2></div>
    <div class="filters"><label>Search<input id="token-search" type="search" placeholder="Name, symbol or category"></label></div>
    <div class="table-scroll"><table><thead><tr><th>Protocol</th><th>Symbol</th><th>Category</th>
    <th class="num">TVL</th><th class="num">Recorded cap</th><th class="num">Cap / TVL</th></tr></thead><tbody id="tokens"></tbody></table></div></section>`
  const input = document.querySelector('#token-search')
  function tokens() {
    const query = input.value.trim().toLowerCase()
    const matches = data.live.filter(row => [row.name, row.symbol, row.category].some(text => text?.toLowerCase().includes(query)))
    document.querySelector('#tokens').innerHTML = matches.map(row => `<tr><td><strong>${safe(row.name)}</strong></td>
      <td>${safe(row.symbol ?? '—')}</td><td>${safe(row.category ?? 'Uncategorized')}</td><td class="num">${money(row.tvl_usd)}</td>
      <td class="num">${money(row.mcap_usd)}</td><td class="num">${times(row.mcap_usd > 0 && row.tvl_usd > 0 ? row.mcap_usd / row.tvl_usd : null, 3)}</td></tr>`).join('')
      || '<tr><td colspan="6">No protocols match.</td></tr>'
  }
  input.addEventListener('input', tokens)
  tokens()
}

function route() {
  const hash = location.hash.slice(1)
  let tab = 'board'
  if (hash === 'method') tab = 'method'
  if (hash === 'live') tab = 'live'
  document.querySelectorAll('[data-tab]').forEach(link => {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  })
  let row
  if (hash.startsWith('protocol/')) row = data.board.find(row => 'protocol/' + encodeURIComponent(row.slug) === hash)
  if (row) detail(row)
  else if (tab === 'method') method()
  else if (tab === 'live') live()
  else board()
  window.scrollTo(0, 0)
}

if (data) {
  const date = document.querySelector('#snapshot')
  date.dateTime = data.asOf
  date.textContent = data.asOf + ' UTC'
  window.addEventListener('hashchange', route)
  route()
} else {
  view.textContent = 'Snapshot data is missing. Run the entry generator, then open dashboard/index.html in the generated output.'
}
