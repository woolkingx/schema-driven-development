#!/usr/bin/env node
// main.mjs — Single entry point. Parse CLI → assemble → select adapter → start.
//
// Usage:
//   node main.mjs start              foreground, stdio (default)
//   node main.mjs start --sse        foreground, HTTP+SSE
//   node main.mjs start --daemon     daemon, HTTP+SSE, pidfile
//   node main.mjs start --debug      foreground with debug logging
//   node main.mjs stop               stop daemon via pidfile
//   node main.mjs status             check if daemon is running
//   node main.mjs cli [cat] [action] CLI mode, no transport

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadEnv } from './foundation/env.mjs'
import { assemble } from './server/assemble.mjs'
import { startStdio } from './adapters/stdio.mjs'
import { startSSE } from './adapters/sse.mjs'
import { runCLI } from './adapters/cli.mjs'
import { daemonize, stopDaemon, statusDaemon } from './adapters/daemon.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, 'project', 'config')
const projectDir = join(__dirname, 'project')

// ── Parse CLI ───────────────────────────────────────────────────────────────

const argv = process.argv.slice(2)
const command = argv[0] || 'start'

// ── Always load env first ───────────────────────────────────────────────────

loadEnv()

// ── Commands that don't need full boot ──────────────────────────────────────

if (command === 'stop') {
  const { runtime } = await assemble({ configDir, projectDir })
  stopDaemon(runtime.process)
  process.exit(0)
}

if (command === 'status') {
  const { runtime } = await assemble({ configDir, projectDir })
  const alive = statusDaemon(runtime.process)
  process.exit(alive ? 0 : 1)
}

// ── Full boot ───────────────────────────────────────────────────────────────

const overrides = buildOverrides(argv)
const { handle, lifecycle, runtime, errorCodes } = await assemble({ configDir, projectDir, overrides })

if (command === 'cli') {
  const cliArgs = argv.slice(1).filter(a => !a.startsWith('--'))
  runCLI({ handle, lifecycle }, cliArgs)
} else if (command === 'start') {
  if (runtime.process.mode === 'daemon') {
    daemonize(runtime.process)
  }
  if (runtime.transport.type === 'sse') {
    startSSE({ handle, lifecycle, errorCodes }, runtime.transport)
  } else {
    startStdio({ handle, errorCodes })
  }
  lifecycle.ready()
} else {
  process.stderr.write(`Unknown command: ${command}. Use: start, stop, status, cli\n`)
  process.exit(1)
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function buildOverrides(argv) {
  const flags = new Set(argv.filter(a => a.startsWith('--')).map(a => a.slice(2)))
  const o = {}
  if (flags.has('debug')) o.log = { level: 'debug' }
  if (flags.has('daemon')) {
    o.process = { mode: 'daemon' }
    if (!flags.has('sse')) o.transport = { type: 'sse' }
  }
  if (flags.has('sse')) o.transport = { ...(o.transport || {}), type: 'sse' }

  const portIdx = argv.indexOf('--port')
  if (portIdx !== -1 && argv[portIdx + 1]) {
    const p = parseInt(argv[portIdx + 1], 10)
    if (p >= 1 && p <= 65535) o.transport = { ...(o.transport || {}), port: p }
  }
  const hostIdx = argv.indexOf('--host')
  if (hostIdx !== -1 && argv[hostIdx + 1]) {
    o.transport = { ...(o.transport || {}), host: argv[hostIdx + 1] }
  }
  return o
}
