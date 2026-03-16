// Server assembly — schema → ObjectTree → wire → ready.
// L2: the single assembly point. main.mjs and tests both call this.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { createBus } from '../foundation/bus.mjs'
import { createLifecycle } from '../foundation/lifecycle.mjs'
import { Loader, ObjectTree } from '../foundation/schema2object.mjs'

import { createLogger } from './log.mjs'
import { createProtocol } from './protocol.mjs'
import { loadHandlers, createDispatch } from './dispatch.mjs'

/**
 * Assemble a fully wired MCP server from schema files.
 * @param {object} options
 * @param {string} options.configDir - path to config/ directory
 * @param {string} options.projectDir - path to project/ directory (for x-handler resolution)
 * @param {object} [options.overrides] - sparse runtime overrides
 * @returns {Promise<{ handle, bus, lifecycle, runtime, protocol }>}
 */
export async function assemble({ configDir, projectDir, overrides = {} }) {
  // Load schemas
  const loadJSON = name => JSON.parse(readFileSync(join(configDir, name), 'utf8'))

  const runtimeSchema = loadJSON('runtime.schema.json')
  const toolsSchema = loadJSON('tools.json')

  // L1: foundation
  const rtLoader = new Loader(runtimeSchema, configDir)
  const rt = new ObjectTree(overrides, runtimeSchema, rtLoader).withDefaults()

  const bus = createBus()
  const lifecycle = createLifecycle(rt.lifecycle, async () => {})

  // L2: server wiring
  createLogger(bus, rt.log)

  const toolsLoader = new Loader(toolsSchema, configDir)
  const handlers = await loadHandlers(toolsSchema, projectDir)

  const ctx = { configDir, output: rt.output, http: rt.transport?.http, runtime: rt, bus, lifecycle }
  const { toolList } = createDispatch(bus, toolsSchema, toolsLoader, handlers, ctx)

  // Default MCP handlers — only register if not already present
  const defaults = {
    'resources/list': () => ({ resources: [] }),
    'resources/templates/list': () => ({ resourceTemplates: [] }),
    'resources/read': (params) => { throw new Error(`Resource not found: ${params?.uri}`) },
    'prompts/list': () => ({ prompts: [] }),
    'prompts/get': (params) => { throw new Error(`Prompt not found: ${params?.name}`) },
    'completion/complete': () => ({ completion: { values: [] } }),
    'logging/setLevel': ({ level }) => { rt.log.level = level }
  }
  for (const [event, fn] of Object.entries(defaults)) {
    if (!bus.has(event)) bus.handle(event, fn)
  }

  const protocol = createProtocol(bus, {
    toolList,
    serverInfo: rt.server,
    protocolVersion: rt.protocolVersion,
    errorCodes: rt.errorCodes
  })

  // The single interface L3 adapters receive
  async function handle(message) {
    const reqId = bus.newRequest()
    try {
      const validated = await bus.send('validate', message, reqId)
      return await bus.send('route', validated, reqId)
    } catch (err) {
      process.stderr.write(`Internal error: ${err.message}\n`)
      return {
        jsonrpc: '2.0',
        id: message?.id ?? null,
        error: { code: rt.errorCodes.INTERNAL_ERROR, message: 'Internal error' }
      }
    }
  }

  return { handle, bus, lifecycle, runtime: rt, protocol, errorCodes: rt.errorCodes }
}
