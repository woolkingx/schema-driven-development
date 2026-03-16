// Daemon adapter — fork, detach, pidfile management.
// L3: no L1/L2 imports. Receives config object only.

import { fork } from 'node:child_process'
import { writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs'
import { openSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Daemonize the current process.
 * If we're the parent: fork a detached child and exit.
 * If we're already the child (DAEMON_CHILD env): continue execution.
 */
export function daemonize(processConfig) {
  if (process.env.__DAEMON_CHILD) {
    // We are the child — redirect stderr to logFile and write pidfile
    const pidFile = resolve(processConfig.pidFile)
    writeFileSync(pidFile, String(process.pid))
    process.stderr.write(`[daemon] started, pid=${process.pid}, pidFile=${pidFile}\n`)
    return
  }

  // Parent: fork detached child
  const logFile = resolve(processConfig.logFile)
  const logFd = openSync(logFile, 'a')

  const child = fork(fileURLToPath(import.meta.url + '/../..') + '/main.mjs', process.argv.slice(2), {
    detached: true,
    stdio: ['ignore', 'ignore', logFd],
    env: { ...process.env, __DAEMON_CHILD: '1' }
  })

  child.unref()
  process.stderr.write(`[daemon] forked child pid=${child.pid}, log=${logFile}\n`)
  process.exit(0)
}

/**
 * Stop a daemon by reading its pidfile and sending SIGTERM.
 */
export function stopDaemon(processConfig) {
  const pidFile = resolve(processConfig.pidFile)
  if (!existsSync(pidFile)) {
    process.stderr.write(`[daemon] no pidfile at ${pidFile}\n`)
    return false
  }

  const pid = parseInt(readFileSync(pidFile, 'utf8').trim(), 10)
  try {
    process.kill(pid, 'SIGTERM')
    process.stderr.write(`[daemon] sent SIGTERM to pid=${pid}\n`)
    unlinkSync(pidFile)
    return true
  } catch (err) {
    if (err.code === 'ESRCH') {
      process.stderr.write(`[daemon] process ${pid} not running, cleaning pidfile\n`)
      unlinkSync(pidFile)
    } else {
      process.stderr.write(`[daemon] failed to stop pid=${pid}: ${err.message}\n`)
    }
    return false
  }
}

/**
 * Check if daemon is running.
 */
export function statusDaemon(processConfig) {
  const pidFile = resolve(processConfig.pidFile)
  if (!existsSync(pidFile)) {
    process.stderr.write(`[daemon] not running (no pidfile)\n`)
    return false
  }

  const pid = parseInt(readFileSync(pidFile, 'utf8').trim(), 10)
  try {
    process.kill(pid, 0) // signal 0 = check if alive
    process.stderr.write(`[daemon] running, pid=${pid}\n`)
    return true
  } catch {
    process.stderr.write(`[daemon] stale pidfile, pid=${pid} not running\n`)
    unlinkSync(pidFile)
    return false
  }
}
