const KEY = 'lgt.history.v1'
const MIN_GAP_MS = 15_000
const MAX_AGE_MS = 24 * 3_600_000
const TRACKED = 12

/**
 * Time series of supporter counts for the top campaigns, kept in memory and
 * persisted to localStorage so pace estimates survive a page reload.
 * Each sample is { t, v: { [campaignId]: count } }.
 */
export class History {
  constructor() {
    this.samples = []
    this.lastSave = 0
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      const cutoff = Date.now() - MAX_AGE_MS
      if (Array.isArray(saved)) this.samples = saved.filter((s) => s && s.t > cutoff && s.v)
    } catch {
      this.samples = []
    }
  }

  /** Records the top campaigns (plus `meId`) from ranked entries { id, count }. */
  add(t, ranked, meId) {
    const last = this.samples[this.samples.length - 1]
    if (last && t - last.t < MIN_GAP_MS) return
    const v = {}
    for (const e of ranked.slice(0, TRACKED)) v[e.id] = e.count
    const mine = ranked.find((e) => e.id === meId)
    if (mine) v[meId] = mine.count
    this.samples.push({ t, v })
    const cutoff = t - MAX_AGE_MS
    while (this.samples.length && this.samples[0].t < cutoff) this.samples.shift()
    this.persist(t)
  }

  persist(now) {
    if (now - this.lastSave < 30_000) return
    this.lastSave = now
    try {
      localStorage.setItem(KEY, JSON.stringify(this.samples.slice(-1500)))
    } catch {
      /* storage full or unavailable */
    }
  }
}
