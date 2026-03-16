// Test helper — thin wrapper over assemble().

import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assemble } from '../server/assemble.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')
const projectDir = join(__dirname, '..', 'project')

export async function createCore({ configDir: cd, overrides = {} } = {}) {
  return assemble({ configDir: cd || configDir, projectDir, overrides })
}
