// Test 2: Runtime layer — ObjectTree fills defaults, overrides work, no hardcoded values
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Loader, ObjectTree } from '../foundation/schema2object.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')

const runtimeSchema = JSON.parse(readFileSync(join(configDir, 'runtime.schema.json'), 'utf8'))
const mcpSchema = JSON.parse(readFileSync(join(configDir, 'mcp-schema.json'), 'utf8'))
const rtLoader = new Loader(runtimeSchema, configDir)

function makeRuntime(overrides = {}) {
  return new ObjectTree(overrides, runtimeSchema, rtLoader).withDefaults()
}

describe('Runtime Layer', () => {

  it('empty overrides → all defaults from schema', () => {
    const rt = makeRuntime()
    assert.equal(rt.server.name, 'my-server')
    assert.equal(rt.server.version, '0.1.0')
    assert.equal(rt.log.level, 'info')
    assert.equal(rt.transport.type, 'stdio')
    assert.equal(rt.transport.port, 8000)
    assert.equal(rt.transport.host, '127.0.0.1')
    assert.equal(rt.output.format, 'md')
    assert.equal(rt.log.logPurgeMs, 300000)
    assert.equal(rt.log.maxTrackedRequests, 100)
    // Transport sub-config (from transport.schema.json)
    assert.equal(rt.transport.endpoint, '/mcp')
    assert.equal(rt.transport.session.enabled, true)
    assert.equal(rt.transport.sse.retryMs, 3000)
    assert.equal(rt.transport.http.maxBodySize, 1048576)
    assert.equal(rt.transport.http.timeout, 15000)
    assert.equal(rt.transport.cors.allowOrigin, 'null')
    assert.equal(rt.transport.cors.allowMethods, 'GET, POST, DELETE, OPTIONS')
    assert.equal(rt.transport.cors.allowHeaders, 'Content-Type, Accept, Mcp-Session-Id')
    assert.equal(rt.transport.cors.exposeHeaders, 'Mcp-Session-Id')
  })

  it('sparse overrides merge with defaults', () => {
    const rt = makeRuntime({ log: { level: 'debug' }, transport: { type: 'sse' } })
    assert.equal(rt.log.level, 'debug')
    assert.equal(rt.transport.type, 'sse')
    // Other fields keep defaults
    assert.equal(rt.transport.port, 8000)
    assert.equal(rt.server.name, 'my-server')
  })

  it('server name/version overridable', () => {
    const rt = makeRuntime({ server: { name: 'my-app', version: '2.0.0' } })
    assert.equal(rt.server.name, 'my-app')
    assert.equal(rt.server.version, '2.0.0')
  })

  it('lifecycle config has schema defaults', () => {
    const rt = makeRuntime()
    assert.deepEqual(rt.lifecycle.signals, ['SIGINT', 'SIGTERM'])
    assert.equal(rt.lifecycle.drainMs, 5000)
    assert.equal(rt.lifecycle.exitCode, 0)
    assert.equal(rt.lifecycle.exitOnUncaught, true)
  })

  it('lifecycle overridable', () => {
    const rt = makeRuntime({ lifecycle: { drainMs: 10000, signals: ['SIGTERM'] } })
    assert.equal(rt.lifecycle.drainMs, 10000)
    assert.deepEqual(rt.lifecycle.signals, ['SIGTERM'])
  })

  it('ErrorCode from runtime — const values', () => {
    const rt = makeRuntime()
    assert.equal(rt.errorCodes.PARSE_ERROR, -32700)
    assert.equal(rt.errorCodes.INVALID_REQUEST, -32600)
    assert.equal(rt.errorCodes.METHOD_NOT_FOUND, -32601)
    assert.equal(rt.errorCodes.INVALID_PARAMS, -32602)
    assert.equal(rt.errorCodes.INTERNAL_ERROR, -32603)
  })

  it('ProtocolVersion from runtime', () => {
    const rt = makeRuntime()
    assert.equal(rt.protocolVersion, '2025-03-26')
  })
})
