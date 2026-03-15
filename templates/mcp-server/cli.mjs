#!/usr/bin/env node
// cli.mjs — CLI entry point. Reuses core, skips JSON-RPC transport.

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from './core/env.mjs'
import { createCore } from './project/core.mjs'
import { runCLI } from './adapters/cli.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, 'project', 'config')

loadEnv()

const core = createCore({ configDir, overrides: { log: { level: 'silent' } } })
runCLI(core)
