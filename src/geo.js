/**
 * Donor-location analysis for the Strategy tab: where supporters live, whether
 * it is night, morning, afternoon or evening there right now, and how the
 * campaign compares with its rivals. Pure functions only (no DOM).
 *
 * LaunchGood's public stream has no donor countries, so donations come from a
 * donor export pasted by the owner: campaign,country,timestamp,amount
 */

// ISO country code -> display name and the main time zone used for its clock.
export const COUNTRIES = {
  AE: { name: 'United Arab Emirates', tz: 'Asia/Dubai' },
  AF: { name: 'Afghanistan', tz: 'Asia/Kabul' },
  AR: { name: 'Argentina', tz: 'America/Argentina/Buenos_Aires' },
  AT: { name: 'Austria', tz: 'Europe/Vienna' },
  AU: { name: 'Australia', tz: 'Australia/Sydney' },
  BD: { name: 'Bangladesh', tz: 'Asia/Dhaka' },
  BE: { name: 'Belgium', tz: 'Europe/Brussels' },
  BH: { name: 'Bahrain', tz: 'Asia/Bahrain' },
  BR: { name: 'Brazil', tz: 'America/Sao_Paulo' },
  CA: { name: 'Canada', tz: 'America/Toronto' },
  CH: { name: 'Switzerland', tz: 'Europe/Zurich' },
  CN: { name: 'China', tz: 'Asia/Shanghai' },
  CZ: { name: 'Czechia', tz: 'Europe/Prague' },
  DE: { name: 'Germany', tz: 'Europe/Berlin' },
  DK: { name: 'Denmark', tz: 'Europe/Copenhagen' },
  DZ: { name: 'Algeria', tz: 'Africa/Algiers' },
  EG: { name: 'Egypt', tz: 'Africa/Cairo' },
  ES: { name: 'Spain', tz: 'Europe/Madrid' },
  FI: { name: 'Finland', tz: 'Europe/Helsinki' },
  FR: { name: 'France', tz: 'Europe/Paris' },
  GB: { name: 'United Kingdom', tz: 'Europe/London' },
  GH: { name: 'Ghana', tz: 'Africa/Accra' },
  GR: { name: 'Greece', tz: 'Europe/Athens' },
  HK: { name: 'Hong Kong', tz: 'Asia/Hong_Kong' },
  ID: { name: 'Indonesia', tz: 'Asia/Jakarta' },
  IE: { name: 'Ireland', tz: 'Europe/Dublin' },
  IN: { name: 'India', tz: 'Asia/Kolkata' },
  IQ: { name: 'Iraq', tz: 'Asia/Baghdad' },
  IR: { name: 'Iran', tz: 'Asia/Tehran' },
  IT: { name: 'Italy', tz: 'Europe/Rome' },
  JO: { name: 'Jordan', tz: 'Asia/Amman' },
  JP: { name: 'Japan', tz: 'Asia/Tokyo' },
  KE: { name: 'Kenya', tz: 'Africa/Nairobi' },
  KW: { name: 'Kuwait', tz: 'Asia/Kuwait' },
  LB: { name: 'Lebanon', tz: 'Asia/Beirut' },
  MA: { name: 'Morocco', tz: 'Africa/Casablanca' },
  MX: { name: 'Mexico', tz: 'America/Mexico_City' },
  MY: { name: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  NG: { name: 'Nigeria', tz: 'Africa/Lagos' },
  NL: { name: 'Netherlands', tz: 'Europe/Amsterdam' },
  NO: { name: 'Norway', tz: 'Europe/Oslo' },
  NZ: { name: 'New Zealand', tz: 'Pacific/Auckland' },
  OM: { name: 'Oman', tz: 'Asia/Muscat' },
  PH: { name: 'Philippines', tz: 'Asia/Manila' },
  PK: { name: 'Pakistan', tz: 'Asia/Karachi' },
  PL: { name: 'Poland', tz: 'Europe/Warsaw' },
  PS: { name: 'Palestine', tz: 'Asia/Gaza' },
  QA: { name: 'Qatar', tz: 'Asia/Qatar' },
  RU: { name: 'Russia', tz: 'Europe/Moscow' },
  SA: { name: 'Saudi Arabia', tz: 'Asia/Riyadh' },
  SE: { name: 'Sweden', tz: 'Europe/Stockholm' },
  SG: { name: 'Singapore', tz: 'Asia/Singapore' },
  SO: { name: 'Somalia', tz: 'Africa/Mogadishu' },
  SY: { name: 'Syria', tz: 'Asia/Damascus' },
  TR: { name: 'Türkiye', tz: 'Europe/Istanbul' },
  TH: { name: 'Thailand', tz: 'Asia/Bangkok' },
  TN: { name: 'Tunisia', tz: 'Africa/Tunis' },
  US: { name: 'United States', tz: 'America/New_York' },
  ZA: { name: 'South Africa', tz: 'Africa/Johannesburg' },
}

const NAME_ALIASES = { usa: 'US', uk: 'GB', uae: 'AE', england: 'GB', 'great britain': 'GB', 'united states of america': 'US', deutschland: 'DE', turkey: 'TR' }
const NAME_TO_CODE = new Map([
  ...Object.entries(COUNTRIES).map(([code, c]) => [c.name.toLowerCase(), code]),
  ...Object.entries(NAME_ALIASES),
])

// Donation currency -> the area it mainly comes from, with a representative clock.
// A currency is only a proxy: a euro gift may come from any eurozone country.
export const CURRENCY_AREAS = {
  EUR: { area: 'Eurozone (EUR)', tz: 'Europe/Berlin' },
  GBP: { code: 'GB', area: 'United Kingdom (GBP)', tz: 'Europe/London' },
  USD: { area: 'United States / USD area', tz: 'America/New_York' },
  CAD: { code: 'CA', area: 'Canada (CAD)', tz: 'America/Toronto' },
  AUD: { code: 'AU', area: 'Australia (AUD)', tz: 'Australia/Sydney' },
  NZD: { code: 'NZ', area: 'New Zealand (NZD)', tz: 'Pacific/Auckland' },
  CHF: { code: 'CH', area: 'Switzerland (CHF)', tz: 'Europe/Zurich' },
  SEK: { code: 'SE', area: 'Sweden (SEK)', tz: 'Europe/Stockholm' },
  NOK: { code: 'NO', area: 'Norway (NOK)', tz: 'Europe/Oslo' },
  DKK: { code: 'DK', area: 'Denmark (DKK)', tz: 'Europe/Copenhagen' },
  AED: { code: 'AE', area: 'UAE (AED)', tz: 'Asia/Dubai' },
  SAR: { code: 'SA', area: 'Saudi Arabia (SAR)', tz: 'Asia/Riyadh' },
  QAR: { code: 'QA', area: 'Qatar (QAR)', tz: 'Asia/Qatar' },
  KWD: { code: 'KW', area: 'Kuwait (KWD)', tz: 'Asia/Kuwait' },
  PKR: { code: 'PK', area: 'Pakistan (PKR)', tz: 'Asia/Karachi' },
  INR: { code: 'IN', area: 'India (INR)', tz: 'Asia/Kolkata' },
  MYR: { code: 'MY', area: 'Malaysia (MYR)', tz: 'Asia/Kuala_Lumpur' },
  IDR: { code: 'ID', area: 'Indonesia (IDR)', tz: 'Asia/Jakarta' },
  ZAR: { code: 'ZA', area: 'South Africa (ZAR)', tz: 'Africa/Johannesburg' },
  TRY: { code: 'TR', area: 'Türkiye (TRY)', tz: 'Europe/Istanbul' },
}

export const PHASES = ['asleep', 'morning', 'afternoon', 'evening']
// How good a time it is to ask people for a gift in that phase (1 = best).
const FIT = { evening: 1, afternoon: 0.8, morning: 0.7, asleep: 0.1 }
const EVENING_START = 18
const MAX_ROWS = 50_000

const emptyPhases = () => ({ asleep: 0, morning: 0, afternoon: 0, evening: 0 })
const share = (counts, total) => {
  const out = emptyPhases()
  for (const p of PHASES) out[p] = total > 0 ? counts[p] / total : 0
  return out
}
export const pct = (p) => `${Math.round(p * 100)}%`

/** Country code or name (e.g. "DE", "Germany") -> ISO code, or null. */
export function countryCode(raw) {
  const s = String(raw ?? '').trim()
  if (/^[A-Za-z]{2}$/.test(s) && COUNTRIES[s.toUpperCase()]) return s.toUpperCase()
  return NAME_TO_CODE.get(s.toLowerCase()) ?? null
}

/** Decimal local hour (0–24) in a time zone at the given instant. */
const hourFormats = new Map()
export function localHour(tz, ms) {
  let fmt = hourFormats.get(tz)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    hourFormats.set(tz, fmt)
  }
  const parts = Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, p.value]))
  return (Number(parts.hour) % 24) + Number(parts.minute) / 60
}

export function phaseOf(hour) {
  if (hour >= 22 || hour < 6) return 'asleep'
  if (hour < 12) return 'morning'
  if (hour < 18) return 'afternoon'
  return 'evening'
}

/** Local phase in a time zone at `ms`, with hours until its evening starts. */
export function phaseAt(tz, ms) {
  const hour = localHour(tz, ms)
  const phase = phaseOf(hour)
  return { hour, phase, hoursToEvening: phase === 'evening' ? 0 : (EVENING_START - hour + 24) % 24 }
}

/** Local phase of a country at `ms`, or null for an unknown code. */
export function countryPhase(code, ms) {
  return COUNTRIES[code] ? phaseAt(COUNTRIES[code].tz, ms) : null
}

/**
 * The area a donation is counted in: its country when known, otherwise the
 * area its currency points to. Returns { key, label, tz }.
 */
export function placeOf(d) {
  const code = d.code && COUNTRIES[d.code] ? d.code : CURRENCY_AREAS[d.currency]?.code
  if (code) return { key: code, label: COUNTRIES[code].name, tz: COUNTRIES[code].tz }
  const area = CURRENCY_AREAS[d.currency]
  if (area) return { key: `ccy:${d.currency}`, label: area.area, tz: area.tz }
  return { key: `ccy:${d.currency || '?'}`, label: `Other (${d.currency || 'unknown'})`, tz: 'UTC' }
}

/**
 * Parses a donor export. Required columns: campaign, timestamp, and country
 * and/or currency. Optional: amount. Invalid rows are skipped and reported
 * in `errors`.
 */
export function parseDonorCsv(text, { maxRows = MAX_ROWS } = {}) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const donations = []
  const errors = []
  let skipped = 0
  if (!lines.length) return { donations, errors, skipped }

  const header = lines[0].split(',').map((h) => h.trim().toLowerCase())
  const col = (...names) => header.findIndex((h) => names.includes(h))
  const iCampaign = col('campaign', 'campaign_id')
  const iCountry = col('country', 'country_code')
  const iCurrency = col('currency', 'currency_code')
  const iTime = col('timestamp', 'time', 'datetime', 'date')
  const iAmount = col('amount', 'total', 'value')
  if (iCampaign < 0 || iTime < 0 || (iCountry < 0 && iCurrency < 0)) {
    errors.push('The first line must be a header with campaign, timestamp, and country and/or currency columns.')
    return { donations, errors, skipped: lines.length - 1 }
  }

  const reject = (lineNo, reason) => {
    skipped += 1
    if (errors.length < 5) errors.push(`Line ${lineNo}: ${reason}`)
  }

  for (let i = 1; i < lines.length; i++) {
    const lineNo = i + 1
    if (donations.length >= maxRows) {
      reject(lineNo, `row limit of ${maxRows} reached`)
      break
    }
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'))
    const campaign = Number(cells[iCampaign])
    if (!Number.isInteger(campaign) || campaign <= 0) {
      reject(lineNo, 'campaign must be a positive ID')
      continue
    }
    const rawCountry = iCountry >= 0 ? cells[iCountry] : ''
    const code = rawCountry ? countryCode(rawCountry) : null
    if (rawCountry && !code) {
      reject(lineNo, `unknown country "${rawCountry}"`)
      continue
    }
    const currency = iCurrency >= 0 ? cells[iCurrency].toUpperCase() : ''
    if (!code && !/^[A-Z]{3}$/.test(currency)) {
      reject(lineNo, 'needs a country or a 3-letter currency code')
      continue
    }
    const ts = Date.parse(cells[iTime])
    if (!Number.isFinite(ts)) {
      reject(lineNo, `invalid timestamp "${cells[iTime]}"`)
      continue
    }
    const amount = iAmount >= 0 ? Math.max(0, Number(cells[iAmount]) || 0) : 0
    donations.push({ campaign, code, currency, ts, amount })
  }
  return { donations, errors, skipped }
}


function campaignView(c) {
  return {
    id: c.id,
    total: c.total,
    amount: c.amount,
    nowShare: share(c.nowPhase, c.total),
    giveShare: share(c.giveTime, c.total),
  }
}

const timingText = (row) => {
  if (row.now.phase === 'evening') return 'It is evening there now: ask now.'
  if (row.now.phase === 'asleep') {
    return `It is night there; their evening starts in ${Math.round(row.now.hoursToEvening)} h, so schedule the ask for then.`
  }
  return 'It is daytime there: share now and remind them before 18:00 local time.'
}

/**
 * Compares `myId` with every other campaign in the donations.
 * Rival shares are pooled across all rivals. Returns the per-campaign views,
 * one row per country, the top opportunities and plain-language recommendations.
 */
export function analyzeDonors({ donations, myId, now = Date.now(), nameOf = (id) => `Campaign #${id}`, rivalLabel = 'Rivals' }) {
  const byId = new Map()
  const labels = new Map() // place key -> { label, tz }
  const get = (id) => {
    if (!byId.has(id)) {
      byId.set(id, { id, total: 0, amount: 0, countries: new Map(), nowPhase: emptyPhases(), giveTime: emptyPhases() })
    }
    return byId.get(id)
  }
  for (const d of donations) {
    const c = get(d.campaign)
    const place = placeOf(d)
    labels.set(place.key, { label: place.label, tz: place.tz })
    c.total += 1
    c.amount += d.amount
    const entry = c.countries.get(place.key) ?? { count: 0, amount: 0 }
    entry.count += 1
    entry.amount += d.amount
    c.countries.set(place.key, entry)
    c.nowPhase[phaseAt(place.tz, now).phase] += 1
    c.giveTime[phaseAt(place.tz, d.ts).phase] += 1
  }

  const mineRaw = byId.get(myId) ?? get(myId)
  const rivalsRaw = [...byId.values()].filter((c) => c.id !== myId).sort((a, b) => b.total - a.total)
  const meTotal = mineRaw.total
  const rivalTotal = rivalsRaw.reduce((sum, c) => sum + c.total, 0)
  const rivalCounts = new Map()
  for (const r of rivalsRaw) for (const [key, e] of r.countries) rivalCounts.set(key, (rivalCounts.get(key) ?? 0) + e.count)

  const codes = new Set([...mineRaw.countries.keys(), ...rivalCounts.keys()])
  const countries = [...codes].map((key) => {
    const myCount = mineRaw.countries.get(key)?.count ?? 0
    const rivalCount = rivalCounts.get(key) ?? 0
    const myShare = meTotal ? myCount / meTotal : 0
    const rivalShare = rivalTotal ? rivalCount / rivalTotal : 0
    const gap = rivalShare - myShare
    const { label, tz } = labels.get(key)
    const phase = phaseAt(tz, now)
    return {
      code: key,
      name: label,
      myCount,
      myShare,
      rivalCount,
      rivalShare,
      gap,
      now: phase,
      opportunity: gap > 0 ? gap * FIT[phase.phase] : 0,
    }
  })
  countries.sort((a, b) => b.myCount - a.myCount || b.rivalCount - a.rivalCount)

  const opportunities = countries
    .filter((r) => r.opportunity > 0)
    .sort((a, b) => b.opportunity - a.opportunity)
    .slice(0, 5)

  const mine = campaignView(mineRaw)
  const rivals = rivalsRaw.map(campaignView)
  const recommendations = buildRecommendations({ mine, rivals, countries, opportunities, meTotal, rivalTotal, nameOf, rivalLabel })

  return { hasMine: meTotal > 0, hasRivals: rivalTotal > 0, mine, rivals, countries, opportunities, recommendations }
}

function buildRecommendations({ mine, rivals, countries, opportunities, meTotal, rivalTotal, nameOf, rivalLabel }) {
  const recs = []
  if (!meTotal) return [{ tone: 'info', text: 'No donations for your campaign in the imported data yet.' }]
  if (!rivalTotal) {
    recs.push({ tone: 'info', text: 'Collect donor lists from rival campaigns (bookmark on their pages) to see where they are stronger than you.' })
  }

  if (mine.nowShare.asleep >= 0.25) {
    recs.push({
      tone: 'warn',
      text: `${pct(mine.nowShare.asleep)} of your supporters are in the night right now. Schedule posts and reminders for their evening instead of pushing now.`,
    })
  }
  const eveningNow = countries.filter((r) => r.myCount > 0 && r.now.phase === 'evening')
  if (eveningNow.length) {
    const eveningShare = eveningNow.reduce((s, r) => s + r.myCount, 0) / meTotal
    recs.push({
      tone: 'good',
      text: `It is evening now in ${eveningNow.slice(0, 3).map((r) => r.name).join(', ')} (${pct(eveningShare)} of your supporters). Ask them to give now.`,
    })
  }

  const top = opportunities[0]
  if (top) {
    recs.push({
      tone: 'good',
      text: `Biggest gap: ${top.name}. ${rivalLabel}: ${pct(top.rivalShare)} of supporters there; you: ${pct(top.myShare)}. ${timingText(top)}`,
    })
  }

  const untapped = countries
    .filter((r) => r.myCount === 0 && r.rivalShare >= 0.02 && r.now.phase !== 'asleep')
    .sort((a, b) => b.rivalShare - a.rivalShare)
    .slice(0, 3)
  if (untapped.length) {
    recs.push({
      tone: 'good',
      text: `Untapped and awake: ${untapped.map((r) => `${r.name} (${rivalLabel} ${pct(r.rivalShare)})`).join(', ')}. You have no supporters there yet.`,
    })
  }

  const topRival = rivals[0]
  if (topRival && topRival.nowShare.evening > mine.nowShare.evening + 0.1) {
    recs.push({
      tone: 'warn',
      text: `${nameOf(topRival.id)} has ${pct(topRival.nowShare.evening)} of its supporters in their evening right now versus your ${pct(mine.nowShare.evening)}. Expect its momentum there and answer in the same countries.`,
    })
  }

  if (mine.giveShare.evening >= 0.4) {
    recs.push({
      tone: 'info',
      text: `${pct(mine.giveShare.evening)} of your donations were made in the donor's evening (18:00–22:00 local). Concentrate asks in that window in each country.`,
    })
  }
  return recs
}

/* ---------------- per-campaign donor store ---------------- */

const MAX_COLLECT = 200
const MAX_PER_CAMPAIGN = 20_000

/** LaunchGood donor location "City, Region, Country" -> ISO code, or null. */
export function countryFromLocation(location) {
  const parts = String(location ?? '').split(',').map((p) => p.trim()).filter((p) => p && p !== 'N/A')
  for (let i = parts.length - 1; i >= 0; i--) {
    const code = countryCode(parts[i])
    if (code) return code
  }
  return null
}

/**
 * Validates a payload sent by the "Collect donors" bookmarklet:
 * { v: 1, c: campaignId, n: title, s: supporterCount, d: [[donationId, location, currency, amount, isoDate]] }
 * Returns null when the payload is not usable. Untrusted input: every field is checked.
 */
export function normalizeCollected(p) {
  const campaign = Number(p?.c)
  if (!p || (p.v !== 1 && p.v !== 2) || !Number.isInteger(campaign) || campaign <= 0 || !Array.isArray(p.d)) return null
  const donations = []
  for (const row of p.d.slice(0, MAX_COLLECT)) {
    if (!Array.isArray(row)) continue
    const [id, location, currency, amount, date] = row
    const ts = Date.parse(date)
    const ccy = String(currency ?? '').toUpperCase()
    const code = countryFromLocation(location)
    if (!Number.isFinite(ts) || (!code && !/^[A-Z]{3}$/.test(ccy))) continue
    donations.push({
      key: `lg:${String(id).replace(/[^\w-]/g, '').slice(0, 24) || ts}`,
      campaign,
      code,
      currency: /^[A-Z]{3}$/.test(ccy) ? ccy : '',
      ts,
      amount: Math.max(0, Number(amount) || 0),
    })
  }
  const count = Number(p.s)
  const raised = Number(p.r)
  const rate = Number(p.x)
  return {
    campaign,
    title: String(p.n ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
    count: Number.isInteger(count) && count >= 0 ? count : null,
    raisedUSD: Number.isFinite(raised) && raised >= 0 && p.v === 2 ? raised : null,
    rateEUR: Number.isFinite(rate) && rate > 0 && rate < 10 ? rate : null,
    donations,
  }
}

/** Key for a CSV row, so importing the same file twice does not double-count. */
export const csvKey = (d) => `csv:${d.ts}:${d.code ?? ''}:${d.currency ?? ''}:${d.amount}`

/**
 * Adds donations to the per-campaign store (immutable). Existing donation keys
 * are skipped. store: { campaigns: { [id]: { title, count, updatedAt, donations: { [key]: row } } } }
 */
export function mergeIntoStore(store, { campaign, title, count, donations, raisedUSD = null, rateEUR = null }, now = Date.now()) {
  const campaigns = { ...(store?.campaigns ?? {}) }
  const byCampaign = new Map()
  for (const d of donations) {
    const id = d.campaign ?? campaign
    if (!byCampaign.has(id)) byCampaign.set(id, [])
    byCampaign.get(id).push(d)
  }
  if (campaign && !byCampaign.has(campaign)) byCampaign.set(campaign, [])
  let added = 0
  for (const [id, rows] of byCampaign) {
    const prev = campaigns[id] ?? { title: '', count: null, updatedAt: 0, donations: {} }
    const next = { ...prev.donations }
    let size = Object.keys(next).length
    for (const d of rows) {
      const key = d.key ?? csvKey(d)
      if (next[key] || size >= MAX_PER_CAMPAIGN) continue
      next[key] = { code: d.code ?? null, currency: d.currency ?? '', ts: d.ts, amount: d.amount ?? 0 }
      size += 1
      added += 1
    }
    const isSource = id === campaign
    campaigns[id] = {
      ...prev,
      title: (isSource && title) || prev.title,
      count: (isSource && count != null ? count : prev.count) ?? null,
      raisedUSD: isSource && raisedUSD != null ? raisedUSD : prev.raisedUSD ?? null,
      rateEUR: isSource && rateEUR != null ? rateEUR : prev.rateEUR ?? null,
      raisedAt: isSource && raisedUSD != null ? now : prev.raisedAt ?? null,
      updatedAt: now,
      donations: next,
    }
  }
  return { store: { campaigns }, added }
}

/** Sets a campaign's manual extras: money paid outside LaunchGood (EUR) and entries. */
export function setCampaignField(store, id, patch) {
  const campaigns = { ...(store?.campaigns ?? {}) }
  const prev = campaigns[id] ?? { title: '', count: null, updatedAt: 0, donations: {} }
  campaigns[id] = { ...prev, ...patch }
  return { campaigns }
}

/** Adds a manual collection entry (bank transfer, cash, other platform). Returns a new store. */
export function addManualEntry(store, id, entry) {
  const prev = store?.campaigns?.[id]?.manual ?? []
  return setCampaignField(store, id, { manual: [...prev, entry].slice(-500) })
}

/**
 * Totals for the Home tab. Each campaign: LaunchGood raised (USD converted to
 * EUR with the rate captured on the page), manual entries (EUR), and money
 * already paid outside LaunchGood. Target = phase-one requirement + already paid.
 */
export function homeSummary({ store, campaigns, now = Date.now() }) {
  const stored = store?.campaigns ?? {}
  const latestRate = Object.values(stored)
    .filter((c) => c.rateEUR)
    .sort((a, b) => (b.raisedAt ?? 0) - (a.raisedAt ?? 0))[0]?.rateEUR ?? null
  const rows = campaigns.map((cfg) => {
    const c = stored[cfg.id] ?? {}
    const rate = c.rateEUR ?? latestRate
    const lgEUR = c.raisedUSD != null && rate ? c.raisedUSD * rate : 0
    const manual = c.manual ?? []
    const manualEUR = manual.reduce((s, m) => s + (Number(m.amount) || 0), 0)
    const paidEUR = c.alreadyPaidEUR ?? cfg.alreadyPaidEUR ?? 0
    const total = lgEUR + manualEUR + paidEUR
    const target = cfg.requirementEUR + paidEUR
    const msLeft = Date.parse(cfg.deadline) - now
    return {
      id: cfg.id,
      short: cfg.short,
      name: cfg.name,
      deadlineLabel: cfg.deadlineLabel,
      daysLeft: Math.max(0, Math.ceil(msLeft / 86_400_000)),
      lgEUR,
      manualEUR,
      paidEUR,
      total,
      target,
      remaining: Math.max(0, target - total),
      progress: target > 0 ? Math.min(1, total / target) : 0,
      raisedAt: c.raisedAt ?? null,
      supporters: c.count ?? null,
      manual,
      needsCollect: c.raisedUSD == null,
      rateKnown: rate != null,
    }
  })
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0)
  return {
    rows,
    total: sum('total'),
    target: sum('target'),
    remaining: sum('remaining'),
    progress: sum('target') > 0 ? Math.min(1, sum('total') / sum('target')) : 0,
  }
}

/** Flat donation list for analyzeDonors. */
export function storeDonations(store) {
  const out = []
  for (const [id, c] of Object.entries(store?.campaigns ?? {})) {
    for (const d of Object.values(c.donations ?? {})) out.push({ campaign: Number(id), ...d })
  }
  return out
}

/* ---------------- currency and traffic comparison ---------------- */

const HOURS = 24
const TOP_CURRENCIES = 4

/**
 * Compares campaigns in the store by donor currency and by donation traffic.
 * - currency: each campaign's share of donations per currency (top few + "Other")
 * - traffic: donations per hour over the last 24 hours (index 23 = the latest hour)
 * - edge: for each currency, your share minus the strongest rival's share
 * Rivals are sorted by donor count and limited to `maxRivals`.
 */
export function compareCampaigns({ store, myId, now = Date.now(), maxRivals = 5 }) {
  const campaigns = Object.entries(store?.campaigns ?? {}).map(([id, c]) => {
    const rows = Object.values(c.donations ?? {})
    const currency = new Map()
    const traffic = Array(HOURS).fill(0)
    for (const d of rows) {
      const ccy = d.currency || 'Unknown'
      currency.set(ccy, (currency.get(ccy) ?? 0) + 1)
      const hoursAgo = Math.floor((now - d.ts) / 3_600_000)
      if (hoursAgo >= 0 && hoursAgo < HOURS) traffic[HOURS - 1 - hoursAgo] += 1
    }
    return { id: Number(id), total: rows.length, currency, traffic }
  })
  const mine = campaigns.find((c) => c.id === myId) ?? { id: myId, total: 0, currency: new Map(), traffic: Array(HOURS).fill(0) }
  const rivals = campaigns.filter((c) => c.id !== myId).sort((a, b) => b.total - a.total).slice(0, maxRivals)

  const totals = new Map()
  for (const c of [mine, ...rivals]) for (const [k, v] of c.currency) totals.set(k, (totals.get(k) ?? 0) + v)
  const shown = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_CURRENCIES).map(([k]) => k)

  const shareRow = (c) => {
    const out = Object.fromEntries(shown.map((k) => [k, 0]))
    out.Other = 0
    for (const [k, v] of c.currency) {
      const key = shown.includes(k) ? k : 'Other'
      out[key] += c.total ? v / c.total : 0
    }
    return out
  }

  const edge = shown.map((k) => {
    const mineShare = mine.total ? (mine.currency.get(k) ?? 0) / mine.total : 0
    const rivalShares = rivals.filter((r) => r.total).map((r) => (r.currency.get(k) ?? 0) / r.total)
    const best = rivalShares.length ? Math.max(...rivalShares) : 0
    return { currency: k, mine: mineShare, bestRival: best, gap: mineShare - best }
  })

  return {
    shown,
    mine: { id: mine.id, total: mine.total, share: shareRow(mine), traffic: mine.traffic },
    rivals: rivals.map((r) => ({ id: r.id, total: r.total, share: shareRow(r), traffic: r.traffic })),
    edge,
  }
}
