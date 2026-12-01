/** Firestore REST helpers: field encoding and the three calls the visit log needs. */

const FIELDS = ['ts', 'country', 'countryCode', 'region', 'city', 'tz', 'lang', 'device', 'browser', 'referrer', 'returning', 'source']
const MAX = 100

export function toFirestoreFields(visit) {
  const fields = { ts: { timestampValue: new Date(visit.ts).toISOString() } }
  for (const key of FIELDS.slice(1)) {
    if (key === 'returning') fields.returning = { booleanValue: Boolean(visit.returning) }
    else fields[key] = { stringValue: String(visit[key] ?? '').slice(0, MAX) }
  }
  return fields
}

/** Remote data is untrusted: coerce and truncate every field. */
export function fromFirestoreDoc(doc) {
  const f = doc?.fields ?? {}
  const str = (k) => String(f[k]?.stringValue ?? '').slice(0, MAX)
  const ts = Date.parse(f.ts?.timestampValue ?? '')
  return {
    ts: Number.isFinite(ts) ? ts : 0,
    country: str('country'),
    countryCode: str('countryCode').slice(0, 2).toUpperCase(),
    region: str('region'),
    city: str('city'),
    tz: str('tz'),
    lang: str('lang'),
    device: str('device'),
    browser: str('browser'),
    referrer: str('referrer'),
    returning: f.returning?.booleanValue === true,
    source: str('source'),
  }
}

export const structuredQuery = (limit) => ({
  structuredQuery: {
    from: [{ collectionId: 'siteVisits' }],
    orderBy: [{ field: { fieldPath: 'ts' }, direction: 'DESCENDING' }],
    limit,
  },
})

const base = (fb) => `https://firestore.googleapis.com/v1/projects/${fb.projectId}/databases/(default)/documents`

export async function remoteAdd(fb, visit) {
  const res = await fetch(`${base(fb)}/siteVisits?key=${encodeURIComponent(fb.apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(visit) }),
  })
  if (!res.ok) throw new Error(`Log write failed (${res.status})`)
}

export async function remoteSignIn(fb, email, password) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(fb.apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  })
  if (!res.ok) throw new Error('Wrong user or password')
  const data = await res.json()
  return { idToken: data.idToken, expiresAt: Date.now() + (Number(data.expiresIn) || 3600) * 1000 - 60_000 }
}

export async function remoteList(fb, idToken, limit = 500) {
  const res = await fetch(`${base(fb)}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(structuredQuery(limit)),
  })
  if (!res.ok) throw new Error(`Could not read the log (${res.status})`)
  const rows = await res.json()
  return rows.filter((r) => r.document).map((r) => fromFirestoreDoc(r.document))
}
