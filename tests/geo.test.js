import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzeDonors, compareCampaigns, countryFromLocation, countryPhase, homeSummary, mergeIntoStore, normalizeCollected, parseDonorCsv, phaseOf, storeDonations } from '../src/geo.js'

test('parses donor rows by ISO code or country name and reports bad rows with line numbers', () => {
  const csv = [
    'campaign,country,timestamp,amount',
    '467477,DE,2026-12-01T19:05:00Z,50',
    '266124,Germany,2026-12-01T20:10:00Z,',
    '266124,Atlantis,2026-12-01T20:10:00Z,5',
    '266124,US,not-a-date,5',
  ].join('\n')
  const { donations, errors, skipped } = parseDonorCsv(csv)
  assert.equal(donations.length, 2)
  assert.deepEqual(donations[1].code, 'DE')
  assert.equal(donations[1].amount, 0)
  assert.equal(skipped, 2)
  assert.match(errors[0], /Line 4: unknown country "Atlantis"/)
  assert.match(errors[1], /Line 5: invalid timestamp/)
})

test('rejects a file without the required columns', () => {
  const { donations, errors } = parseDonorCsv('name,email\nAli,ali@example.com')
  assert.equal(donations.length, 0)
  assert.match(errors[0], /campaign, timestamp, and country and\/or currency/)
})

test('local phase follows each country clock (Germany asleep at 00:30, Sydney in the morning)', () => {
  const at = Date.UTC(2026, 11, 1, 23, 30) // 00:30 in Berlin, 10:30 in Sydney
  const de = countryPhase('DE', at)
  assert.equal(de.phase, 'asleep')
  assert.equal(de.hoursToEvening, 17.5)
  assert.equal(countryPhase('AU', at).phase, 'morning')
  assert.equal(phaseOf(6), 'morning')
  assert.equal(phaseOf(18), 'evening')
  assert.equal(phaseOf(22), 'asleep')
  assert.equal(countryPhase('XX', at), null)
})

test('ranks the biggest gap by rival share times how good the local time is to ask', () => {
  const now = Date.UTC(2026, 11, 1, 19, 0) // Berlin 20:00 (evening), New York 14:00 (afternoon)
  const row = (campaign, code) => ({ campaign, code, ts: now - 3_600_000, amount: 10 })
  const donations = [
    row(1, 'DE'), row(1, 'DE'), row(1, 'DE'), row(1, 'FR'),
    row(2, 'US'), row(2, 'US'), row(2, 'US'), row(2, 'US'), row(2, 'DE'), row(2, 'DE'),
  ]
  const a = analyzeDonors({ donations, myId: 1, now })
  assert.equal(a.opportunities[0].code, 'US')
  assert.ok(Math.abs(a.opportunities[0].opportunity - (4 / 6) * 0.8) < 1e-9)
  assert.ok(a.countries.find((c) => c.code === 'DE').gap < 0)
  assert.ok(a.recommendations.some((r) => r.text.startsWith('Biggest gap: United States')))
  assert.ok(a.recommendations.some((r) => r.text.startsWith('Untapped and awake: United States')))
})

test('without competitor rows it asks for them instead of inventing a gap', () => {
  const now = Date.UTC(2026, 11, 1, 19, 0)
  const a = analyzeDonors({ donations: [{ campaign: 1, code: 'DE', ts: now, amount: 5 }], myId: 1, now })
  assert.equal(a.hasRivals, false)
  assert.equal(a.opportunities.length, 0)
  assert.ok(a.recommendations.some((r) => /Collect donor lists from rival campaigns/.test(r.text)))
})

test('currency-only rows are placed in their currency area; a country wins over the currency', () => {
  const { donations, errors } = parseDonorCsv(
    ['campaign,country,currency,timestamp', '1,,EUR,2026-12-01T19:00:00Z', '1,US,EUR,2026-12-01T19:00:00Z', '1,,XYZ,2026-12-01T19:00:00Z', '1,,,2026-12-01T19:00:00Z'].join('\n'),
  )
  assert.equal(donations.length, 3)
  assert.match(errors[0], /Line 5: needs a country or a 3-letter currency code/)
  const a = analyzeDonors({ donations, myId: 1, now: Date.UTC(2026, 11, 1, 19, 0) })
  const names = a.countries.map((c) => c.name)
  assert.ok(names.includes('Eurozone (EUR)'))
  assert.ok(names.includes('United States'))
  assert.ok(names.includes('Other (XYZ)'))
  const total = a.countries.reduce((s, c) => s + c.myShare, 0)
  assert.ok(Math.abs(total - 1) < 1e-9)

  const gb = analyzeDonors({
    donations: [{ campaign: 1, code: 'GB', currency: 'GBP', ts: 0, amount: 1 }, { campaign: 1, code: null, currency: 'GBP', ts: 0, amount: 1 }],
    myId: 1,
  })
  assert.deepEqual(gb.countries.map((c) => [c.name, c.myCount]), [['United Kingdom', 2]])
})


test('reads the country from LaunchGood donor locations, skipping N/A and city-only parts', () => {
  assert.equal(countryFromLocation('Luisental, N/A, Germany'), 'DE')
  assert.equal(countryFromLocation('Stockholm, N/A, Sweden'), 'SE')
  assert.equal(countryFromLocation('Köln'), null)
  assert.equal(countryFromLocation(null), null)
})

test('bookmarklet payload is validated and kept per campaign without double-counting', () => {
  const payload = (rows) => ({ v: 1, c: 266124, n: '£4.3m to build Masjid Al Ummah', s: 2310, d: rows })
  const first = normalizeCollected(payload([
    [101, 'Bremen, N/A, Germany', 'EUR', '10.0000', '2026-12-02T00:40:00+00:00'],
    [102, 'Köln', 'EUR', '5', '2026-12-02T00:39:00+00:00'],
    [103, '', '', '5', '2026-12-02T00:38:00+00:00'],
    [104, 'London, N/A, United Kingdom', 'GBP', '1', 'not a date'],
  ]))
  assert.equal(first.donations.length, 2)
  assert.equal(first.donations[1].code, null)
  assert.equal(first.donations[1].currency, 'EUR')
  assert.equal(normalizeCollected({ v: 1, c: 'x', d: [] }), null)
  assert.equal(normalizeCollected({ v: 3, c: 1, d: [] }), null)

  let { store, added } = mergeIntoStore({ campaigns: {} }, first, 1)
  assert.equal(added, 2)
  const again = normalizeCollected(payload([
    [101, 'Bremen, N/A, Germany', 'EUR', '10', '2026-12-02T00:40:00+00:00'],
    [105, 'Oslo, N/A, Norway', 'NOK', '50', '2026-12-02T00:45:00+00:00'],
  ]))
  ;({ store, added } = mergeIntoStore(store, again, 2))
  assert.equal(added, 1)
  assert.equal(store.campaigns[266124].count, 2310)
  assert.equal(store.campaigns[266124].title, '£4.3m to build Masjid Al Ummah')

  const csv = parseDonorCsv('campaign,country,timestamp\n467477,DE,2026-12-01T19:00:00Z\n467477,DE,2026-12-01T19:00:00Z')
  ;({ store, added } = mergeIntoStore(store, { donations: csv.donations }, 3))
  assert.equal(added, 1)
  const flat = storeDonations(store)
  assert.equal(flat.length, 4)
  assert.deepEqual([...new Set(flat.map((d) => d.campaign))].sort(), [266124, 467477])
})

test('compares campaigns by currency share, best-rival gap and 24-hour traffic', () => {
  const now = Date.UTC(2026, 11, 2, 12, 0)
  const row = (ccy, hoursAgo) => ({ ts: now - hoursAgo * 3_600_000 - 1000, amount: 1, currency: ccy, code: null })
  const store = {
    campaigns: {
      1: { donations: { a: row('EUR', 0), b: row('EUR', 1), c: row('GBP', 2), d: row('GBP', 30) } },
      2: { donations: { e: row('GBP', 0), f: row('GBP', 1), g: row('GBP', 2), h: row('USD', 3) } },
    },
  }
  const c = compareCampaigns({ store, myId: 1, now })
  assert.equal(c.mine.total, 4)
  assert.equal(c.mine.traffic[23], 1)
  assert.equal(c.mine.traffic[22], 1)
  assert.equal(c.mine.traffic.reduce((s, v) => s + v, 0), 3)
  assert.equal(c.rivals[0].id, 2)
  assert.equal(c.mine.share.EUR, 0.5)
  const gbp = c.edge.find((e) => e.currency === 'GBP')
  assert.equal(gbp.mine, 0.5)
  assert.equal(gbp.bestRival, 0.75)
  assert.ok(Math.abs(gbp.gap + 0.25) < 1e-9)
})

test('home totals convert LaunchGood USD with the page rate and add manual and already-paid money', () => {
  const now = Date.UTC(2026, 11, 2)
  const store = {
    campaigns: {
      467526: { raisedUSD: 1844, rateEUR: 0.916676, raisedAt: now, manual: [{ amount: 500 }] },
    },
  }
  const campaigns = [
    { id: 467477, requirementEUR: 350_000, alreadyPaidEUR: 0, deadline: '2026-12-22', deadlineLabel: '22 Dec 2026' },
    { id: 467526, requirementEUR: 300_000, alreadyPaidEUR: 90_000, deadline: '2027-03-31', deadlineLabel: 'March 2027' },
  ]
  const s = homeSummary({ store, campaigns, now })
  const dort = s.rows[1]
  assert.ok(Math.abs(dort.lgEUR - 1844 * 0.916676) < 1e-6)
  assert.equal(dort.target, 390_000)
  assert.equal(dort.manualEUR, 500)
  assert.ok(Math.abs(dort.total - (1844 * 0.916676 + 500 + 90_000)) < 1e-6)
  assert.equal(s.rows[0].needsCollect, true)
  assert.equal(s.target, 740_000)
  assert.ok(Math.abs(s.total - dort.total) < 1e-6)
  assert.equal(s.rows[0].daysLeft, 20)
})

test('a v2 bookmark payload carries the raised amount and rate, and rejects bad values', () => {
  const p = normalizeCollected({ v: 2, c: 467526, n: 'Dortmund', s: 40, r: 1844, x: 0.916676, d: [] })
  assert.equal(p.raisedUSD, 1844)
  assert.equal(p.rateEUR, 0.916676)
  const bad = normalizeCollected({ v: 2, c: 467526, s: 1, r: -5, x: 'abc', d: [] })
  assert.equal(bad.raisedUSD, null)
  assert.equal(bad.rateEUR, null)
  const merged = mergeIntoStore({ campaigns: { 1: { manual: [{ amount: 9 }] } } }, { campaign: 1, title: 't', count: 1, donations: [], raisedUSD: 5, rateEUR: 0.9 }, 7)
  assert.equal(merged.store.campaigns[1].manual.length, 1)
  assert.equal(merged.store.campaigns[1].raisedUSD, 5)
})
