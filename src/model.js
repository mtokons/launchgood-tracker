/**
 * Monte-Carlo model for the "Most supporters" race.
 *
 * Every campaign receives new supporters as a Poisson process. Its true hourly
 * rate is uncertain, so each simulation first draws a rate from a Gamma
 * distribution (mean = estimated rate, spread = `cv`) and then draws the number
 * of arrivals for the remaining time. This produces realistic, wide ranges
 * instead of false certainty.
 */

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normal(rng) {
  let u = 0
  while (u === 0) u = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}

export function poisson(lambda, rng) {
  if (lambda <= 0) return 0
  if (lambda < 30) {
    const limit = Math.exp(-lambda)
    let k = 0
    let p = 1
    do {
      k += 1
      p *= rng()
    } while (p > limit)
    return k - 1
  }
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(rng)))
}

/** Marsaglia–Tsang Gamma(shape, 1) sampler. */
export function gamma(shape, rng) {
  if (shape < 1) return gamma(shape + 1, rng) * Math.pow(rng(), 1 / shape)
  const d = shape - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x
    let v
    do {
      x = normal(rng)
      v = 1 + c * x
    } while (v <= 0)
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x ** 4) return d * v
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Draws an hourly rate with the given mean and coefficient of variation. */
export function sampleRate(mean, cv, rng) {
  if (mean <= 0) return 0
  if (cv <= 0) return mean
  const shape = 1 / (cv * cv)
  return (gamma(shape, rng) * mean) / shape
}

/**
 * Estimates supporters/hour for one campaign by blending its average since the
 * contest started with its recent pace from live samples.
 * samples: [{ t, v: { [id]: count } }] in ascending time order.
 */
export function estimateRate({ samples, id, now, startAt, current, windowMs = 60 * 60_000 }) {
  const hoursSinceStart = Math.max((now - startAt) / 3_600_000, 0.25)
  const average = current / hoursSinceStart

  const points = samples.filter((s) => s.t >= now - windowMs && s.v[id] != null)
  const first = points[0]
  const last = points[points.length - 1]
  const spanMs = first && last ? last.t - first.t : 0
  if (points.length < 2 || spanMs < 5 * 60_000) {
    return { rate: average, average, recent: null, coverageMin: spanMs / 60_000 }
  }

  const recent = Math.max(0, (last.v[id] - first.v[id]) / (spanMs / 3_600_000))
  const weight = Math.min(0.8, spanMs / (45 * 60_000))
  return {
    rate: weight * recent + (1 - weight) * average,
    average,
    recent,
    coverageMin: spanMs / 60_000,
  }
}

/** Wider uncertainty when we have less live data to judge the pace. */
export const cvForCoverage = (coverageMin) => (coverageMin >= 30 ? 0.3 : coverageMin >= 10 ? 0.4 : 0.5)

/**
 * entities: [{ id, current, rate, cv }] where `cv` is the campaign-specific
 * uncertainty. All campaigns also share one random "market" factor per
 * simulation (`commonCv`), because time-of-day swings lift or sink everyone
 * together. Returns Map(id -> Int32Array of final counts, one per simulation).
 */
export function simulateRace({ entities, hoursLeft, sims = 4000, seed = 20261201, commonCv = 0.25 }) {
  const rng = mulberry32(seed)
  const common = mulberry32(seed ^ 0x9e3779b9)
  const finals = new Map(entities.map((e) => [e.id, new Int32Array(sims)]))
  const hours = Math.max(0, hoursLeft)
  for (let s = 0; s < sims; s++) {
    const market = sampleRate(1, commonCv, common)
    for (const e of entities) {
      const lambda = sampleRate(e.rate, e.cv, rng) * market
      finals.get(e.id)[s] = e.current + poisson(lambda * hours, rng)
    }
  }
  return finals
}

const othersOf = (finals, meId) => [...finals].filter(([id]) => id !== meId).map(([, arr]) => arr)

/** P(you finish strictly ahead of everyone). Ties count against you. */
export function winProbability(finals, meId, extra = 0) {
  const me = finals.get(meId)
  const others = othersOf(finals, meId)
  let wins = 0
  for (let s = 0; s < me.length; s++) {
    let best = -1
    for (const o of others) if (o[s] > best) best = o[s]
    if (me[s] + extra > best) wins += 1
  }
  return wins / me.length
}

/** P(rank = 1..maxRank), with the last bucket meaning "maxRank or worse". */
export function rankDistribution(finals, meId, maxRank = 6, extra = 0) {
  const me = finals.get(meId)
  const others = othersOf(finals, meId)
  const counts = new Array(maxRank).fill(0)
  for (let s = 0; s < me.length; s++) {
    let ahead = 0
    for (const o of others) if (o[s] >= me[s] + extra) ahead += 1
    counts[Math.min(ahead, maxRank - 1)] += 1
  }
  return counts.map((c) => c / me.length)
}

/** P(each rival finishes at or above you). */
export function beatsMeProbability(finals, meId) {
  const me = finals.get(meId)
  const result = new Map()
  for (const [id, arr] of finals) {
    if (id === meId) continue
    let n = 0
    for (let s = 0; s < me.length; s++) if (arr[s] >= me[s]) n += 1
    result.set(id, n / me.length)
  }
  return result
}

export function percentiles(values, ps) {
  const sorted = Array.from(values).sort((a, b) => a - b)
  return ps.map((p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))])
}

export const expectedPrize = (dist, ladder) =>
  dist.reduce((sum, p, i) => sum + p * (ladder.find((l) => l.place === i + 1)?.prize ?? 0), 0)

/** Win probability if you add `extra` supporters on top of your organic pace. */
export function effortCurve(finals, meId, grid) {
  return grid.map((extra) => ({ extra, p: winProbability(finals, meId, extra) }))
}

/** Smallest number of extra supporters that reaches the target win probability. */
export function extraFor(finals, meId, target, max = 5000) {
  if (winProbability(finals, meId, 0) >= target) return 0
  if (winProbability(finals, meId, max) < target) return null
  let lo = 0
  let hi = max
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (winProbability(finals, meId, mid) >= target) hi = mid
    else lo = mid
  }
  return hi
}

/**
 * Percentile band of one campaign's count over time: [{ h, p10, p50, p90 }].
 * Use the same `seed` for every campaign so they share the market factor.
 */
export function simulatePaths({ current, rate, cv, hoursLeft, steps = 24, sims = 3000, seed = 7, commonCv = 0.25 }) {
  const rng = mulberry32(seed)
  const common = mulberry32(seed ^ 0x9e3779b9)
  const dt = Math.max(0, hoursLeft) / steps
  const columns = Array.from({ length: steps + 1 }, () => new Int32Array(sims))
  for (let s = 0; s < sims; s++) {
    const lambda = sampleRate(rate, cv, rng) * sampleRate(1, commonCv, common)
    let value = current
    columns[0][s] = value
    for (let i = 1; i <= steps; i++) {
      value += poisson(lambda * dt, rng)
      columns[i][s] = value
    }
  }
  return columns.map((col, i) => {
    const [p10, p50, p90] = percentiles(col, [10, 50, 90])
    return { h: i * dt, p10, p50, p90 }
  })
}

/** Lead over the best other tracked campaign at each sample: [[t, lead]]. */
export function leadSeries(samples, meId) {
  const out = []
  for (const s of samples) {
    const mine = s.v[meId]
    if (mine == null) continue
    let best = null
    for (const [id, count] of Object.entries(s.v)) {
      if (Number(id) !== meId && (best == null || count > best)) best = count
    }
    if (best != null) out.push([s.t, mine - best])
  }
  return out
}
