// Lifecycle: init → ready → draining → stopped
// All config from runtime.schema.json LifecycleConfig.

export function createLifecycle(lifecycleConfig, onShutdown) {
  const { signals, drainMs, exitCode, exitOnUncaught } = lifecycleConfig
  let state = 'init'
  const startedAt = Date.now()

  function ready() {
    state = 'ready'
  }

  async function shutdown() {
    if (state === 'draining' || state === 'stopped') return
    state = 'draining'
    process.stderr.write(`[lifecycle] draining (${drainMs}ms)...\n`)

    const timer = setTimeout(() => {
      process.stderr.write('[lifecycle] drain timeout, force exit\n')
      process.exit(exitCode)
    }, drainMs)

    try {
      await onShutdown()
    } catch (err) {
      process.stderr.write(`[lifecycle] shutdown error: ${err.message}\n`)
    } finally {
      clearTimeout(timer)
      state = 'stopped'
      process.exit(exitCode)
    }
  }

  const signalHandlers = new Map()
  for (const sig of signals) {
    const handler = () => shutdown()
    signalHandlers.set(sig, handler)
    process.on(sig, handler)
  }

  let uncaughtHandler = null
  if (exitOnUncaught) {
    uncaughtHandler = (err) => {
      process.stderr.write(`[lifecycle] uncaught: ${err.stack || err.message}\n`)
      shutdown()
    }
    process.on('uncaughtException', uncaughtHandler)
  }

  function cleanup() {
    for (const [sig, handler] of signalHandlers) {
      process.removeListener(sig, handler)
    }
    if (uncaughtHandler) {
      process.removeListener('uncaughtException', uncaughtHandler)
    }
  }

  return { ready, shutdown, getState: () => state, getStartedAt: () => startedAt, cleanup }
}
