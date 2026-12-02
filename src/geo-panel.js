import { analyzeDonors, mergeIntoStore, normalizeCollected, parseDonorCsv, PHASES, pct, phaseAt, placeOf, storeDonations } from './geo.js'

const STORAGE_KEY = 'lgt-donors-v2'
const LEGACY_KEY = 'lgt-donor-csv'
const ALL = 'all'
const LABEL = { asleep: '🌙 Night', morning: '🌅 Morning', afternoon: '☀️ Afternoon', evening: '🌆 Evening' }
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const int = new Intl.NumberFormat('en-US')
const clockText = (hour) => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
const $ = (id) => document.getElementById(id)

/* ---------------- storage ---------------- */

let store = { campaigns: {} }
let compareWith = ALL

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* storage unavailable or full: data lasts for this page view only */
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (saved?.campaigns && typeof saved.campaigns === 'object') store = saved
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      store = mergeIntoStore(store, { donations: parseDonorCsv(legacy).donations }).store
      localStorage.removeItem(LEGACY_KEY)
      persist()
    }
  } catch {
    store = { campaigns: {} }
  }
}

function report(msg, tone) {
  const el = $('donor-status')
  el.textContent = msg
  el.className = `small banner--${tone}`
}

/* ---------------- bookmarklet ---------------- */

/**
 * Runs on a LaunchGood campaign page (serialised into a bookmarklet, so it
 * must be self-contained). Reads the supporter list the page embeds, keeps
 * only donation ID, location, currency, amount and time (never names), and
 * opens the tracker with the data in the URL hash, which is never sent to a server.
 */
function collector(trackerUrl) {
  try {
    if (!/(^|\.)launchgood\.com$/.test(location.hostname)) throw new Error('Open a LaunchGood campaign page first, then click this bookmark.')
    let t = ''
    for (const s of document.scripts) {
      const x = s.textContent
      if (x.startsWith('self.__next_f.push(')) {
        try {
          t += JSON.parse(x.slice(19, x.lastIndexOf(')')))[1] || ''
        } catch (_) {
          /* not a flight-data chunk */
        }
      }
    }
    const i = t.indexOf('"supporters":{"count":')
    if (i < 0) throw new Error('No supporter list found. Reload the campaign page (F5) and click the bookmark again.')
    const a = t.indexOf('"donors":[', i) + 9
    let depth = 0
    let e = a
    for (; e < t.length; e++) {
      if (t[e] === '[') depth++
      else if (t[e] === ']' && --depth === 0) break
    }
    const donors = JSON.parse(t.slice(a, e + 1)).map((r) => [r.DonationID, r.Location, r.CurrencyCode, r.Amount, r.Date])
    const id = (t.match(/"campaignId":(\d+)/) || [])[1]
    if (!id) throw new Error('Campaign ID not found on this page.')
    const payload = { v: 1, c: Number(id), n: document.title.split(' | ')[0], s: Number(t.slice(i).match(/"count":(\d+)/)[1]), d: donors }
    let bin = ''
    for (const b of new TextEncoder().encode(JSON.stringify(payload))) bin += String.fromCharCode(b)
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    window.open(trackerUrl + '#import=' + b64, 'lgtracker')
  } catch (err) {
    alert('Collect donors: ' + err.message)
  }
}

const bookmarkletHref = () =>
  `javascript:(${collector.toString()})(${JSON.stringify(location.origin + location.pathname + location.search)});void 0`

function decodePayload(b64) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))))
}

/**
 * Handles `#import=…` from the bookmarklet: merges the donors into this
 * campaign's list and clears the hash. Returns true when the hash was an import.
 */
export function handleImportHash() {
  const hash = location.hash
  if (!hash.startsWith('#import=')) return false
  history.replaceState(null, '', `${location.pathname}${location.search}#strategy`)
  let collected = null
  try {
    collected = normalizeCollected(decodePayload(hash.slice(8)))
  } catch {
    collected = null
  }
  if (!collected) {
    report('The donor data from the bookmark could not be read. Reload the campaign page and try again.', 'warn')
    return true
  }
  const { store: next, added } = mergeIntoStore(store, collected)
  store = next
  persist()
  const c = store.campaigns[collected.campaign]
  const have = Object.keys(c.donations).length
  report(
    `Collected "${collected.title || `Campaign #${collected.campaign}`}": ${added} new of ${collected.donations.length} donors on the page. ` +
      `Now ${int.format(have)}${c.count ? ` of ${int.format(c.count)}` : ''} supporters stored. Click the bookmark again later to add newer donors.`,
    'ok',
  )
  return true
}

/* ---------------- controls (static markup, survives re-renders) ---------------- */

export function initDonorImport({ onChange }) {
  load()
  const link = $('collector')
  link.href = bookmarkletHref()
  link.addEventListener('click', (e) => {
    e.preventDefault()
    report('Drag "⭐ Collect donors" to your bookmarks bar, open any LaunchGood campaign page, and click the bookmark there.', 'warn')
  })

  $('geo-compare').addEventListener('change', (e) => {
    compareWith = e.target.value
    onChange()
  })

  $('donor-save').addEventListener('click', () => {
    const { donations, errors, skipped } = parseDonorCsv($('donor-csv').value)
    if (!donations.length) {
      report(errors[0] ?? 'No valid rows found.', 'warn')
      return
    }
    const { store: next, added } = mergeIntoStore(store, { donations })
    store = next
    persist()
    const skipNote = skipped ? ` Skipped ${skipped} invalid row${skipped === 1 ? '' : 's'}${errors[0] ? ` (${errors[0]})` : ''}.` : ''
    report(`Added ${int.format(added)} new donations (${int.format(donations.length - added)} already stored).${skipNote}`, skipped ? 'warn' : 'ok')
    $('donor-csv').value = ''
    onChange()
  })

  $('donor-clear').addEventListener('click', () => {
    if (!confirm('Delete all collected donor lists from this device?')) return
    store = { campaigns: {} }
    compareWith = ALL
    persist()
    report('All donor lists cleared from this device.', 'ok')
    onChange()
  })

  $('donor-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0]
    if (file) $('donor-csv').value = await file.text()
    e.target.value = ''
  })
}

let pickerSignature = ''

/** Rebuilds the campaign picker only when the list changes, so an open dropdown is not reset. */
function syncPicker(myId, label) {
  const ids = Object.keys(store.campaigns).map(Number).filter((id) => id !== myId)
  if (compareWith !== ALL && !ids.includes(Number(compareWith))) compareWith = ALL
  const options = [
    [ALL, `All rivals pooled (${ids.length})`],
    ...ids
      .map((id) => {
        const c = store.campaigns[id]
        const n = Object.keys(c.donations).length
        return [String(id), `${label(id)} — ${int.format(n)}${c.count ? ` of ${int.format(c.count)}` : ''} donors`]
      })
      .sort((x, y) => x[1].localeCompare(y[1])),
  ]
  const signature = JSON.stringify(options)
  const select = $('geo-compare')
  if (signature !== pickerSignature) {
    pickerSignature = signature
    select.innerHTML = options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')
  }
  select.value = String(compareWith)
  select.disabled = ids.length === 0
}

/* ---------------- rendering ---------------- */

function donorList(id, label) {
  const c = store.campaigns[id]
  if (!c) return ''
  const rows = Object.values(c.donations)
    .sort((x, y) => y.ts - x.ts)
    .slice(0, 30)
    .map((d) => {
      const place = placeOf(d)
      const local = phaseAt(place.tz, d.ts)
      return `<tr>
        <td>${new Date(d.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
        <td>${esc(place.label)}</td>
        <td>${clockText(local.hour)} ${LABEL[local.phase]}</td>
        <td>${d.amount ? `${int.format(d.amount)} ${esc(d.currency)}` : esc(d.currency) || '—'}</td>
      </tr>`
    })
    .join('')
  const have = Object.keys(c.donations).length
  return `<section class="scard s-wide">
    <h2>📋 Donor list · ${esc(label(id))}</h2>
    <p class="muted small">${int.format(have)}${c.count ? ` of ${int.format(c.count)}` : ''} supporters collected · last collected ${new Date(c.updatedAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}. Newest 30 shown; "local time" is the donor's clock when they gave.</p>
    <div class="tablewrap"><table class="geo">
      <thead><tr><th>Given (your time)</th><th>Where</th><th>Their local time</th><th>Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`
}

/** Renders the country, time-of-day and competitor analysis into `root`. */
export function renderGeo(root, { myId, nameOf, now = Date.now() }) {
  const label = (id) => {
    const n = nameOf(id)
    return /^Campaign #/.test(n) && store.campaigns[id]?.title ? store.campaigns[id].title : n
  }
  syncPicker(myId, label)

  const all = storeDonations(store)
  if (!all.length) {
    root.innerHTML = `<section class="scard s-wide">
      <h2>🌍 Donor locations &amp; time zones</h2>
      <p class="muted">No donor lists yet. Drag <b>⭐ Collect donors</b> (above) to your bookmarks bar, open your campaign and each rival's campaign on LaunchGood, and click the bookmark on each page. Every click adds that campaign's latest donors (country, currency, amount, time) to its own list here.</p>
    </section>`
    return
  }

  const selected = compareWith === ALL ? null : Number(compareWith)
  const donations = selected == null ? all : all.filter((d) => d.campaign === myId || d.campaign === selected)
  const rivalName = selected == null ? 'Rivals' : label(selected)
  const a = analyzeDonors({ donations, myId, now, nameOf: label, rivalLabel: rivalName })
  const bar = (shares) =>
    `<div class="phasebar">${PHASES.map((p) => `<i class="ph ph--${p}" style="width:${shares[p] * 100}%" title="${LABEL[p]} ${pct(shares[p])}"></i>`).join('')}</div>`
  const legend = `<div class="legend2">${PHASES.map((p) => `<span><i class="sw ph--${p}"></i>${LABEL[p]}</span>`).join('')}</div>`

  const campaigns = [a.mine, ...a.rivals]
    .map((c) => `<li class="phrow">
      <span class="phrow__name">${c.id === myId ? '⭐ ' : ''}${esc(label(c.id))}</span>
      <span class="muted small">${int.format(c.total)} donors</span>
      ${bar(c.nowShare)}
      <span class="small">${pct(c.nowShare.asleep)} asleep · ${pct(c.nowShare.evening)} evening</span>
    </li>`)
    .join('')

  const countryRows = a.countries
    .slice(0, 25)
    .map((r) => {
      const status =
        r.now.phase === 'asleep'
          ? `🌙 Night · evening in ${Math.round(r.now.hoursToEvening)} h`
          : r.now.phase === 'evening' ? '🌆 Evening · ask now' : `${LABEL[r.now.phase]} · ask now`
      const gapCls = r.gap > 0.005 ? 'bad' : r.gap < -0.005 ? 'good' : ''
      return `<tr>
        <td>${esc(r.name)}</td>
        <td>${int.format(r.myCount)} <span class="muted">(${pct(r.myShare)})</span></td>
        <td>${r.rivalCount ? pct(r.rivalShare) : '—'}</td>
        <td class="${gapCls}">${r.rivalCount ? `${r.gap > 0 ? '+' : ''}${Math.round(r.gap * 100)} pts` : '—'}</td>
        <td>${clockText(r.now.hour)}</td>
        <td>${status}</td>
      </tr>`
    })
    .join('')

  const opps = a.opportunities.length
    ? `<ol class="opps">${a.opportunities
        .map((r) => `<li><b>${esc(r.name)}</b> — ${esc(rivalName)} ${pct(r.rivalShare)}, you ${pct(r.myShare)} · ${LABEL[r.now.phase]}${
          r.now.phase === 'asleep' ? ` · evening in ${Math.round(r.now.hoursToEvening)} h` : ''
        }</li>`)
        .join('')}</ol>`
    : '<p class="muted small">No country where rivals are clearly ahead of you yet.</p>'

  const recs = `<ol class="recs">${a.recommendations
    .map((r) => `<li class="rec rec--${r.tone}">${esc(r.text)}</li>`)
    .join('')}</ol>`

  const areaBars = a.countries
    .filter((r) => r.myCount > 0)
    .sort((x, y) => y.myCount - x.myCount)
    .map((r) => `<div class="cbar">
        <i style="width:${(r.myShare * 100).toFixed(1)}%"></i>
        <span>${esc(r.name)}</span>
        <b>${pct(r.myShare)} · ${int.format(r.myCount)} donor${r.myCount === 1 ? '' : 's'}${r.rivalCount ? ` · ${esc(rivalName)} ${pct(r.rivalShare)}` : ''}</b>
      </div>`)
    .join('')

  root.innerHTML = `
    <section class="scard s-wide">
      <h2>🌍 Right now around the world</h2>
      <p class="muted small">Each supporter's local clock at ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} on this device. Night = 22:00–06:00 local, evening = 18:00–22:00 local.</p>
      ${legend}
      <ul class="phlist">${campaigns}</ul>
    </section>

    <section class="scard s-wide">
      <h2>📊 Where your donors come from (by area)</h2>
      ${areaBars || '<p class="muted small">No donors for your campaign yet: click the bookmark on your own campaign page.</p>'}
      <p class="muted small">Area = the donor's country when the export has one, otherwise the area of their currency (EUR = eurozone, GBP = UK, USD = US). A currency shows where the money came from, not where the person lives; pay-in currency can differ from residence.</p>
    </section>

    <section class="scard s-wide">
      <h2>🗺️ Countries: where supporters are and when to ask</h2>
      <div class="tablewrap"><table class="geo">
        <thead><tr><th>Country</th><th>Your supporters</th><th>${esc(rivalName)} share</th><th>Gap</th><th>Local time</th><th>When to ask</th></tr></thead>
        <tbody>${countryRows}</tbody>
      </table></div>
      <p class="muted small">Gap = ${esc(rivalName)} share minus yours (red = ahead of you there). ${selected == null ? 'All collected rival campaigns are pooled; pick one above to compare one-to-one.' : ''}</p>
    </section>

    <section class="scard">
      <h2>🎯 Biggest opportunities</h2>
      ${opps}
      <p class="muted small">Ranked by the gap times how good the local time is to ask (evening = 1, night = 0.1).</p>
    </section>

    <section class="scard">
      <h2>🧭 Strategy from donor locations</h2>
      ${recs}
    </section>

    ${donorList(selected ?? myId, label)}`
}
