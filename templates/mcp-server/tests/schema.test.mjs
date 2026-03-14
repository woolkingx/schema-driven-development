// Test 1: Schema layer — $ref chain resolves, definitions exist, no circular deps
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Loader, ObjectTree } from '../core/schema2object.mjs'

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
    assert.deepEqual(fmt.enum, ['json', 'md'])
    assert.equal(fmt.default, 'md')
  })

  it('runtime.schema.json OutputConfig $ref config.json OutputFormat', () => {
    const ref = runtimeSchema.definitions.OutputConfig.properties.format.$ref
    assert.ok(ref.includes('config.json#/definitions/OutputFormat'))
  })

  it('mcp-schema.json has ProtocolVersion and ErrorCode', () => {
    assert.ok(mcpSchema.definitions.ProtocolVersion, 'ProtocolVersion should exist')
    assert.equal(mcpSchema.definitions.ProtocolVersion.default, '2025-03-26')
    assert.ok(mcpSchema.definitions.ErrorCode, 'ErrorCode should exist')
    assert.equal(mcpSchema.definitions.ErrorCode.properties.INTERNAL_ERROR.const, -32603)
  })

  it('runtime.schema.json has all 7 sections', () => {
    const props = runtimeSchema.properties
    for (const key of ['server', 'log', 'transport', 'output', 'http', 'cors', 'lifecycle']) {
      assert.ok(props[key], `runtime should have ${key}`)
      assert.ok(props[key].$ref, `${key} should be a $ref`)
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
    const tree = new ObjectTree({}, runtimeSchema.definitions.ServerInfo)
    const obj = tree.withDefaults().toDict()
    assert.equal(obj.name, 'my-server')
    assert.equal(obj.version, '0.1.0')
  })
})
