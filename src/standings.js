const MONEY_STEP = 0.01
const COUNT_STEP = 1

/**
 * Normalises a LaunchGood ranked-stats payload into a sorted standings list.
 * metric: 'total' (funds raised) or 'count' (number of supporters).
 */
export function rankEntries(stats, metric = 'total') {
  const entries = (stats ?? []).map((s) => ({
    id: s.entityId,
    total: Number(s.total?.raw ?? 0),
    count: Number(s.count ?? 0),
  }))
  const valueOf = metric === 'count' ? (e) => e.count : (e) => e.total
  return entries
    .map((e) => ({ ...e, value: valueOf(e) }))
    .sort((a, b) => b.value - a.value || b.total - a.total)
    .map((e, i) => ({ ...e, rank: i + 1 }))
}

/** Converts competition.ranks into [{ place, prize }] ordered by place. */
export function prizeLadder(ranks) {
  return (ranks ?? [])
    .map((r) => ({
      place: Number(r.order),
      prize: (r.incentives ?? []).reduce(
        (sum, i) => sum + (i.type === 'FIXED_CASH' ? Number(i.amount) || 0 : 0),
        0,
      ),
    }))
    .filter((r) => Number.isFinite(r.place) && r.place > 0)
    .sort((a, b) => a.place - b.place)
}

/** Smallest increment that strictly overtakes `target` from `current`. */
export function amountToPass(current, target, metric = 'total') {
  const step = metric === 'count' ? COUNT_STEP : MONEY_STEP
  if (current > target) return 0
  const raw = target - current + step
  return metric === 'count' ? Math.ceil(raw) : Math.round(raw * 100) / 100
}

/**
 * Describes where `campaignId` stands: rank, neighbours, the current prize and
 * what it takes to reach every prize place above it.
 */
export function analyzePosition(ranked, campaignId, ladder, metric = 'total') {
  const me = ranked.find((e) => e.id === campaignId) ?? null
  const prizeAt = (rank) => ladder.find((p) => p.place === rank)?.prize ?? 0
  const lastPrizePlace = ladder.length ? ladder[ladder.length - 1].place : 0

  if (!me) {
    const cutoff = ranked[lastPrizePlace - 1]
    return {
      found: false,
      metric,
      lastPrizePlace,
      cutoffValue: cutoff?.value ?? null,
      targets: [],
    }
  }

  const above = ranked[me.rank - 2] ?? null
  const below = ranked[me.rank] ?? null
  const targets = ladder.map(({ place, prize }) => {
    const holder = ranked[place - 1] ?? null
    if (place >= me.rank) {
      return { place, prize, holder, needed: 0, status: place === me.rank ? 'current' : 'secured' }
    }
    return {
      place,
      prize,
      holder,
      needed: holder ? amountToPass(me.value, holder.value, metric) : 0,
      status: 'target',
    }
  })

  return {
    found: true,
    metric,
    me,
    rank: me.rank,
    value: me.value,
    prize: prizeAt(me.rank),
    inPrizeZone: me.rank <= lastPrizePlace,
    lastPrizePlace,
    above,
    below,
    gapToNext: above ? amountToPass(me.value, above.value, metric) : 0,
    leadOverBelow: below ? me.value - below.value : null,
    nextPrize: above ? prizeAt(above.rank) : 0,
    averageGift: me.count > 0 ? me.total / me.count : 0,
    targets,
  }
}

/**
 * Scores how worthwhile the next move up is: extra prize money gained per
 * dollar of effort. For supporter contests, effort is the number of new
 * supporters × your average gift.
 */
export function opportunity(pos, ladder) {
  const prizeAt = (rank) => ladder.find((p) => p.place === rank)?.prize ?? 0
  if (!pos.found) {
    return { kind: 'none', gain: 0, effortUnits: null, effortUsd: null, score: 0 }
  }
  if (!pos.above) {
    return { kind: 'leading', gain: 0, effortUnits: 0, effortUsd: 0, score: 0 }
  }
  const nextPrizeTarget = pos.targets
    .filter((t) => t.status === 'target' && t.prize > pos.prize)
    .sort((a, b) => b.place - a.place)[0]
  if (!nextPrizeTarget) {
    return { kind: 'none', gain: 0, effortUnits: null, effortUsd: null, score: 0 }
  }
  const effortUnits = nextPrizeTarget.needed
  const effortUsd = pos.metric === 'count' ? effortUnits * (pos.averageGift || 1) : effortUnits
  const gain = nextPrizeTarget.prize - prizeAt(pos.rank)
  return {
    kind: 'climb',
    targetPlace: nextPrizeTarget.place,
    gain,
    effortUnits,
    effortUsd,
    score: gain / Math.max(effortUsd, 1),
  }
}
