// System layer — end-to-end tests for every MCP spec method.
// This test suite IS the minimal complete MCP server validation.
import { describe, it, afterEach } from 'node:test'
import { strict as assert } from 'node:assert'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCore } from './helper.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')

let currentCore = null

async function setup(overrides = {}) {
  currentCore = await createCore({ configDir, overrides })
  return currentCore
}

async function send(core, method, params, id = 1) {
  return core.handle({ jsonrpc: '2.0', method, id, params })
}

describe('System Layer', () => {

  afterEach(() => {
    currentCore?.lifecycle?.cleanup()
    currentCore = null
  })

  // ===== Lifecycle =====

  it('initialize returns protocolVersion + capabilities + serverInfo', async () => {
    const core = await setup({ server: { name: 'test-server', version: '9.9.9' } })
    const res = await send(core, 'initialize')
    assert.equal(res.result.protocolVersion, '2025-03-26')
    assert.equal(res.result.serverInfo.name, 'test-server')
    assert.equal(res.result.serverInfo.version, '9.9.9')
    assert.ok(res.result.capabilities.tools)
    assert.ok(res.result.capabilities.resources)
    assert.ok(res.result.capabilities.prompts)
    assert.ok(res.result.capabilities.logging)
  })

  it('notifications/initialized returns null', async () => {
    const core = await setup()
    const res = await send(core, 'notifications/initialized', {}, undefined)
    assert.equal(res, null)
  })

  it('ping → empty result', async () => {
    const core = await setup()
    const res = await send(core, 'ping')
    assert.deepEqual(res.result, {})
  })

  // ===== Tools =====

  it('tools/list returns categories from tools.json', async () => {
    const core = await setup()
    const res = await send(core, 'tools/list')
    assert.ok(res.result.tools.length >= 1)
    const example = res.result.tools.find(t => t.name === 'example')
    assert.ok(example, 'should have example category')
    assert.ok(example.inputSchema.properties.action.enum.includes('greet'))
    assert.ok(example.inputSchema.properties.action.enum.includes('echo'))
    assert.ok(example.inputSchema.properties.format, 'should have format param')
  })

  it('tools/call greet — md format (default)', async () => {
    const core = await setup()
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: { action: 'greet', name: 'Test', lang: 'zh' }
    })
    assert.ok(res.result.content[0].text.includes('你好'))
    assert.ok(res.result.content[0].text.includes('Test'))
    assert.ok(res.result.content[0].text.includes('**'))
  })

  it('tools/call greet — json format override', async () => {
    const core = await setup()
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: { action: 'greet', name: 'JSON', format: 'json' }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, JSON!')
  })

  it('tools/call echo — validates required field', async () => {
    const core = await setup()
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: { action: 'echo', text: 'hello' }
    })
    assert.ok(!res.result.isError)
    assert.ok(res.result.content[0].text.includes('hello'))
  })

  it('tools/call unknown action → error', async () => {
    const core = await setup()
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: { action: 'nonexistent' }
    })
    assert.ok(res.result.isError)
    assert.ok(res.result.content[0].text.includes('nonexistent'))
  })

  it('tools/call no action → list available actions', async () => {
    const core = await setup()
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: {}
    })
    assert.ok(!res.result.isError)
    const text = res.result.content[0].text
    assert.ok(text.includes('greet'))
    assert.ok(text.includes('echo'))
  })

  // ===== Resources =====

  it('resources/list → empty array (minimal server)', async () => {
    const core = await setup()
    const res = await send(core, 'resources/list')
    assert.deepEqual(res.result.resources, [])
  })

  it('resources/templates/list → empty array', async () => {
    const core = await setup()
    const res = await send(core, 'resources/templates/list')
    assert.deepEqual(res.result.resourceTemplates, [])
  })

  it('resources/read unknown → error in contents', async () => {
    const core = await setup()
    const res = await send(core, 'resources/read', { uri: 'test://missing' })
    assert.ok(res.result.contents[0].text.includes('not found'))
  })

  it('resources/subscribe → empty result', async () => {
    const core = await setup()
    const res = await send(core, 'resources/subscribe', { uri: 'test://foo' })
    assert.deepEqual(res.result, {})
  })

  it('resources/unsubscribe → empty result', async () => {
    const core = await setup()
    const res = await send(core, 'resources/unsubscribe', { uri: 'test://foo' })
    assert.deepEqual(res.result, {})
  })

  // ===== Prompts =====

  it('prompts/list → empty array (minimal server)', async () => {
    const core = await setup()
    const res = await send(core, 'prompts/list')
    assert.deepEqual(res.result.prompts, [])
  })

  it('prompts/get unknown → error', async () => {
    const core = await setup()
    const res = await send(core, 'prompts/get', { name: 'missing' })
    assert.equal(res.error.code, -32602)
    assert.ok(res.error.message.includes('not found'))
  })

  // ===== Completion =====

  it('completion/complete → empty values', async () => {
    const core = await setup()
    const res = await send(core, 'completion/complete', {
      ref: { type: 'ref/prompt', name: 'test' },
      argument: { name: 'arg', value: 'val' }
    })
    assert.deepEqual(res.result.completion.values, [])
  })

  // ===== Logging =====

  it('logging/setLevel → empty result', async () => {
    const core = await setup()
    const res = await send(core, 'logging/setLevel', { level: 'debug' })
    assert.deepEqual(res.result, {})
  })

  // ===== Cancellation =====

  it('notifications/cancelled → null (no response)', async () => {
    const core = await setup()
    const res = await send(core, 'notifications/cancelled', {
      requestId: 'nonexistent', reason: 'test'
    }, undefined)
    assert.equal(res, null)
  })

  // ===== Error handling =====

  it('unknown method → -32601', async () => {
    const core = await setup()
    const res = await send(core, 'unknown/method')
    assert.equal(res.error.code, -32601)
  })

  it('invalid jsonrpc → error', async () => {
    const core = await setup()
    const res = await core.handle({ method: 'ping', id: 9 })
    assert.ok(res.error)
    assert.equal(res.error.code, -32603)
  })

  // ===== Runtime =====

  it('lifecycle state transitions', async () => {
    const core = await setup()
    assert.equal(core.lifecycle.getState(), 'init')
    core.lifecycle.ready()
    assert.equal(core.lifecycle.getState(), 'ready')
  })

  it('runtime accessible from core', async () => {
    const core = await setup({ log: { level: 'debug' } })
    assert.equal(core.runtime.log.level, 'debug')
    assert.equal(core.runtime.transport.type, 'stdio')
  })

  it('global output format from runtime schema', async () => {
    const core = await setup({ output: { format: 'json' } })
    const res = await send(core, 'tools/call', {
      name: 'example', arguments: { action: 'greet', name: 'Global' }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, Global!')
  })

  // ===== Transport notifications (builders) =====

  it('transport notification builders produce valid JSON-RPC', async () => {
    const core = await setup()
    const t = core.protocol

    const n1 = t.notifyToolsChanged()
    assert.equal(n1.jsonrpc, '2.0')
    assert.equal(n1.method, 'notifications/tools/list_changed')

    const n2 = t.notifyResourcesChanged()
    assert.equal(n2.method, 'notifications/resources/list_changed')

    const n3 = t.notifyResourceUpdated('test://uri')
    assert.equal(n3.method, 'notifications/resources/updated')
    assert.equal(n3.params.uri, 'test://uri')

    const n4 = t.notifyPromptsChanged()
    assert.equal(n4.method, 'notifications/prompts/list_changed')

    const n5 = t.notifyProgress('tok', 50, 100, 'halfway')
    assert.equal(n5.method, 'notifications/progress')
    assert.equal(n5.params.progress, 50)
    assert.equal(n5.params.total, 100)

    const n6 = t.notifyLog('info', 'test', { msg: 'hello' })
    assert.equal(n6.method, 'notifications/message')
    assert.equal(n6.params.level, 'info')
  })
})
