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

describe('Edge cases', () => {
  afterEach(() => {
    currentCore?.cleanup?.()
    currentCore = null
  })

  it('tools/call with no params key returns error', async () => {
    const core = await setup()
    const res = await core.handle({ jsonrpc: '2.0', method: 'tools/call', id: 1 })
    assert.ok(res.error || res.result?.isError)
  })

  it('tools/call with params.name missing returns error', async () => {
    const core = await setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 2,
      params: { arguments: { action: 'greet' } }
    })
    assert.ok(res.error || res.result?.isError)
  })

  it('tools/call with action in schema but no handler returns isError', async () => {
    const core = await setup()
    // 'example' category exists but we call an action that exists in schema
    // but has no registered handler — use a valid action name pattern
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 3,
      params: { name: 'example', arguments: { action: 'nonexistent' } }
    })
    assert.ok(res.result?.isError)
  })

  it('multiple rapid parallel requests all return valid responses', async () => {
    const core = await setup()
    const requests = Array.from({ length: 10 }, (_, i) => core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 100 + i,
      params: { name: 'example', arguments: { action: 'greet', name: `User${i}` } }
    }))
    const results = await Promise.all(requests)
    for (const res of results) {
      assert.ok(res.result, 'each response should have a result')
      assert.ok(res.result.content[0].text.length > 0)
    }
  })

  it('empty string method returns error', async () => {
    const core = await setup()
    const res = await core.handle({ jsonrpc: '2.0', method: '', id: 4 })
    assert.ok(res.error)
  })

  it('very long method name returns error without hanging', async () => {
    const core = await setup()
    const longMethod = 'x'.repeat(10000)
    const res = await core.handle({ jsonrpc: '2.0', method: longMethod, id: 5 })
    assert.ok(res.error)
  })
})
