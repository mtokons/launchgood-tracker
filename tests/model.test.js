import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  beatsMeProbability,
  cvForCoverage,
  effortCurve,
  estimateRate,
  extraFor,
  leadSeries,
  mulberry32,
  percentiles,
  poisson,
  rankDistribution,
  sampleRate,
  simulatePaths,
  simulateRace,
  winProbability,
} from '../src/model.js'

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length

test('poisson and gamma-mixed rates have the requested mean and spread', () => {
  const rng = mulberry32(1)
  const small = Array.from({ length: 20000 }, () => poisson(4, rng))
  const large = Array.from({ length: 20000 }, () => poisson(200, rng))
  assert.ok(Math.abs(mean(small) - 4) < 0.1)
  assert.ok(Math.abs(mean(large) - 200) < 1.5)

  const rates = Array.from({ length: 20000 }, () => sampleRate(50, 0.4, rng))
  const m = mean(rates)
  const sd = Math.sqrt(mean(rates.map((r) => (r - m) ** 2)))
  assert.ok(Math.abs(m - 50) < 1)
  assert.ok(Math.abs(sd / m - 0.4) < 0.03)
})

test('rate estimate blends recent pace with the average since the start', () => {
  const start = 0
  const now = 10 * 3_600_000
  const samples = [
    { t: now - 30 * 60_000, v: { 1: 900 } },
    { t: now, v: { 1: 1000 } },
  ]
  const est = estimateRate({ samples, id: 1, now, startAt: start, current: 1000 })
  assert.equal(est.average, 100)
  assert.equal(est.recent, 200)
  assert.ok(est.rate > 100 && est.rate < 200)

  const noHistory = estimateRate({ samples: [], id: 1, now, startAt: start, current: 1000 })
  assert.equal(noHistory.rate, 100)
  assert.equal(noHistory.recent, null)
  assert.ok(cvForCoverage(0) > cvForCoverage(40))
})

test('win probability follows the lead, the pace and any extra effort', () => {
  const run = (meCurrent, meRate) =>
    simulateRace({
      entities: [
        { id: 1, current: meCurrent, rate: meRate, cv: 0.4 },
        { id: 2, current: 1000, rate: 60, cv: 0.4 },
        { id: 3, current: 700, rate: 30, cv: 0.4 },
      ],
      hoursLeft: 5,
    })

  const behind = winProbability(run(950, 60), 1)
  const level = winProbability(run(1000, 60), 1)
  const ahead = winProbability(run(1100, 60), 1)
  assert.ok(behind < level && level < ahead)
  assert.ok(ahead > 0.65 && behind < 0.42)

  const finals = run(950, 60)
  assert.ok(winProbability(finals, 1, 100) > winProbability(finals, 1, 0))
  assert.equal(winProbability(finals, 1, 5000), 1)

  // Same seed gives identical numbers, so the page does not jitter between refreshes.
  assert.equal(winProbability(run(950, 60), 1), behind)
})

test('rank distribution, rival threat and extra-effort search are consistent', () => {
  const finals = simulateRace({
    entities: [
      { id: 1, current: 1000, rate: 50, cv: 0.4 },
      { id: 2, current: 1020, rate: 55, cv: 0.4 },
      { id: 3, current: 600, rate: 20, cv: 0.4 },
    ],
    hoursLeft: 4,
  })
  const dist = rankDistribution(finals, 1, 3)
  assert.ok(Math.abs(dist.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  assert.ok(Math.abs(dist[0] - winProbability(finals, 1)) < 1e-9)

  const threat = beatsMeProbability(finals, 1)
  assert.ok(threat.get(2) > 0.5 && threat.get(3) < 0.01)

  const curve = effortCurve(finals, 1, [0, 25, 50, 100, 200])
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i].p >= curve[i - 1].p)

  const needed = extraFor(finals, 1, 0.8)
  assert.ok(winProbability(finals, 1, needed) >= 0.8)
  assert.ok(needed === 0 || winProbability(finals, 1, needed - 1) < 0.8)
  assert.equal(extraFor(finals, 1, 0.8, 5), null)
})

test('projected paths grow over time and the band widens', () => {
  const path = simulatePaths({ current: 1000, rate: 60, cv: 0.4, hoursLeft: 6, steps: 6 })
  assert.equal(path.length, 7)
  assert.equal(path[0].p50, 1000)
  assert.ok(path[6].p50 > path[3].p50 && path[3].p50 > path[0].p50)
  assert.ok(path[6].p90 - path[6].p10 > path[2].p90 - path[2].p10)
  assert.ok(Math.abs(path[6].p50 - (1000 + 60 * 6)) < 60)
  assert.deepEqual(percentiles([5, 1, 3], [0, 50]), [1, 3])
})

test('lead series compares you with the best other tracked campaign', () => {
  const samples = [
    { t: 1, v: { 1: 100, 2: 90, 3: 50 } },
    { t: 2, v: { 1: 105, 2: 112, 3: 55 } },
    { t: 3, v: { 2: 120 } },
  ]
  assert.deepEqual(leadSeries(samples, 1), [[1, 10], [2, -7]])
})

test('rank alerts fire only after two consecutive confirmations', async () => {
  const { createRankWatcher } = await import('../src/rankwatch.js')
  const observe = createRankWatcher()
  assert.equal(observe('s', 2), null) // first sighting just sets the baseline
  assert.equal(observe('s', 2), null)
  assert.equal(observe('s', 3), null) // one blip is ignored…
  assert.equal(observe('s', 2), null) // …and cancelled by returning
  assert.equal(observe('s', 3), null)
  assert.deepEqual(observe('s', 3), { from: 2, to: 3, up: false }) // confirmed drop
  assert.equal(observe('s', 3), null)
  assert.equal(observe('s', 1), null)
  assert.deepEqual(observe('s', 1), { from: 3, to: 1, up: true }) // confirmed rise
  assert.equal(observe('other', 5), null) // categories are independent
  assert.equal(observe('s', 0), null) // missing from the board: ignored
})
