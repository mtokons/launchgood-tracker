import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amountToPass, analyzePosition, opportunity, prizeLadder, rankEntries } from '../src/standings.js'
import { firstEventData } from '../src/livefeed.js'

const stat = (entityId, raw, count) => ({ entityId, total: { raw }, count })
const ladder = prizeLadder(
  [25000, 15000, 7500, 5000, 2500].map((amount, i) => ({
    order: i + 1,
    incentives: [{ type: 'FIXED_CASH', amount }],
  })),
)
const stats = [
  stat(1, 272138.85, 83),
  stat(2, 33884.94, 33),
  stat(3, 16668.27, 78),
  stat(4, 16204.24, 296),
  stat(99, 13002.09, 1156),
  stat(6, 12998.42, 26),
]

test('re-ranks by supporter count for the supporters category', () => {
  const ranked = rankEntries(stats, 'count')
  assert.deepEqual(ranked.slice(0, 2).map((e) => [e.id, e.rank]), [[99, 1], [4, 2]])
})

test('reports the current prize and the exact amount to reach each place above', () => {
  const pos = analyzePosition(rankEntries(stats), 99, ladder)
  assert.equal(pos.rank, 5)
  assert.equal(pos.prize, 2500)
  assert.equal(pos.gapToNext, 3202.16)
  assert.equal(pos.leadOverBelow.toFixed(2), '3.67')
  assert.deepEqual(
    pos.targets.map((t) => [t.place, t.status, t.needed]),
    [[1, 'target', 259136.77], [2, 'target', 20882.86], [3, 'target', 3666.19], [4, 'target', 3202.16], [5, 'current', 0]],
  )
})

test('handles a campaign outside the leaderboard', () => {
  const pos = analyzePosition(rankEntries(stats), 12345, ladder)
  assert.equal(pos.found, false)
  assert.equal(pos.cutoffValue, 13002.09)
})

test('needs one extra supporter to break a tie and nothing when already ahead', () => {
  assert.equal(amountToPass(10, 10, 'count'), 1)
  assert.equal(amountToPass(10, 10), 0.01)
  assert.equal(amountToPass(11, 10), 0)
})

test('ranks the next prize climb by prize gained per dollar of effort', () => {
  const supporters = analyzePosition(rankEntries(stats, 'count'), 4, ladder, 'count')
  const supportersOpp = opportunity(supporters, ladder)
  assert.deepEqual(
    [supportersOpp.kind, supportersOpp.targetPlace, supportersOpp.effortUnits, supportersOpp.gain],
    ['climb', 1, 861, 10000],
  )

  const raised = opportunity(analyzePosition(rankEntries(stats), 99, ladder), ladder)
  assert.equal(raised.targetPlace, 4)
  assert.equal(raised.gain, 2500)
  assert.ok(raised.score > 0)

  assert.equal(opportunity(analyzePosition(rankEntries(stats), 1, ladder), ladder).kind, 'leading')
})

test('extracts the first SSE data payload only once the event is complete', () => {
  assert.equal(firstEventData('id: 1\ndata: {"a":'), null)
  assert.equal(firstEventData(': ping\n\nid: 1\ndata: {"a":1}\n\n'), '{"a":1}')
})
