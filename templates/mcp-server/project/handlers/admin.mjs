// Admin handlers — server introspection and diagnostics.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Loader, validate } from '../../foundation/schema2object.mjs'

export function config({ section }, ctx) {
  const rt = ctx.runtime
  if (section === 'all') {
    return {
      server: rt.server,
      log: rt.log,
      output: rt.output,
      lifecycle: rt.lifecycle,
      transport: rt.transport
    }
  }
  if (rt[section] === undefined) {
    throw new Error(`Unknown config section: ${section}`)
  }
  return { [section]: rt[section] }
}

export function test({ verbose }, ctx) {
  const rt = ctx.runtime
  const sections = ['server', 'log', 'output', 'lifecycle']
  const results = []
  let pass = true

  for (const name of sections) {
    const value = rt[name]
    const ok = value !== undefined && value !== null
    if (!ok) pass = false
    const entry = { section: name, status: ok ? 'ok' : 'missing' }
    if (verbose && ok) entry.defaults = value
    results.push(entry)
  }

  return { pass, results }
}

export function status(_input, ctx) {
  const lc = ctx.lifecycle
  const bus = ctx.bus
  const stats = bus.stats()
  const uptimeMs = Date.now() - lc.getStartedAt()
  const uptimeSec = Math.floor(uptimeMs / 1000)
  const h = Math.floor(uptimeSec / 3600)
  const m = Math.floor((uptimeSec % 3600) / 60)
  const s = uptimeSec % 60
  return {
    state: lc.getState(),
    uptime: `${h}h ${m}m ${s}s`,
    uptimeMs,
    requests: stats.requests,
    messages: stats.messages,
    handlers: stats.handlers
  }
}

export function schema({ file, definition, data }, ctx) {
  const schemaText = readFileSync(join(ctx.configDir, file), 'utf8')
  const schemaDoc = JSON.parse(schemaText)

  // No definition specified — list all definitions
  if (!definition) {
    const defs = schemaDoc.definitions || {}
    const list = Object.entries(defs).map(([name, def]) => ({
      name,
      type: def.type || '(composite)',
      description: def.description || ''
    }))
    return { file, definitions: list }
  }

  // Show specific definition
  const def = schemaDoc.definitions?.[definition]
  if (!def) {
    const available = Object.keys(schemaDoc.definitions || {}).join(', ')
    throw new Error(`Definition "${definition}" not found in ${file}. Available: ${available}`)
  }

  const result = { file, definition, schema: def }

  // Validate data if provided
  if (data !== undefined) {
    const loader = new Loader(schemaDoc, ctx.configDir)
    result.validation = validate(data, def, loader)
  }

  return result
}

