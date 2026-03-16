import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { createBus } from '../foundation/bus.mjs'

describe('Bus', () => {
  it('handle registers a handler that send can call', async () => {
    const bus = createBus()
    bus.handle('log', () => {})
    bus.handle('test', (payload) => payload.x + 1)
    const result = await bus.send('test', { x: 10 })
    assert.equal(result, 11)
  })

  it('send with no registered handler throws', async () => {
    const bus = createBus()
    await assert.rejects(() => bus.send('missing', {}), /no handler: missing/)
  })

  it('handle same event twice — second overwrites first', async () => {
    const bus = createBus()
    bus.handle('log', () => {})
    bus.handle('dup', () => 'first')
    bus.handle('dup', () => 'second')
    const result = await bus.send('dup', {})
    assert.equal(result, 'second')
  })

  it('newRequest returns unique IDs', () => {
    const bus = createBus()
    const a = bus.newRequest()
    const b = bus.newRequest()
    assert.notEqual(a, b)
    assert.ok(a.startsWith('req_'))
    assert.ok(b.startsWith('req_'))
  })

  it('async handler works', async () => {
    const bus = createBus()
    bus.handle('log', () => {})
    bus.handle('async-op', async (payload) => {
      await new Promise(r => setTimeout(r, 5))
      return payload.val * 2
    })
    const result = await bus.send('async-op', { val: 21 })
    assert.equal(result, 42)
  })

  it('send passes reqId to handler', async () => {
    const bus = createBus()
    bus.handle('log', () => {})
    let receivedReqId
    bus.handle('check-req', (_payload, reqId) => { receivedReqId = reqId })
    await bus.send('check-req', {}, 'req_99')
    assert.equal(receivedReqId, 'req_99')
  })

  it('handler error propagates through send', async () => {
    const bus = createBus()
    bus.handle('log', () => {})
    bus.handle('fail', () => { throw new Error('boom') })
    await assert.rejects(() => bus.send('fail', {}), /boom/)
  })
})
