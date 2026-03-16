// Test 1: Schema layer — $ref chain resolves, definitions exist, no circular deps
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Loader, ObjectTree } from '../foundation/schema2object.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')

const configSchema = JSON.parse(readFileSync(join(configDir, 'config.json'), 'utf8'))
const runtimeSchema = JSON.parse(readFileSync(join(configDir, 'runtime.schema.json'), 'utf8'))
const mcpSchema = JSON.parse(readFileSync(join(configDir, 'mcp-schema.json'), 'utf8'))
const toolsSchema = JSON.parse(readFileSync(join(configDir, 'tools.json'), 'utf8'))

describe('Schema Layer', () => {

  it('config.json is root — has $ref to all sub-schemas', () => {
    const props = configSchema.properties
    assert.ok(props.protocol.$ref.includes('mcp-schema.json'))
    assert.ok(props.runtime.$ref.includes('runtime.schema.json'))
    assert.ok(props.tools.$ref.includes('tools.json'))
  })

  it('config.json defines OutputFormat — single source of truth', () => {
    const fmt = configSchema.definitions.OutputFormat
    assert.ok(fmt, 'OutputFormat definition should exist')
    assert.deepEqual(fmt.enum, ['json', 'md', 'file'])
    assert.equal(fmt.default, 'md')
  })

  it('runtime.schema.json OutputConfig $ref config.json OutputFormat', () => {
    const ref = runtimeSchema.definitions.OutputConfig.properties.format.$ref
    assert.ok(ref.includes('config.json#/definitions/OutputFormat'))
  })

  it('mcp-schema.json is official MCP protocol schema', () => {
    assert.ok(mcpSchema.definitions || mcpSchema.$defs, 'should have definitions')
    const defs = mcpSchema.definitions || mcpSchema.$defs
    assert.ok(defs.JSONRPCRequest, 'should have JSONRPCRequest')
    assert.ok(defs.JSONRPCResponse, 'should have JSONRPCResponse')
    assert.ok(defs.InitializeResult, 'should have InitializeResult')
    assert.ok(defs.ServerCapabilities, 'should have ServerCapabilities')
    assert.ok(defs.Tool, 'should have Tool')
  })

  it('runtime.schema.json has ProtocolVersion and ErrorCode', () => {
    assert.ok(runtimeSchema.definitions.ProtocolVersion, 'ProtocolVersion should exist')
    assert.equal(runtimeSchema.definitions.ProtocolVersion.default, '2025-03-26')
    assert.ok(runtimeSchema.definitions.ErrorCode, 'ErrorCode should exist')
    assert.equal(runtimeSchema.definitions.ErrorCode.properties.INTERNAL_ERROR.const, -32603)
  })

  it('runtime.schema.json has all sections', () => {
    const props = runtimeSchema.properties
    for (const key of ['protocolVersion', 'errorCodes', 'server', 'log', 'transport', 'output', 'lifecycle']) {
      assert.ok(props[key], `runtime should have ${key}`)
      assert.ok(props[key].$ref, `${key} should be a $ref`)
    }
  })

  it('transport.schema.json has transport sections', () => {
    const transportSchema = JSON.parse(readFileSync(join(configDir, 'transport.schema.json'), 'utf8'))
    const props = transportSchema.properties
    for (const key of ['type', 'port', 'host', 'endpoint', 'session', 'sse', 'cors', 'http']) {
      assert.ok(props[key], `transport should have ${key}`)
    }
  })

  it('tools.json has tools array with actions', () => {
    assert.ok(Array.isArray(toolsSchema.tools), 'tools should be array')
    assert.ok(toolsSchema.tools.length > 0, 'should have at least one category')
    const cat = toolsSchema.tools[0]
    assert.ok(cat.name, 'category should have name')
    assert.ok(Array.isArray(cat.actions), 'category should have actions')
    for (const action of cat.actions) {
      assert.ok(action.name, 'action should have name')
      assert.ok(action.inputSchema?.$ref, 'action should have inputSchema.$ref')
    }
  })

  it('Loader resolves cross-file $ref from config root', () => {
    const loader = new Loader(configSchema, configDir)
    // Should not throw
    const { node } = loader.resolve('runtime.schema.json', configSchema, configSchema)
    assert.ok(node.definitions.ServerInfo, 'should resolve runtime schema')
  })

  it('ObjectTree applies defaults from schema — no data needed', () => {
    const rtLoader = new Loader(runtimeSchema, configDir)
    const rt = new ObjectTree({}, runtimeSchema, rtLoader).withDefaults()
    assert.equal(rt.server.name, 'my-server')
    assert.equal(rt.server.version, '0.1.0')
  })
})
