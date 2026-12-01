import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derive, lockoutSeconds, verifyLogin } from '../src/auth.js'
import { fromFirestoreDoc, structuredQuery, toFirestoreFields } from '../src/firestore.js'

test('login accepts only the right user and password and is case-insensitive on the user', async () => {
  const salt = '00112233445566778899aabbccddeeff'
  const iterations = 1000
  const hash = await derive('Owner', 'correct horse', salt, iterations)
  const check = (user, password) => verifyLogin({ user, password, expectedUser: 'owner', salt, hash, iterations })

  assert.equal(await check('owner', 'correct horse'), true)
  assert.equal(await check(' OWNER ', 'correct horse'), true)
  assert.equal(await check('owner', 'wrong'), false)
  assert.equal(await check('someone', 'correct horse'), false)
  assert.ok(!JSON.stringify({ salt, hash }).includes('correct horse'))
})

test('the hash generator used for the stored hash matches the browser check', async () => {
  const { pbkdf2Sync } = await import('node:crypto')
  const salt = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
  // Same recipe used to create the stored hash: PBKDF2-SHA256 over "<lowercase user>\n<password>".
  const fromNode = pbkdf2Sync('owner\ncorrect horse', Buffer.from(salt, 'hex'), 5000, 32, 'sha256').toString('hex')
  assert.equal(await derive('  Owner ', 'correct horse', salt, 5000), fromNode)
})

test('failed logins back off exponentially up to 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(lockoutSeconds), [0, 1, 2, 4, 8, 30])
})

test('visit fields round-trip and untrusted remote data is cleaned', () => {
  const visit = { ts: Date.UTC(2026, 11, 1, 22), city: 'Frankfurt', country: 'Germany', countryCode: 'DE', returning: true, browser: 'Chrome', device: 'Mobile' }
  const fields = toFirestoreFields(visit)
  assert.equal(fields.ts.timestampValue, '2026-12-01T22:00:00.000Z')
  assert.equal(fields.returning.booleanValue, true)

  const back = fromFirestoreDoc({ fields })
  assert.equal(back.ts, visit.ts)
  assert.equal(back.city, 'Frankfurt')
  assert.equal(back.returning, true)

  const hostile = fromFirestoreDoc({ fields: { city: { stringValue: '<img src=x>'.repeat(50) }, countryCode: { stringValue: 'deutschland' }, ts: { timestampValue: 'nope' } } })
  assert.equal(hostile.city.length, 100)
  assert.equal(hostile.countryCode, 'DE')
  assert.equal(hostile.ts, 0)
  assert.equal(structuredQuery(50).structuredQuery.limit, 50)
})

test('log dashboard summarises visits and neutralises hostile visitor data', async () => {
  const { dashboardHtml, toCsv } = await import('../src/visitlog.js')
  const now = Date.now()
  const rows = [
    { ts: now - 60_000, country: 'Germany', countryCode: 'DE', region: 'Hesse', city: 'Frankfurt', tz: 'Europe/Berlin', lang: 'de-DE', device: 'Mobile', browser: 'Safari', referrer: 'facebook.com', returning: false, source: 'fb' },
    { ts: now - 3_600_000, country: 'United Kingdom', countryCode: 'GB', region: '', city: 'London', tz: 'Europe/London', lang: 'en-GB', device: 'Desktop', browser: 'Chrome', referrer: '', returning: true, source: '' },
    { ts: now - 2 * 86_400_000, country: '<img src=x onerror=alert(1)>', countryCode: 'ZZ', region: '', city: '=HYPERLINK("http://evil")', tz: '', lang: '', device: 'Mobile', browser: 'Other', referrer: '', returning: true, source: '' },
  ]

  const html = dashboardHtml(rows)
  assert.ok(html.includes('<b>3</b><span>visits</span>'))
  assert.ok(html.includes('<b>2</b><span>last 24 h</span>'))
  assert.ok(html.includes('<b>67%</b><span>mobile</span>'))
  assert.ok(html.includes('Frankfurt, Hesse, Germany'))
  assert.ok(!html.includes('<img src=x'), 'visitor-supplied markup must be escaped')
  assert.ok(html.includes('&lt;img src=x'))
  assert.ok(html.includes('only contains visits made <b>from this browser</b>'))

  const csv = toCsv(rows)
  assert.ok(csv.split('\n')[0].startsWith('time,city'))
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'), 'formula-looking cells are defused')
})
