#!/usr/bin/env node
// server.mjs — Entry point. One config dir, CLI overrides, start.

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from './core/env.mjs'
import { createCore } from './project/core.mjs'
import { startStdio } from './adapters/stdio.mjs'
import { startSSE } from './adapters/sse.mjs'
import { runCLI } from './adapters/cli.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, 'project', 'config')

loadEnv()

// CLI args → sparse overrides (schema fills the rest)
const argv = process.argv.slice(2)
const overrides = {}

if (argv.includes('--debug')) overrides.log = { level: 'debug' }
if (argv.includes('--sse')) overrides.transport = { type: 'sse' }
if (argv.includes('--cli') || argv[0] === 'cli') {
  overrides.transport = { type: 'cli' }
  if (!overrides.log) overrides.log = { level: 'silent' }
  else overrides.log.level = 'silent'
}

const portIdx = argv.indexOf('--port')
if (portIdx !== -1 && argv[portIdx + 1]) {
  const p = parseInt(argv[portIdx + 1], 10)
  if (p >= 1 && p <= 65535) overrides.transport = { ...overrides.transport, port: p }
  else process.stderr.write('Invalid port, using schema default\n')
}

const hostIdx = argv.indexOf('--host')
if (hostIdx !== -1 && argv[hostIdx + 1]) {
  overrides.transport = { ...overrides.transport, host: argv[hostIdx + 1] }
}

const core = createCore({ configDir, overrides })
const rt = core.runtime

// Start transport
if (rt.transport.type === 'cli') {
  // CLI mode: pass remaining args after 'cli' or '--cli'
  const cliIdx = Math.max(argv.indexOf('cli'), argv.indexOf('--cli'))
  const cliArgs = argv.slice(cliIdx + 1).filter(a => a !== '--debug')
  runCLI(core, cliArgs)
} else {
  const transports = { stdio: startStdio, sse: startSSE }
  const start = transports[rt.transport.type]
  if (!start) { process.stderr.write(`Unknown transport: ${rt.transport.type}\n`); process.exit(1) }
  start(core, rt.transport, core.errorCodes)
  core.lifecycle.ready()
}
