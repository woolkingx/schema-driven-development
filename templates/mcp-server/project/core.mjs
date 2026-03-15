// core.mjs — Assembly: config.json as root, one baseDir, $ref resolves all.
// This is the minimal complete MCP server — all spec capabilities wired with bus handlers.

// ===== YOUR CONFIGURATION =====
import { handlers as exampleHandlers } from './handlers/example.mjs'
const allHandlers = { ...exampleHandlers }
// ===== END CONFIGURATION =====

// Framework wiring below — generally don't modify
import { createBus } from '../core/bus.mjs'
import { createLogger } from '../core/log.mjs'
import { createLifecycle } from '../core/lifecycle.mjs'
import { createDispatch } from '../core/dispatch.mjs'
import { createTransport } from '../adapters/transport.mjs'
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
  const rt = new ObjectTree(overrides, runtimeSchema, rtLoader).withDefaults()

  const lifecycle = createLifecycle(rt.lifecycle, async () => {})

  const bus = createBus()
  createLogger(bus, rt.log)

  const ctx = { configDir, output: rt.output, http: rt.transport.http }

  const toolsLoader = new Loader(toolsSchema, configDir)
  const { getToolList } = createDispatch(
    bus, toolsSchema, toolsLoader, allHandlers, ctx
  )

  // ===== Capabilities — declare what this server supports =====
  const capabilities = {
    tools: { listChanged: false },
    resources: { subscribe: false, listChanged: false },
    prompts: { listChanged: false },
    logging: {}
  }

  const transport = createTransport(bus, {
    toolList: getToolList(),
    serverInfo: rt.server,
    protocolVersion: rt.protocolVersion,
    errorCodes: rt.errorCodes,
    capabilities
  })

  // ===== Resource handlers (minimal — override in your project) =====

  bus.handle('resources/list', () => ({ resources: [] }))
  bus.handle('resources/templates/list', () => ({ resourceTemplates: [] }))
  bus.handle('resources/read', (params) => {
    throw new Error(`Resource not found: ${params?.uri}`)
  })

  // ===== Prompt handlers (minimal — override in your project) =====

  bus.handle('prompts/list', () => ({ prompts: [] }))
  bus.handle('prompts/get', (params) => {
    throw new Error(`Prompt not found: ${params?.name}`)
  })

  // ===== Completion handler (minimal) =====

  bus.handle('completion/complete', () => ({ completion: { values: [] } }))

  // ===== Logging level handler =====

  bus.handle('logging/setLevel', ({ level }) => {
    rt.log.level = level
  })

  // ===== Core handle function =====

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

  return { handle, lifecycle, runtime: rt, errorCodes: rt.errorCodes, transport, bus }
}
