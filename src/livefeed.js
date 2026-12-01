/**
 * Reads LaunchGood's public `ranked-stats` Server-Sent Events stream.
 * Every connection starts with a fresh full snapshot, so we read the first
 * `data:` event, close the connection, and repeat on a timer. This keeps load
 * predictable and always shows the newest numbers.
 */
export async function fetchSnapshot(url, { timeoutMs = 15_000, signal } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Timed out')), timeoutMs)
  signal?.addEventListener('abort', () => controller.abort(signal.reason), { once: true })

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/event-stream' },
      cache: 'no-store',
    })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) throw new Error('Stream closed before data arrived')
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      const data = firstEventData(buffer)
      if (data !== null) return JSON.parse(data)
    }
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

/** Returns the joined `data:` payload of the first complete SSE event, if any. */
export function firstEventData(buffer) {
  let rest = buffer
  let end
  while ((end = rest.indexOf('\n\n')) >= 0) {
    const block = rest.slice(0, end)
    rest = rest.slice(end + 2)
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')
    if (data) return data
  }
  return null
}

/**
 * Polls several URLs on a shared timer. `onData(key, payload)` fires per
 * successful snapshot; `onStatus(status)` reports 'live' | 'error'.
 * Backs off exponentially (up to 60s) after consecutive failures.
 */
export function startPolling({ sources, intervalMs, hiddenIntervalMs, onData, onStatus }) {
  let failures = 0
  let timer = null
  let stopped = false
  let inFlight = null
  let generation = 0

  async function tick() {
    if (stopped) return
    const gen = ++generation
    const controller = new AbortController()
    inFlight = controller
    const results = await Promise.allSettled(
      sources.map(async ({ key, url }) => {
        const payload = await fetchSnapshot(url, { signal: controller.signal })
        if (gen === generation) onData(key, payload)
      }),
    )
    // A newer tick (manual refresh / tab focus) superseded this one.
    if (stopped || gen !== generation) return
    const errors = results.filter((r) => r.status === 'rejected')
    if (errors.length === results.length) {
      failures += 1
      onStatus('error', errors[0].reason)
    } else {
      failures = 0
      onStatus('live')
    }
    schedule()
  }

  function schedule() {
    const base = document.hidden ? hiddenIntervalMs : intervalMs
    const delay = failures ? Math.min(60_000, base * 2 ** failures) : base
    timer = setTimeout(tick, delay)
  }

  function onVisibility() {
    if (!document.hidden && !stopped) {
      clearTimeout(timer)
      inFlight?.abort()
      tick()
    }
  }

  document.addEventListener('visibilitychange', onVisibility)
  tick()

  return {
    refreshNow() {
      clearTimeout(timer)
      inFlight?.abort()
      tick()
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      inFlight?.abort()
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
