/**
 * Decides when a rank change is real. A new rank must be seen in two
 * consecutive snapshots before it is reported, so a one-off data glitch never
 * triggers a false "moved up / dropped" alert.
 */
export function createRankWatcher(confirmations = 2) {
  const state = new Map() // key -> { confirmed, pending, seen }

  /** Returns null, or { from, to, up } when a change is confirmed. */
  return function observe(key, rank) {
    if (!rank) return null
    const w = state.get(key)
    if (!w) {
      state.set(key, { confirmed: rank, pending: null, seen: 0 })
      return null
    }
    if (rank === w.confirmed) {
      w.pending = null
      w.seen = 0
      return null
    }
    if (w.pending === rank) w.seen += 1
    else {
      w.pending = rank
      w.seen = 1
    }
    if (w.seen < confirmations) return null

    const from = w.confirmed
    Object.assign(w, { confirmed: rank, pending: null, seen: 0 })
    return { from, to: rank, up: rank < from }
  }
}
