import {
  beatsMeProbability,
  cvForCoverage,
  effortCurve,
  estimateRate,
  expectedPrize,
  extraFor,
  leadSeries,
  rankDistribution,
  simulatePaths,
  simulateRace,
  winProbability,
} from './model.js'

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const int = new Intl.NumberFormat('en-US')
const pct = (p) => (p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

const probColor = (p) => (p >= 0.66 ? 'var(--good)' : p >= 0.33 ? 'var(--warn)' : 'var(--bad)')
const SIMS = 4000
const TOP_RIVALS = 8

/* ---------------- SVG helpers ---------------- */

function donut(p, label) {
  const r = 52
  const c = 2 * Math.PI * r
  return `<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="${label}: ${pct(p)}">
    <circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--panel-2)" stroke-width="16" />
    <circle cx="70" cy="70" r="${r}" fill="none" stroke="${probColor(p)}" stroke-width="16" stroke-linecap="round"
      stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 70 70)" />
    <text x="70" y="68" text-anchor="middle" class="donut__num">${pct(p)}</text>
    <text x="70" y="90" text-anchor="middle" class="donut__lbl">${label}</text>
  </svg>`
}

/** Generic line/band chart. series: [{ pts:[[x,y]], color, width, dash }], bands: [{ pts:[[x,lo,hi]], color }] */
function chart({ width = 640, height = 250, series, bands = [], xTicks, yFmt, yMin, yMax, hLines = [], vLines = [], zero = false }) {
  const pad = { l: 52, r: 14, t: 12, b: 28 }
  const all = [...series.flatMap((s) => s.pts), ...bands.flatMap((b) => b.pts.flatMap(([x, lo, hi]) => [[x, lo], [x, hi]]))]
  if (all.length < 2) return '<p class="muted">Collecting live data…</p>'
  const xs = all.map((p) => p[0])
  const ys = all.map((p) => p[1])
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  let lo = yMin ?? Math.min(...ys, zero ? 0 : Infinity)
  let hi = yMax ?? Math.max(...ys, zero ? 0 : -Infinity)
  const spread = Math.max(hi - lo, 1)
  if (yMin == null) lo -= spread * 0.08
  if (yMax == null) hi += spread * 0.08
  const X = (x) => pad.l + ((x - x0) / Math.max(x1 - x0, 1e-9)) * (width - pad.l - pad.r)
  const Y = (y) => pad.t + (1 - (y - lo) / Math.max(hi - lo, 1e-9)) * (height - pad.t - pad.b)
  const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('')

  const grid = Array.from({ length: 5 }, (_, i) => {
    const v = lo + ((hi - lo) * i) / 4
    return `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid" />
      <text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end" class="tick">${yFmt(v)}</text>`
  }).join('')
  const xt = xTicks
    .map(([x, label]) => `<text x="${clamp(X(x), pad.l + 14, width - pad.r - 14)}" y="${height - 8}" text-anchor="middle" class="tick">${esc(label)}</text>`)
    .join('')
  const bandPaths = bands
    .map((b) => {
      const top = b.pts.map(([x, , h]) => `${X(x).toFixed(1)},${Y(h).toFixed(1)}`)
      const bottom = b.pts.map(([x, l]) => `${X(x).toFixed(1)},${Y(l).toFixed(1)}`).reverse()
      return `<polygon points="${[...top, ...bottom].join(' ')}" fill="${b.color}" opacity="0.18" />`
    })
    .join('')
  const refs = hLines
    .map((h) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(h.y)}" y2="${Y(h.y)}" stroke="${h.color}" stroke-dasharray="5 4" opacity="0.7" />
      <text x="${width - pad.r - 4}" y="${Y(h.y) - 4}" text-anchor="end" class="tick" fill="${h.color}">${esc(h.label)}</text>`)
    .join('')
  const vrefs = vLines
    .map((v) => `<line x1="${X(v.x)}" x2="${X(v.x)}" y1="${pad.t}" y2="${height - pad.b}" stroke="${v.color}" stroke-dasharray="4 4" />
      <text x="${clamp(X(v.x), pad.l + 30, width - pad.r - 30)}" y="${pad.t + 10}" text-anchor="middle" class="tick" fill="${v.color}">${esc(v.label)}</text>`)
    .join('')
  const lines = series
    .map((s) => {
      const last = s.pts[s.pts.length - 1]
      return `<path d="${path(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 2.5}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" />
        <circle cx="${X(last[0])}" cy="${Y(last[1])}" r="3.5" fill="${s.color}" />`
    })
    .join('')
  const zeroLine = zero ? `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--muted)" stroke-width="1.5" />` : ''

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img">${grid}${zeroLine}${bandPaths}${refs}${vrefs}${lines}${xt}</svg>`
}

function rankBars(dist, ladder) {
  const labels = dist.map((_, i) => (i === dist.length - 1 ? `#${i + 1}+` : `#${i + 1}`))
  const max = Math.max(...dist, 0.05)
  return `<div class="rbars">${dist
    .map((p, i) => {
      const prize = ladder.find((l) => l.place === i + 1)?.prize
      const color = i === 0 ? 'var(--good)' : i < 3 ? 'var(--accent-2)' : 'var(--muted)'
      return `<div class="rbar">
        <span class="rbar__p">${pct(p)}</span>
        <span class="rbar__col"><i style="height:${Math.max(2, (p / max) * 100)}%;background:${color}"></i></span>
        <span class="rbar__rank">${labels[i]}</span>
        <span class="rbar__prize">${prize ? usd0.format(prize) : '—'}</span>
      </div>`
    })
    .join('')}</div>`
}

/* ---------------- model inputs ---------------- */

function buildEntities({ ranked, meId, history, now, startAt }) {
  const me = ranked.find((e) => e.id === meId)
  const rivals = ranked.filter((e) => e.id !== meId).slice(0, TOP_RIVALS)
  const entities = [me, ...rivals].map((e) => {
    const est = estimateRate({ samples: history.samples, id: e.id, now, startAt, current: e.count })
    return { id: e.id, current: e.count, rate: est.rate, cv: cvForCoverage(est.coverageMin), est }
  })
  return { me, rivals, entities }
}

/* ---------------- main render ---------------- */

export function renderStrategy(root, ctx) {
  const { ranked, meId, history, competition, nameOf, avgGift, powerHours } = ctx
  const me = ranked?.find((e) => e.id === meId)
  if (!me || !competition) {
    root.innerHTML = '<p class="muted pad">Waiting for live data…</p>'
    return
  }

  const now = Date.now()
  const hoursLeft = Math.max(0, (competition.endAt - now) / 3_600_000)
  const ladder = competition.ladder
  const { rivals, entities } = buildEntities({ ranked, meId, history, now, startAt: competition.startAt })
  const meEnt = entities[0]
  const topRival = entities[1]
  const coverage = Math.round(meEnt.est.coverageMin)

  if (hoursLeft <= 0 || !topRival) {
    root.innerHTML = `<p class="muted pad">The contest has ended. Final position: #${ranked.indexOf(me) + 1} with ${int.format(me.count)} supporters.</p>`
    return
  }

  const finals = simulateRace({ entities, hoursLeft, sims: SIMS })
  const pWin = winProbability(finals, meId)
  const distFull = rankDistribution(finals, meId, 10)
  const dist = [...distFull.slice(0, 5), distFull.slice(5).reduce((a, b) => a + b, 0)]
  const pTop3 = dist[0] + dist[1] + dist[2]
  const ePrize = expectedPrize(distFull, ladder)
  const threat = beatsMeProbability(finals, meId)
  const rankOf = (id) => ranked.findIndex((e) => e.id === id) + 1
  const prizeNow = ladder.find((l) => l.place === rankOf(meId))?.prize ?? 0
  const firstPrize = ladder.find((l) => l.place === 1)?.prize ?? 0

  // Effort vs probability curve
  const e50 = extraFor(finals, meId, 0.5)
  const e80 = extraFor(finals, meId, 0.8)
  const e95 = extraFor(finals, meId, 0.95)
  const maxExtra = Math.max(60, Math.ceil(((e95 ?? e80 ?? 120) * 1.15) / 10) * 10)
  const grid = Array.from({ length: 21 }, (_, i) => Math.round((maxExtra * i) / 20))
  const curve = effortCurve(finals, meId, grid)

  // Projection fan: shared seed so both campaigns share the market factor
  const meFan = simulatePaths({ current: meEnt.current, rate: meEnt.rate, cv: meEnt.cv, hoursLeft, seed: 11 })
  const rivalFan = simulatePaths({ current: topRival.current, rate: topRival.rate, cv: topRival.cv, hoursLeft, seed: 11 })
  const fanX = (h) => now + h * 3_600_000

  // Lead momentum
  const lead = leadSeries(history.samples, meId).filter(([t]) => t >= now - 6 * 3_600_000)
  const leadNow = me.count - Math.max(...ranked.filter((e) => e.id !== meId).slice(0, 1).map((e) => e.count))

  const fmtRate = (r) => `${r >= 10 ? Math.round(r) : r.toFixed(1)}/h`
  const needPace = e80 != null ? meEnt.rate + e80 / Math.max(hoursLeft, 0.25) : null
  const hh = Math.floor(hoursLeft)
  const mm = Math.round((hoursLeft - hh) * 60)

  const verdict =
    pWin >= 0.8 ? ['good', 'You are favourite to win']
      : pWin >= 0.5 ? ['warn', 'Coin-flip leaning your way — keep pushing']
        : pWin >= 0.25 ? ['warn', 'Underdog — a strong push can flip this']
          : ['bad', 'Long shot at #1 — fight for the next prize places'];

  const scenarioChips = [10, 25, 50, 100]
    .map((n) => {
      const p = winProbability(finals, meId, n)
      return `<div class="chip2" style="border-color:${probColor(p)}"><b>+${n}</b><span>supporters now</span><strong style="color:${probColor(p)}">${pct(p)}</strong></div>`
    })
    .join('')

  const threatRows = rivals
    .slice(0, 5)
    .map((r) => {
      const ent = entities.find((e) => e.id === r.id)
      const p = threat.get(r.id) ?? 0
      const rank = rankOf(r.id)
      return `<div class="threat">
        <div class="threat__top"><span class="threat__name">#${rank} ${esc(nameOf(r.id))}</span><b style="color:${p > 0.5 ? 'var(--bad)' : p > 0.2 ? 'var(--warn)' : 'var(--good)'}">${pct(p)} finish ahead</b></div>
        <div class="threat__bar"><i style="width:${Math.max(1, p * 100)}%;background:${p > 0.5 ? 'var(--bad)' : p > 0.2 ? 'var(--warn)' : 'var(--good)'}"></i></div>
        <div class="threat__meta">${int.format(r.count)} now · pace ${fmtRate(ent.rate)} · likely final ${int.format(Math.round(ent.current + ent.rate * hoursLeft))}</div>
      </div>`
    })
    .join('')

  const paceMax = Math.max(meEnt.rate, topRival.rate, needPace ?? 0, 1)
  const paceBar = (label, value, color) =>
    `<div class="pace"><span class="pace__lbl">${label}</span><span class="pace__track"><i style="width:${(value / paceMax) * 100}%;background:${color}"></i></span><b>${fmtRate(value)}</b></div>`

  const nextPower = (powerHours ?? []).map((p) => ({ ...p, t: new Date(p.startIso).getTime() })).find((p) => p.t + 3_600_000 > now)
  const powerCard = nextPower
    ? `<div class="power">⚡ <b>${esc(nextPower.label)}</b> ${nextPower.t > now ? `starts at <b>${clock(nextPower.t)}</b> your time (in ${Math.max(1, Math.round((nextPower.t - now) / 60_000))} min)` : 'is <b>running now</b>'}.
        LaunchGood awards a prize for the most raised in that hour, so schedule your biggest push there — extra donors help this race too.</div>`
    : ''

  const plan = []
  if (pWin >= 0.5) {
    plan.push(`<b>Defend the lead.</b> You are ${leadNow >= 0 ? `${int.format(leadNow)} ahead` : `${int.format(-leadNow)} behind`}; your win chance is ${pct(pWin)}. Keep sharing in the next hour — leads can evaporate in minutes.`)
  } else {
    plan.push(`<b>Close the gap.</b> You are ${leadNow >= 0 ? `${int.format(leadNow)} ahead` : `${int.format(-leadNow)} behind`} #${leadNow >= 0 ? 2 : 1}. Each extra supporter now moves your win chance — see the effort curve.`)
  }
  if (e80 != null && e80 > 0) {
    plan.push(`<b>Target for 80% confidence:</b> about <b>${int.format(e80)} extra supporters</b> beyond your usual pace${avgGift ? ` (≈ ${usd0.format(e80 * avgGift)} at your ${usd0.format(avgGift)} average gift)` : ''}. That is ~${fmtRate(e80 / Math.max(hoursLeft, 0.25))} on top of your ${fmtRate(meEnt.rate)}.`)
  } else if (e80 === 0) {
    plan.push('<b>You are already above 80%.</b> Stay consistent and watch the lead graph.')
  }
  const worst = [...threat.entries()].sort((a, b) => b[1] - a[1])[0]
  if (worst) plan.push(`<b>Watch ${esc(nameOf(worst[0]))}</b> — ${pct(worst[1])} chance they finish at or above you.`)
  plan.push('<b>Ask for many small gifts, not a few big ones.</b> This contest counts supporters, so a €1–5 gift from a new person is worth as much as a large donation.')
  plan.push(`<b>Final-hour surge.</b> Hold a share for the last 60–90 minutes${hoursLeft > 2 ? ` (from ${clock(competition.endAt - 90 * 60_000)})` : ' — it is now'}; rivals cannot react fast enough to a late wave of donors.`)

  root.innerHTML = `
    <div class="s-head">
      <div><h1>🧠 Strategy · Most supporters</h1>
      <p class="muted">${hh}h ${mm}m left · ${int.format(SIMS)} simulated finishes · pace data: ${coverage >= 5 ? `${coverage} min of live samples` : 'average since start (live samples building up)'}</p></div>
      <div class="verdict verdict--${verdict[0]}">${verdict[1]}</div>
    </div>

    <div class="s-grid">
      <section class="scard s-win">
        <h2>Win vs loss probability</h2>
        <div class="s-win__row">
          ${donut(pWin, 'chance of #1')}
          <div class="s-win__side">
            <div class="wl"><i style="width:${pWin * 100}%"></i></div>
            <div class="wl__legend"><span class="win">🏆 Win ${pct(pWin)}</span><span class="loss">Lose ${pct(1 - pWin)}</span></div>
            <ul class="kv">
              <li><span>Top 3 finish</span><b>${pct(pTop3)}</b></li>
              <li><span>Expected prize</span><b>${usd0.format(ePrize)}</b></li>
              <li><span>${rankOf(meId) === 1 ? 'If you slip to #2' : 'Prize now → if #1'}</span><b>${rankOf(meId) === 1 ? usd0.format(ladder.find((l) => l.place === 2)?.prize ?? 0) : `${usd0.format(prizeNow)} → ${usd0.format(firstPrize)}`}</b></li>
            </ul>
          </div>
        </div>
      </section>

      <section class="scard s-rank">
        <h2>Where you will probably finish</h2>
        ${rankBars(dist, ladder)}
        <p class="muted small">Bars = probability of each final rank. Under each: the prize for that place.</p>
      </section>

      <section class="scard s-wide">
        <h2>Projected supporters until the end</h2>
        ${chart({
          series: [
            { pts: meFan.map((p) => [fanX(p.h), p.p50]), color: '#3ecf8e', width: 3 },
            { pts: rivalFan.map((p) => [fanX(p.h), p.p50]), color: '#ff6b6b', width: 2.5, dash: '6 4' },
          ],
          bands: [
            { pts: meFan.map((p) => [fanX(p.h), p.p10, p.p90]), color: '#3ecf8e' },
            { pts: rivalFan.map((p) => [fanX(p.h), p.p10, p.p90]), color: '#ff6b6b' },
          ],
          xTicks: [0, 0.25, 0.5, 0.75, 1].map((f) => [fanX(hoursLeft * f), clock(fanX(hoursLeft * f))]),
          yFmt: (v) => int.format(Math.round(v)),
        })}
        <div class="legend2"><span><i class="sw" style="background:#3ecf8e"></i>You (median, 80% range)</span>
          <span><i class="sw" style="background:#ff6b6b"></i>#${rankOf(topRival.id)} ${esc(nameOf(topRival.id))}</span></div>
        <p class="muted small">Where the lines overlap, the race is genuinely open.</p>
      </section>

      <section class="scard s-wide">
        <h2>Effort → win probability</h2>
        ${chart({
          series: [{ pts: curve.map((c) => [c.extra, c.p * 100]), color: '#f2a531', width: 3 }],
          yMin: 0,
          yMax: 100,
          xTicks: [0, 0.25, 0.5, 0.75, 1].map((f) => [maxExtra * f, `+${Math.round(maxExtra * f)}`]),
          yFmt: (v) => `${Math.round(v)}%`,
          hLines: [{ y: 80, color: '#3ecf8e', label: '80%' }, { y: 50, color: '#a3a3a3', label: '50%' }],
          vLines: e80 ? [{ x: Math.min(e80, maxExtra), color: '#3ecf8e', label: `+${e80} for 80%` }] : [],
        })}
        <div class="chips2">${scenarioChips}</div>
        <p class="muted small">x = extra supporters you add on top of your normal pace. The curve flattens: the first supporters matter most.</p>
      </section>

      <section class="scard">
        <h2>Who can beat you</h2>
        ${threatRows}
      </section>

      <section class="scard">
        <h2>Pace needed (supporters / hour)</h2>
        ${paceBar('You now', meEnt.rate, 'var(--accent-2)')}
        ${paceBar(`#${rankOf(topRival.id)} rival`, topRival.rate, 'var(--bad)')}
        ${needPace != null ? paceBar('Target for 80%', needPace, 'var(--good)') : ''}
        <p class="muted small">Pace = recent live speed blended with the average since the contest began.</p>
        ${powerCard}
      </section>

      <section class="scard s-wide">
        <h2>Lead over the best rival (last 6 hours)</h2>
        ${lead.length > 2
          ? chart({
              series: [{ pts: lead, color: '#f2a531', width: 2.5 }],
              zero: true,
              xTicks: [0, 0.5, 1].map((f) => {
                const t = lead[0][0] + (lead[lead.length - 1][0] - lead[0][0]) * f
                return [t, clock(t)]
              }),
              yFmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`,
              hLines: [{ y: 0, color: '#a3a3a3', label: 'tied' }],
            })
          : '<p class="muted">Lead history builds up while this page is open (a sample every ~15s).</p>'}
        <p class="muted small">Above the line you are #1; below it a rival leads. A rising line means momentum is yours.</p>
      </section>

      <section class="scard s-wide s-plan">
        <h2>🎯 Game plan</h2>
        <ol>${plan.map((p) => `<li>${p}</li>`).join('')}</ol>
      </section>
    </div>

    <details class="assumptions">
      <summary>How these numbers are calculated</summary>
      <p>Each campaign gets new supporters at a random speed. Its expected speed blends its recent pace with its average since the contest began; unknown future swings (night time, shares going viral) are modelled with a wide spread. We simulate ${int.format(SIMS)} possible finishes for you and the top ${TOP_RIVALS} rivals, and count how often you finish first.</p>
      <p>Limits: ties count against you; the "Most supporters" board is estimated from the Most-raised top 100, so campaigns outside it are invisible; pace is only as good as the live data collected so far. Treat percentages as guidance, not guarantees.</p>
    </details>`
}
