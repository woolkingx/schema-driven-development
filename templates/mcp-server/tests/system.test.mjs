// Test 3: System layer — end-to-end: createCore → handle → response
import { describe, it, afterEach } from 'node:test'
import { strict as assert } from 'node:assert'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCore } from '../project/core.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')

let currentCore = null

function setup(overrides = {}) {
  currentCore = createCore({ configDir, overrides })
  return currentCore
}

describe('System Layer', () => {

  afterEach(() => {
    currentCore?.lifecycle?.cleanup()
    currentCore = null
  })

  it('initialize returns serverInfo from runtime schema', async () => {
    const core = setup({ server: { name: 'test-server', version: '9.9.9' } })
    const res = await core.handle({ jsonrpc: '2.0', method: 'initialize', id: 1 })
    assert.equal(res.result.protocolVersion, '2025-03-26')
    assert.equal(res.result.serverInfo.name, 'test-server')
    assert.equal(res.result.serverInfo.version, '9.9.9')
  })

  it('tools/list returns categories from tools.json', async () => {
    const core = setup()
    const res = await core.handle({ jsonrpc: '2.0', method: 'tools/list', id: 2 })
    assert.ok(res.result.tools.length >= 1)
    const example = res.result.tools.find(t => t.name === 'example')
    assert.ok(example, 'should have example category')
    assert.ok(example.inputSchema.properties.action.enum.includes('greet'))
    assert.ok(example.inputSchema.properties.action.enum.includes('echo'))
    assert.ok(example.inputSchema.properties.format, 'should have format param')
  })

  it('tools/call greet — md format (default)', async () => {
    const core = setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 3,
      params: { name: 'example', arguments: { action: 'greet', name: 'Test', lang: 'zh' } }
    })
    assert.ok(res.result.content[0].text.includes('你好'))
    assert.ok(res.result.content[0].text.includes('Test'))
    // md format: should contain ** bold markers
    assert.ok(res.result.content[0].text.includes('**'))
  })

  it('tools/call greet — json format override', async () => {
    const core = setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 4,
      params: { name: 'example', arguments: { action: 'greet', name: 'JSON', format: 'json' } }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, JSON!')
  })

  it('tools/call echo — validates required field', async () => {
    const core = setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 5,
      params: { name: 'example', arguments: { action: 'echo', text: 'hello' } }
    })
    assert.ok(!res.result.isError)
    // Should have text, length, timestamp
    const text = res.result.content[0].text
    assert.ok(text.includes('hello'))
  })

  it('tools/call unknown action → error', async () => {
    const core = setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 6,
      params: { name: 'example', arguments: { action: 'nonexistent' } }
    })
    assert.ok(res.result.isError)
    assert.ok(res.result.content[0].text.includes('nonexistent'))
  })

  it('tools/call no action → list available actions', async () => {
    const core = setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 7,
      params: { name: 'example', arguments: {} }
    })
    assert.ok(!res.result.isError)
    const text = res.result.content[0].text
    assert.ok(text.includes('greet'))
    assert.ok(text.includes('echo'))
  })

  it('unknown method → -32601', async () => {
    const core = setup()
    const res = await core.handle({ jsonrpc: '2.0', method: 'unknown/method', id: 8 })
    assert.equal(res.error.code, -32601)
  })

  it('invalid jsonrpc → error', async () => {
    const core = setup()
    const res = await core.handle({ method: 'ping', id: 9 })
    assert.ok(res.error)
    assert.equal(res.error.code, -32603)
  })

  it('ping → empty result', async () => {
    const core = setup()
    const res = await core.handle({ jsonrpc: '2.0', method: 'ping', id: 10 })
    assert.deepEqual(res.result, {})
  })

  it('lifecycle state transitions', () => {
    const core = setup()
    assert.equal(core.lifecycle.getState(), 'init')
    core.lifecycle.ready()
    assert.equal(core.lifecycle.getState(), 'ready')
  })

  it('runtime accessible from core', () => {
    const core = setup({ log: { level: 'debug' } })
    assert.equal(core.runtime.log.level, 'debug')
    assert.equal(core.runtime.transport.type, 'stdio')
  })

  it('global output format from runtime schema', async () => {
    const core = setup({ output: { format: 'json' } })
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 11,
      params: { name: 'example', arguments: { action: 'greet', name: 'Global' } }
    })
    // Global format = json, should be parseable
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, Global!')
  })
})
