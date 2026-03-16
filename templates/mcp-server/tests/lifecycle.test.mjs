import { describe, it, afterEach } from 'node:test'
import { strict as assert } from 'node:assert'
import { createLifecycle } from '../foundation/lifecycle.mjs'

const baseConfig = {
  signals: ['SIGUSR2'],
  drainMs: 100,
  exitCode: 0,
  exitOnUncaught: false
}

let currentLifecycle = null
const originalExit = process.exit

describe('Lifecycle', () => {
  afterEach(() => {
    currentLifecycle?.cleanup()
    currentLifecycle = null
    process.exit = originalExit
  })

  it('initial state is init', () => {
    currentLifecycle = createLifecycle(baseConfig, async () => {})
    assert.equal(currentLifecycle.getState(), 'init')
  })

  it('ready() transitions to ready', () => {
    currentLifecycle = createLifecycle(baseConfig, async () => {})
    currentLifecycle.ready()
    assert.equal(currentLifecycle.getState(), 'ready')
  })

  it('shutdown() transitions through states to stopped', async () => {
    process.exit = () => {}
    let shutdownCalled = false
    currentLifecycle = createLifecycle(baseConfig, async () => { shutdownCalled = true })
    currentLifecycle.ready()
    await currentLifecycle.shutdown()
    assert.equal(currentLifecycle.getState(), 'stopped')
    assert.ok(shutdownCalled)
  })

  it('shutdown() is idempotent', async () => {
    process.exit = () => {}
    let callCount = 0
    currentLifecycle = createLifecycle(baseConfig, async () => { callCount++ })
    await currentLifecycle.shutdown()
    await currentLifecycle.shutdown()
    assert.equal(callCount, 1)
  })

  it('cleanup() removes signal listeners', () => {
    currentLifecycle = createLifecycle(
      { ...baseConfig, signals: ['SIGUSR2'] },
      async () => {}
    )
    const before = process.listenerCount('SIGUSR2')
    currentLifecycle.cleanup()
    const after = process.listenerCount('SIGUSR2')
    assert.ok(after < before)
  })

  it('exitOnUncaught: false does not register uncaughtException handler', () => {
    const before = process.listenerCount('uncaughtException')
    currentLifecycle = createLifecycle(
      { ...baseConfig, exitOnUncaught: false },
      async () => {}
    )
    const after = process.listenerCount('uncaughtException')
    assert.equal(after, before)
  })
})
