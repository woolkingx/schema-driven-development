// core.mjs — Assembly: config.json as root, one baseDir, $ref resolves all.

// ===== YOUR CONFIGURATION =====
import { handlers as exampleHandlers } from './handlers/example.mjs'
const allHandlers = { ...exampleHandlers }
// ===== END CONFIGURATION =====

// Framework wiring below — generally don't modify
import { createBus } from '../core/bus.mjs'
import { createLogger } from '../core/log.mjs'
import { createLifecycle } from '../core/lifecycle.mjs'
import { createDispatch } from '../core/dispatch.mjs'
import { createProtocol } from '../adapters/protocol.mjs'
import { Loader, ObjectTree } from '../core/schema2object.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function createCore({ configDir, overrides = {} }) {
  const configSchema = JSON.parse(readFileSync(join(configDir, 'config.json'), 'utf8'))
  const runtimeSchema = JSON.parse(readFileSync(join(configDir, 'runtime.schema.json'), 'utf8'))
  const mcpSchema = JSON.parse(readFileSync(join(configDir, 'mcp-schema.json'), 'utf8'))
  const toolsSchema = JSON.parse(readFileSync(join(configDir, 'tools.json'), 'utf8'))

  const loader = new Loader(configSchema, configDir)

  const rtLoader = new Loader(runtimeSchema, configDir)
  const rt = new ObjectTree(overrides, runtimeSchema, rtLoader).withDefaults().toDict()

  const errorCodes = new ObjectTree({}, mcpSchema.definitions.ErrorCode).withDefaults().toDict()

  const lifecycle = createLifecycle(rt.lifecycle, async () => {})

  const bus = createBus()
  createLogger(bus, rt.log)

  const ctx = { configDir, output: rt.output, http: rt.http }

  const toolsLoader = new Loader(toolsSchema, configDir)
  const { getToolList } = createDispatch(
    bus, toolsSchema, toolsLoader, allHandlers, ctx
  )

  createProtocol(bus, mcpSchema, getToolList(), rt.server)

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
        error: { code: errorCodes.INTERNAL_ERROR, message: 'Internal error' }
      }
    }
  }

  return { handle, lifecycle, runtime: rt, errorCodes }
}
