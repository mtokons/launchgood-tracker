import { LOG } from './logconfig.js'
import { lockoutSeconds, verifyLogin } from './auth.js'
import { remoteAdd, remoteList, remoteSignIn } from './firestore.js'

const LOCAL_KEY = 'lgt.visits.v1'
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* storage unavailable */
    }
  },
}

const session = {
  get: (k) => {
    try {
      return sessionStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      sessionStorage.setItem(k, v)
    } catch {
      /* storage unavailable */
    }
  },
}

/* ---------------- recording ---------------- */

function browserName() {
  const ua = navigator.userAgent
  if (/Edg\//.test(ua)) return 'Edge'
  if (/OPR\/|Opera/.test(ua)) return 'Opera'
  if (/Firefox\//.test(ua)) return 'Firefox'
  if (/Chrome\//.test(ua)) return 'Chrome'
  if (/Safari\//.test(ua)) return 'Safari'
  return 'Other'
}

const deviceType = () => (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop')

async function lookupLocation() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  const fallback = { country: '', countryCode: '', region: '', city: tz.split('/')[1]?.replace(/_/g, ' ') ?? '', tz }
  if (!LOG.geoLookupUrl) return fallback
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(LOG.geoLookupUrl, { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) return fallback
    const g = await res.json()
    // Deliberately drop `g.ip`: only coarse location is kept.
    return {
      country: g.country ?? '',
      countryCode: g.country_code ?? '',
      region: g.region ?? '',
      city: g.city ?? fallback.city,
      tz: g.timezone ?? tz,
    }
  } catch {
    return fallback
  }
}

function refererHost() {
  try {
    return document.referrer ? new URL(document.referrer).hostname : ''
  } catch {
    return ''
  }
}

function addLocal(visit) {
  let list = []
  try {
    list = JSON.parse(store.get(LOCAL_KEY) ?? '[]')
  } catch {
    list = []
  }
  list.unshift(visit)
  store.set(LOCAL_KEY, JSON.stringify(list.slice(0, LOG.maxLocalVisits)))
}

/** Records one visit per browser session. The owner's own visits are skipped. */
export async function recordVisit() {
  if (store.get('lgt.owner') === '1' || session.get('lgt.logged')) return
  session.set('lgt.logged', '1')

  const loc = await lookupLocation()
  const params = new URLSearchParams(location.search)
  const visit = {
    ts: Date.now(),
    ...loc,
    lang: navigator.language ?? '',
    device: deviceType(),
    browser: browserName(),
    referrer: refererHost(),
    returning: store.get('lgt.seen') === '1',
    source: params.get('src') ?? params.get('utm_source') ?? '',
  }
  store.set('lgt.seen', '1')

  if (LOG.firebase) {
    remoteAdd(LOG.firebase, visit).catch(() => {})
  } else {
    addLocal(visit)
  }
}

/* ---------------- access ---------------- */

let remoteAuth = null // { idToken, expiresAt }
let failures = 0
let lockedUntil = 0

export function isUnlocked() {
  if (LOG.firebase) return Boolean(remoteAuth && remoteAuth.expiresAt > Date.now())
  return session.get('lgt.unlocked') === '1'
}

export const lock = () => {
  remoteAuth = null
  session.set('lgt.unlocked', '0')
}

async function unlock(user, password) {
  if (LOG.firebase) {
    remoteAuth = await remoteSignIn(LOG.firebase, `${user.trim()}@${LOG.firebase.emailDomain}`, password)
  } else if (!(await verifyLogin({ user, password, expectedUser: LOG.user, salt: LOG.salt, hash: LOG.hash, iterations: LOG.iterations }))) {
    throw new Error('Wrong user or password')
  }
  session.set('lgt.unlocked', '1')
  store.set('lgt.owner', '1') // stop logging your own visits on this device
}

async function loadVisits() {
  if (LOG.firebase) return remoteList(LOG.firebase, remoteAuth.idToken)
  try {
    return JSON.parse(store.get(LOCAL_KEY) ?? '[]')
  } catch {
    return []
  }
}

/* ---------------- rendering ---------------- */

const flag = (code) =>
  /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌍'

const place = (v) => [v.city, v.region, v.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || v.tz || 'Unknown'

const csvCell = (v) => {
  const s = String(v ?? '')
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

export function toCsv(rows) {
  const head = ['time', 'city', 'region', 'country', 'timezone', 'language', 'device', 'browser', 'referrer', 'source', 'returning']
  const lines = rows.map((v) =>
    [new Date(v.ts).toISOString(), v.city, v.region, v.country, v.tz, v.lang, v.device, v.browser, v.referrer, v.source, v.returning ? 'yes' : 'no'].map(csvCell).join(','),
  )
  return [head.join(','), ...lines].join('\n')
}

function countBy(rows, fn) {
  const m = new Map()
  for (const r of rows) {
    const k = fn(r)
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m].sort((a, b) => b[1] - a[1])
}

function loginHtml(message = '') {
  return `<form class="login" id="log-form" autocomplete="on">
    <h1>🔒 Visitor log</h1>
    <p class="muted">Private area. Sign in to see who visits this tracker.</p>
    <label>User<input id="log-user" name="username" autocomplete="username" required autocapitalize="none" spellcheck="false" /></label>
    <label>Password<input id="log-pass" name="password" type="password" autocomplete="current-password" required /></label>
    <button class="btn-login" id="log-submit" type="submit">Sign in</button>
    <p class="login__msg" id="log-msg" role="alert">${esc(message)}</p>
  </form>`
}

export function dashboardHtml(rows) {
  const day = 86_400_000
  const now = Date.now()
  const today = rows.filter((r) => now - r.ts < day).length
  const countries = countBy(rows, (r) => r.country || r.tz || 'Unknown')
  const cities = countBy(rows, (r) => place(r))
  const maxC = countries[0]?.[1] ?? 1
  const mobile = rows.filter((r) => r.device === 'Mobile').length
  const returning = rows.filter((r) => r.returning).length
  const mode = LOG.firebase
    ? '<div class="banner banner--ok">Shared log: every visitor is recorded to your Firebase database.</div>'
    : '<div class="banner banner--warn">⚠️ This log only contains visits made <b>from this browser</b>. To record all visitors in one place, connect a Firebase project (see README → “Visitor log”).</div>'

  return `<div class="log">
    <div class="log__head"><h1>🔒 Visitor log</h1>
      <div class="log__actions">
        <button class="btn2" id="log-refresh" type="button">↻ Refresh</button>
        <button class="btn2" id="log-csv" type="button">⬇ CSV</button>
        <button class="btn2" id="log-lock" type="button">Lock</button>
      </div></div>
    ${mode}
    <div class="lstats">
      <div><b>${rows.length}</b><span>visits</span></div>
      <div><b>${today}</b><span>last 24 h</span></div>
      <div><b>${countries.length}</b><span>countries</span></div>
      <div><b>${rows.length ? Math.round((mobile / rows.length) * 100) : 0}%</b><span>mobile</span></div>
      <div><b>${rows.length ? Math.round((returning / rows.length) * 100) : 0}%</b><span>returning</span></div>
    </div>
    <div class="log__cols">
      <section class="scard"><h2>Top countries</h2>
        ${countries.slice(0, 8).map(([name, n]) => `<div class="cbar"><span>${esc(name)}</span><i style="width:${(n / maxC) * 100}%"></i><b>${n}</b></div>`).join('') || '<p class="muted">No visits yet.</p>'}
      </section>
      <section class="scard"><h2>Top places</h2>
        ${cities.slice(0, 8).map(([name, n]) => `<div class="cbar"><span>${esc(name)}</span><i style="width:${(n / (cities[0]?.[1] ?? 1)) * 100}%"></i><b>${n}</b></div>`).join('') || '<p class="muted">No visits yet.</p>'}
      </section>
    </div>
    <section class="scard"><h2>Latest visits</h2>
      <div class="tablewrap"><table><thead><tr><th>Time</th><th>Location</th><th>Device</th><th>Browser</th><th>From</th><th>Lang</th></tr></thead>
      <tbody>${rows
        .slice(0, 200)
        .map(
          (v) => `<tr><td>${esc(new Date(v.ts).toLocaleString())}</td>
          <td>${flag(v.countryCode)} ${esc(place(v))}${v.returning ? ' <span class="tag-ret">returning</span>' : ''}</td>
          <td>${esc(v.device)}</td><td>${esc(v.browser)}</td><td>${esc(v.source || v.referrer || 'direct')}</td><td>${esc(v.lang)}</td></tr>`,
        )
        .join('') || '<tr><td colspan="6" class="muted">No visits recorded yet.</td></tr>'}</tbody></table></div>
    </section>
    <p class="muted small">Privacy: the log stores approximate location (city / country), device and browser type — never IP addresses. Mention this to visitors if you share the link widely.</p>
  </div>`
}

export async function renderLog(root) {
  if (!isUnlocked()) {
    root.innerHTML = loginHtml()
    bindLogin(root)
    return
  }
  root.innerHTML = '<p class="muted pad">Loading…</p>'
  try {
    const rows = (await loadVisits()).sort((a, b) => b.ts - a.ts)
    root.innerHTML = dashboardHtml(rows)
    root.querySelector('#log-lock').onclick = () => {
      lock()
      renderLog(root)
    }
    root.querySelector('#log-refresh').onclick = () => renderLog(root)
    root.querySelector('#log-csv').onclick = () => {
      const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: `visits-${new Date().toISOString().slice(0, 10)}.csv` })
      a.click()
      URL.revokeObjectURL(url)
    }
  } catch (err) {
    lock()
    root.innerHTML = loginHtml(err.message || 'Session expired. Sign in again.')
    bindLogin(root)
  }
}

function bindLogin(root) {
  const form = root.querySelector('#log-form')
  const msg = root.querySelector('#log-msg')
  const btn = root.querySelector('#log-submit')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const wait = Math.ceil((lockedUntil - Date.now()) / 1000)
    if (wait > 0) {
      msg.textContent = `Too many attempts. Wait ${wait}s.`
      return
    }
    btn.disabled = true
    msg.textContent = 'Checking…'
    try {
      await unlock(form.querySelector('#log-user').value, form.querySelector('#log-pass').value)
      failures = 0
      renderLog(root)
    } catch (err) {
      failures += 1
      lockedUntil = Date.now() + lockoutSeconds(failures) * 1000
      msg.textContent = `${err.message}.${failures > 1 ? ` Next try in ${lockoutSeconds(failures)}s.` : ''}`
      form.querySelector('#log-pass').value = ''
      btn.disabled = false
    }
  })
}
