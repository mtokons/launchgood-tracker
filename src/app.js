import { CONFIG } from './config.js'
import { HOME_CAMPAIGNS } from './campaigns.js'
import { startPolling } from './livefeed.js'
import { analyzePosition, opportunity, prizeLadder, rankEntries } from './standings.js'
import { History } from './history.js'
import { createRankWatcher } from './rankwatch.js'
import { renderStrategy } from './strategy.js'
import { handleImportHash, initDonorImport, renderGeo } from './geo-panel.js'
import { initHome, renderHome } from './home.js'
import { isSoundOn, playDown, playUp, setSound, showToast, unlockOnFirstGesture } from './sound.js'
import { recordVisit, renderLog } from './visitlog.js'

const $ = (id) => document.getElementById(id)

// Power-hour starts from LaunchGood's GivingTuesday page (7 PM GMT and 12 AM GMT).
const POWER_HOURS = [
  { label: 'Power Hour 1', startIso: '2026-12-01T19:00:00Z' },
  { label: 'Power Hour 2', startIso: '2026-12-02T00:00:00Z' },
]

const history = new History()
const rankWatcher = createRankWatcher()
let activeTab = 'home'

const state = {
  competitions: new Map(), // competitionId -> { ladder, startAt, endAt }
  ranked: new Map(), // category key -> ranked entries
  previous: new Map(), // category key -> "rank|value" for change flashes
  lastUpdate: null,
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const int = new Intl.NumberFormat('en-US')

const fmtValue = (n, metric) => (metric === 'count' ? int.format(Math.round(n)) : usd.format(n))
const unit = (metric) => (metric === 'count' ? 'supporters' : 'raised')
const needText = (n, metric) =>
  metric === 'count' ? `${int.format(n)} more supporter${n === 1 ? '' : 's'}` : `${usd.format(n)} more`
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const nameOf = (id) => CONFIG.knownNames[id] ?? `Campaign #${id}`
// Same style as LaunchGood's leaderboard, e.g. "$13,002.09 USD"
const raisedText = (total) => `${usd.format(total)} USD`
const withAmount = (entry, metric) =>
  metric === 'count' ? `${fmtValue(entry.value, metric)} · ${raisedText(entry.total)}` : fmtValue(entry.value, metric)

/* ---------------- data ---------------- */

async function loadCompetition(id) {
  if (state.competitions.has(id)) return
  try {
    const res = await fetch(`${CONFIG.apiBase}/competitions/${id}`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const c = await res.json()
    state.competitions.set(id, {
      ladder: prizeLadder(c.ranks),
      startAt: new Date(c.startAt),
      endAt: new Date(c.endAt),
    })
    renderActiveTab()
    tick()
  } catch (err) {
    console.warn(`Competition ${id} details unavailable, will retry`, err)
  }
}

function onSnapshot(competitionId, payload) {
  const now = Date.now()
  state.lastUpdate = now
  loadCompetition(competitionId)
  for (const cat of CONFIG.categories.filter((c) => c.competitionId === competitionId)) {
    const ranked = rankEntries(payload?.stats ?? [], cat.metric)
    state.ranked.set(cat.key, ranked)
    if (cat.metric === 'count') history.add(now, ranked.map((e) => ({ id: e.id, count: e.count })), CONFIG.campaignId)
    watchRank(cat, ranked)
  }
  renderActiveTab()
}

/* ---------------- rank-change alerts ---------------- */

function watchRank(cat, ranked) {
  const change = rankWatcher(cat.key, ranked.findIndex((e) => e.id === CONFIG.campaignId) + 1)
  if (!change) return
  const { from, to: rank, up } = change
  const ladder = state.competitions.get(cat.competitionId)?.ladder ?? []
  const prizeAt = (r) => ladder.find((p) => p.place === r)?.prize ?? 0
  const delta = prizeAt(rank) - prizeAt(from)
  const money = delta ? ` (${delta > 0 ? '+' : '−'}${usd0.format(Math.abs(delta))} prize)` : ''
  showToast($('toast'), {
    kind: up ? 'up' : 'down',
    text: `${up ? '▲ Moved up' : '▼ Dropped'} in ${cat.label}: #${from} → #${rank}${money}`,
  })
  ;(up ? playUp : playDown)()
}

/* ---------------- tabs ---------------- */

function renderActiveTab() {
  if (activeTab === 'home') renderHome($('home-root'))
  else if (activeTab === 'live') render()
  else if (activeTab === 'strategy') renderStrategyTab()
}

function renderStrategyTab() {
  const cat = CONFIG.categories.find((c) => c.metric === 'count')
  const ranked = state.ranked.get(cat.key)
  const me = ranked?.find((e) => e.id === CONFIG.campaignId)
  renderStrategy($('strategy-root'), {
    ranked,
    meId: CONFIG.campaignId,
    history,
    competition: state.competitions.get(cat.competitionId),
    nameOf: (id) => (id === CONFIG.campaignId ? 'Your campaign' : nameOf(id)),
    avgGift: me && me.count ? me.total / me.count : 0,
    powerHours: POWER_HOURS,
  })
  renderGeo($('geo-root'), {
    myId: CONFIG.campaignId,
    nameOf: (id) => (id === CONFIG.campaignId ? 'Your campaign' : nameOf(id)),
  })
}

function showTab(name) {
  activeTab = ['home', 'live', 'strategy', 'log'].includes(name) ? name : 'home'
  for (const t of ['home', 'live', 'strategy', 'log']) {
    $(`tab-${t}`).hidden = t !== activeTab
    const btn = document.querySelector(`[data-tab="${t}"]`)
    btn.setAttribute('aria-selected', String(t === activeTab))
  }
  if (activeTab === 'log') renderLog($('log-root'))
  else renderActiveTab()
}

function positionFor(cat) {
  const ranked = state.ranked.get(cat.key)
  if (!ranked) return null
  const ladder = state.competitions.get(cat.competitionId)?.ladder ?? []
  const pos = analyzePosition(ranked, CONFIG.campaignId, ladder, cat.metric)
  const prizeBelow = ladder.find((p) => p.place === pos.rank + 1)?.prize ?? 0
  const atStake = pos.found ? pos.prize - prizeBelow : 0
  const lead = pos.leadOverBelow
  const tight =
    pos.found && lead != null && (cat.metric === 'count' ? lead <= 10 : lead < Math.max(pos.value * 0.02, 50))
  return { cat, ladder, pos, opp: opportunity(pos, ladder), atStake, atRisk: tight && atStake > 0 }
}

/* ---------------- rendering ---------------- */

/* ---------------- tracked campaigns ---------------- */

/**
 * One card per campaign in HOME_CAMPAIGNS, with its rank on each leaderboard.
 * A campaign not on a board yet says so. Adding a campaign to HOME_CAMPAIGNS
 * adds it here.
 */
function trackedHtml() {
  const cards = HOME_CAMPAIGNS.map((c) => {
    const rows = CONFIG.categories
      .map((cat) => {
        const ranked = state.ranked.get(cat.key)
        let value = '<span class="muted">loading…</span>'
        if (ranked) {
          const e = ranked.find((x) => x.id === c.id)
          value = e ? `#${e.rank} · ${fmtValue(e.value, cat.metric)} ${unit(cat.metric)}` : '<span class="muted">not on this board yet</span>'
        }
        return `<li><span>${cat.icon} ${escapeHtml(cat.label)}</span><b>${value}</b></li>`
      })
      .join('')
    return `<article class="tracked__card">
      <h3>${escapeHtml(c.name)}</h3>
      <ul>${rows}</ul>
    </article>`
  }).join('')
  return `<h2 class="section-title">Campaigns we track</h2><div class="tracked__grid">${cards}</div>`
}

function render() {
  $('tracked').innerHTML = trackedHtml()
  const items = CONFIG.categories.map(positionFor).filter(Boolean)
  if (!items.length) return

  const byChance = [...items].sort((a, b) => b.opp.score - a.opp.score)
  const withChance = byChance.filter((i) => i.opp.score > 0)
  const best = withChance[0]
  const next = withChance[1]
  const focus = items.find((i) => i.cat.key === CONFIG.focusCategory) ?? items[0]

  $('focus').innerHTML = focusPanel(focus)
  $('races').innerHTML = byChance
    .filter((item) => item !== focus)
    .map((item) => raceCard(item, item === best ? 'best' : item === next ? 'next' : ''))
    .join('')
  renderAction(items, focus)

  $('note').textContent = CONFIG.categories.some((c) => c.estimate)
    ? '* Most supporters is estimated by ranking the Most-raised top 100 by supporter count. Amounts in USD.'
    : 'Amounts in USD.'
}

function focusPanel(item) {
  const { cat, pos, ladder } = item
  const metric = cat.metric
  const firstPrize = ladder.find((p) => p.place === 1)?.prize ?? 0
  const title = `<header class="focus__head"><span class="focus__eyebrow">🎯 Main goal</span>
    <h1>${cat.icon} #1 in ${escapeHtml(cat.label)}${cat.estimate ? '*' : ''}${firstPrize ? ` · win ${usd0.format(firstPrize)}` : ''}</h1></header>`

  if (!pos.found) return `<div class="focus__card">${title}<p class="race__empty">Not on this leaderboard yet.</p></div>`

  const ranked = state.ranked.get(cat.key)
  const toFirst = pos.rank === 1 ? 0 : pos.targets.find((t) => t.place === 1)?.needed ?? amountNeeded(pos, ranked[0])
  const comp = state.competitions.get(cat.competitionId)
  const hoursLeft = comp ? (comp.endAt - Date.now()) / 3_600_000 : null
  const perHour = toFirst && hoursLeft > 0 ? toFirst / hoursLeft : 0
  const prizeGain = firstPrize - pos.prize

  const summary = pos.rank === 1
    ? `<div class="focus__big focus__big--win">🥇 You are #1<small>lead ${fmtValue(pos.leadOverBelow ?? 0, metric)} over #2</small></div>`
    : `<div class="focus__big"><b>${needText(toFirst, metric)}</b><small>to reach #1${prizeGain > 0 ? ` · +${usd0.format(prizeGain)} prize` : ''}</small></div>`

  const stats = [
    [`#${pos.rank}`, 'your position'],
    [fmtValue(pos.value, metric), unit(metric)],
    [pos.prize ? usd0.format(pos.prize) : '—', 'prize now'],
    pos.rank === 1
      ? [fmtValue(pos.leadOverBelow ?? 0, metric), 'lead over #2']
      : [metric === 'count' && pos.averageGift ? `≈${usd0.format(toFirst * pos.averageGift)}` : perHour ? `${fmtValue(perHour, metric)}/h` : '—',
         metric === 'count' ? 'at your average gift' : 'pace needed'],
  ]
    .map(([v, l]) => `<div class="fstat"><b>${v}</b><span>${l}</span></div>`)
    .join('')

  return `<div class="focus__card">${title}
    <div class="focus__top">${summary}<div class="focus__stats">${stats}</div></div>
    ${metric === 'count' ? `<p class="focus__amount">💵 Amount raised (compare with LaunchGood): <b>${raisedText(pos.me.total)}</b></p>` : ''}
    <h2 class="climb__title">${pos.rank === 1 ? 'Defend #1 – who is chasing you' : 'Climb to #1'}</h2>
    ${climbTree(item, ranked)}
  </div>`
}

function amountNeeded(pos, holder) {
  if (!holder) return 0
  return pos.metric === 'count' ? Math.max(0, holder.value - pos.value + 1) : Math.max(0, holder.value - pos.value + 0.01)
}

/** Vertical path from #1 down to you, plus the two campaigns chasing you. */
function climbTree(item, ranked) {
  const { cat, pos, ladder } = item
  const metric = cat.metric
  const prizeAt = (rank) => ladder.find((p) => p.place === rank)?.prize ?? 0
  const above = ranked.slice(0, pos.rank - 1)
  const behind = ranked.slice(pos.rank, pos.rank + 2)
  // Keep the tree readable when far down: #1, a gap, then the three just above you.
  const shownAbove = above.length > 5 ? [above[0], null, ...above.slice(-3)] : above

  const node = (e, kind) => {
    const prize = prizeAt(e.rank)
    const isYou = kind === 'you'
    let tag = ''
    if (kind === 'above') tag = `<span class="node__need">+${needText(amountNeeded(pos, e), metric).replace(' more', '')} to pass</span>`
    if (kind === 'behind') tag = `<span class="node__lead">${fmtValue(pos.value - e.value, metric)} behind you</span>`
    if (isYou) tag = '<span class="node__you">YOU ARE HERE</span>'
    return `<li class="node node--${kind}${e.rank === 1 ? ' node--first' : ''}">
      <span class="node__rank">${e.rank === 1 ? '🏆' : ''}#${e.rank}</span>
      <span class="node__body">
        <span class="node__name">${isYou ? '⭐ ' + escapeHtml(CONFIG.knownNames[e.id] ?? 'Your campaign') : escapeHtml(nameOf(e.id))}</span>
        <span class="node__meta">${fmtValue(e.value, metric)} ${unit(metric)}${metric === 'count' ? ` · <b class="amt">${raisedText(e.total)}</b>` : ''}${prize ? ` · 🏆 ${usd0.format(prize)}` : ''}</span>
      </span>
      ${tag}
    </li>`
  }

  const edge = (upper, lower) => {
    if (!upper || !lower) return ''
    const step = metric === 'count' ? upper.value - lower.value + 1 : upper.value - lower.value + 0.01
    return `<li class="edge" aria-hidden="true"><span>▲ ${needText(Math.max(0, metric === 'count' ? step : Math.round(step * 100) / 100), metric).replace(' more', '')}</span></li>`
  }

  const parts = []
  shownAbove.forEach((e, i) => {
    if (!e) {
      parts.push('<li class="edge edge--skip" aria-hidden="true"><span>⋮</span></li>')
      return
    }
    parts.push(node(e, 'above'))
    const lowerNeighbour = shownAbove[i + 1] ?? (i === shownAbove.length - 1 ? pos.me : null)
    if (lowerNeighbour) parts.push(edge(e, lowerNeighbour))
  })
  parts.push(node(pos.me, 'you'))
  behind.forEach((e) => {
    parts.push(`<li class="edge edge--behind" aria-hidden="true"><span>▼ ${fmtValue(pos.value - e.value, metric)} lead</span></li>`)
    parts.push(node(e, 'behind'))
  })
  return `<ol class="climb">${parts.join('')}</ol>`
}

function raceCard(item, role) {
  const { cat, pos, opp } = item
  const key = pos.found ? `${pos.rank}|${pos.value}` : 'none'
  const changed = state.previous.has(cat.key) && state.previous.get(cat.key) !== key
  state.previous.set(cat.key, key)

  const badge =
    role === 'best' ? '🎯 Best chance' : role === 'next' ? '⭐ Next chance' : pos.found && pos.inPrizeZone ? 'In the prizes' : 'No prize yet'
  const head = `<header class="race__head"><span>${cat.icon} ${escapeHtml(cat.label)}${cat.estimate ? '*' : ''}</span><span class="badge">${badge}</span></header>`

  if (!pos.found) {
    return `<article class="race">${head}<p class="race__empty">Not on this leaderboard yet.</p></article>`
  }

  const prize = pos.prize ? `🏆 ${usd0.format(pos.prize)} now` : `top ${pos.lastPrizePlace} win prizes`

  const ahead = pos.above
    ? `<div class="rival rival--ahead">
        <span class="rival__who">▲ #${pos.above.rank} ${escapeHtml(nameOf(pos.above.id))}</span>
        <span class="rival__val">${withAmount(pos.above, cat.metric)}</span>
        <span class="rival__gap">Need <b>${needText(pos.gapToNext, cat.metric)}</b> to pass${
          opp.kind === 'climb' && opp.targetPlace === pos.above.rank ? ` · <b>+${usd0.format(opp.gain)}</b>` : ''
        }</span>
      </div>`
    : '<div class="rival rival--ahead"><span class="rival__who">🥇 You are in 1st place</span></div>'

  const behind = pos.below
    ? `<div class="rival rival--behind${item.atRisk ? ' rival--danger' : ''}">
        <span class="rival__who">▼ #${pos.below.rank} ${escapeHtml(nameOf(pos.below.id))}</span>
        <span class="rival__val">${withAmount(pos.below, cat.metric)}</span>
        <span class="rival__gap">${item.atRisk ? '⚠️ ' : ''}Your lead <b>${fmtValue(pos.leadOverBelow, cat.metric)}</b>${
          item.atStake > 0 ? ` · ${usd0.format(item.atStake)} at stake` : ''
        }</span>
      </div>`
    : ''

  const lower = pos.below?.value ?? 0
  const upper = pos.above?.value ?? pos.value
  const pct = pos.above ? clamp(((pos.value - lower) / Math.max(upper - lower, 1e-9)) * 100, 0, 100) : 100

  const goal =
    opp.kind === 'climb' && opp.targetPlace !== pos.above?.rank
      ? `<p class="race__goal">Next prize: ${needText(opp.effortUnits, cat.metric)} → #${opp.targetPlace} · +${usd0.format(opp.gain)}</p>`
      : ''

  return `<article class="race${role ? ` race--${role}` : ''}${changed ? ' race--changed' : ''}">
    ${head}
    ${ahead}
    <div class="me">
      <span class="me__rank">#${pos.rank}</span>
      <span class="me__info"><b>${fmtValue(pos.value, cat.metric)}</b> ${unit(cat.metric)}${cat.metric === 'count' ? ` · ${raisedText(pos.me.total)}` : ''}<br /><span class="me__prize">${prize}</span></span>
    </div>
    <div class="gap" aria-label="${pct.toFixed(0)}% of the way from the rank below to the rank above">
      <div class="gap__fill" style="width:${pct}%"></div>
    </div>
    ${behind}
    ${goal}
  </article>`
}

function renderAction(items, focus) {
  const lines = []
  const { cat, pos } = focus
  if (pos.found && pos.rank === 1) {
    lines.push(
      focus.atRisk
        ? `🚨 <b>You are #1 in ${escapeHtml(cat.label)} – but only by ${needText(pos.leadOverBelow ?? 0, cat.metric).replace(' more', '')}!</b> Bring in new supporters now to protect ${usd0.format(focus.atStake)}.`
        : `🥇 <b>You lead ${escapeHtml(cat.label)}</b> by ${needText(pos.leadOverBelow ?? 0, cat.metric).replace(' more', '')}. Keep the new supporters coming!`,
    )
  } else if (pos.found) {
    const toFirst = amountNeeded(pos, state.ranked.get(cat.key)[0])
    lines.push(`🎯 <b>Main goal – ${escapeHtml(cat.label)}</b>: ${needText(toFirst, cat.metric)} to take #1. Share the link and ask for small gifts – every new supporter counts!`)
  }
  const risky = items.filter((i) => i !== focus && i.atRisk).sort((a, b) => b.atStake - a.atStake)[0]
  if (risky) {
    lines.push(`⚠️ <b>Protect ${escapeHtml(risky.cat.label)} #${risky.pos.rank}</b>: only ${fmtValue(risky.pos.leadOverBelow, risky.cat.metric)} ahead (${usd0.format(risky.atStake)} at stake)`)
  }
  $('action').innerHTML = lines.join('<br />') || 'Keep sharing – every supporter counts.'
}

/* ---------------- clock ---------------- */

function tick() {
  const comp = state.competitions.get(CONFIG.categories[0].competitionId) ?? [...state.competitions.values()][0]
  if (comp) {
    const now = Date.now()
    const ms = comp.endAt - now
    const el = $('countdown')
    const total = comp.endAt - comp.startAt
    if (total > 0) $('time-fill').style.width = `${clamp(((now - comp.startAt) / total) * 100, 0, 100)}%`
    if (ms <= 0) {
      el.textContent = 'Ended'
      el.classList.remove('urgent')
    } else {
      const s = Math.floor(ms / 1000)
      const pad = (n) => String(n).padStart(2, '0')
      el.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
      el.classList.toggle('urgent', ms < 3_600_000)
    }
  }
  if (state.lastUpdate) {
    const ago = Math.round((Date.now() - state.lastUpdate) / 1000)
    $('last-update').textContent = ago < 2 ? 'just now' : `${ago}s ago`
  }
}

function setStatus(status, err) {
  const el = $('status')
  el.className = `status status--${status}`
  el.querySelector('.status__text').textContent = status === 'live' ? 'Live' : 'Reconnecting'
  el.title = err ? String(err.message ?? err) : ''
}

/* ---------------- boot ---------------- */

function init() {
  const name = $('campaign-name')
  name.textContent = CONFIG.campaignName
  name.href = CONFIG.campaignUrl
  for (const id of ['donate-top', 'donate-main']) $(id).href = `${CONFIG.campaignUrl}?src=livetracker`

  const ids = [...new Set(CONFIG.categories.map((c) => c.competitionId))]
  ids.forEach(loadCompetition)
  startPolling({
    sources: ids.map((id) => ({ key: id, url: `${CONFIG.apiBase}/competitions/${id}/ranked-stats/funds-raised` })),
    intervalMs: CONFIG.refreshMs,
    hiddenIntervalMs: CONFIG.hiddenRefreshMs,
    onData: onSnapshot,
    onStatus: setStatus,
  })

  // Tabs (#live, #strategy, #log) and sound alerts
  $('tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]')
    if (btn) location.hash = btn.dataset.tab
  })
  window.addEventListener('hashchange', () => showTab(handleImportHash() ? 'strategy' : location.hash.slice(1)))

  const soundBtn = $('sound')
  const paintSound = () => {
    soundBtn.textContent = isSoundOn() ? '🔔 Sound on' : '🔕 Sound off'
    soundBtn.setAttribute('aria-pressed', String(isSoundOn()))
  }
  soundBtn.addEventListener('click', () => {
    setSound(!isSoundOn())
    paintSound()
    if (isSoundOn()) playUp()
  })
  $('test-up').addEventListener('click', playUp)
  $('test-down').addEventListener('click', playDown)
  paintSound()
  unlockOnFirstGesture()

  initDonorImport({ onChange: renderActiveTab })
  initHome({ onChange: renderActiveTab })
  showTab(handleImportHash() ? 'strategy' : location.hash.slice(1))
  recordVisit()

  tick()
  setInterval(tick, 1000)
}

init()
