// Structured logger: per-event debug + per-request summary + audit file
// All defaults from runtime.schema.json LogConfig.

import { appendFile } from 'node:fs'

export function createLogger(bus, logConfig) {
  let { level, auditFile, logPurgeMs, maxTrackedRequests } = logConfig
  const requests = new Map()

  bus.handle('log', (msg) => {
    const { reqId, event, status, duration, error, ts } = msg

    // Debug: every event, immediately
    if (level === 'debug') {
      const iso = new Date(ts).toISOString()
      const rid = reqId ? `[${reqId}]` : ''
      const err = error ? ` ERROR: ${error}` : ''
      process.stderr.write(`[${iso}]${rid}[${event}] ${status} ${duration}ms${err}\n`)
    }

    // Request summary: collect events, emit on route completion
    if (level !== 'silent' && reqId) {
      if (!requests.has(reqId)) {
        requests.set(reqId, { ts, events: [], method: null, tool: null })
      }
      const req = requests.get(reqId)
      req.events.push({ event, status, duration, error })

      if (event === 'validate' && msg.payload?.method) req.method = msg.payload.method
      if (event === 'dispatch' && msg.payload?.name) req.tool = msg.payload.name

      if (event === 'route') {
        const total = Date.now() - req.ts
        const parts = req.events.map(e =>
          `${e.event}:${e.duration}ms${e.error ? '!' : ''}`
        ).join(' ')
        const label = req.tool ? `${req.method} ${req.tool}` : req.method || '?'
        const st = status === 'completed' ? '→' : '✗'
        process.stderr.write(`${reqId} ${label} ${st} ${total}ms [${parts}]\n`)
        requests.delete(reqId)
      }

      if (requests.size > maxTrackedRequests) {
        const cutoff = Date.now() - logPurgeMs
        for (const [id, r] of requests) {
          if (r.ts < cutoff) requests.delete(id)
        }
      }
    }

    // Audit file: structured JSON per event
    if (auditFile) {
      const { payload, ...record } = msg
      appendFile(auditFile, JSON.stringify(record) + '\n', (err) => {
        if (err) process.stderr.write(`[log] audit write error: ${err.message}\n`)
      })
    }
  })

  function setLevel(newLevel) { level = newLevel }
  return { setLevel }
}
