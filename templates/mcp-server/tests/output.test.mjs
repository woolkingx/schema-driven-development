// Output layer — tests for json, md, and file output formats.
import { describe, it, afterEach } from 'node:test'
import { strict as assert } from 'node:assert'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { createCore } from './helper.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const configDir = join(__dirname, '..', 'project', 'config')
const testOutputDir = join(__dirname, '..', '.test-output')

let currentCore = null

async function setup(overrides = {}) {
  currentCore = await createCore({ configDir, overrides })
  return currentCore
}

async function callGreet(core, format, name = 'Test') {
  return core.handle({
    jsonrpc: '2.0', method: 'tools/call', id: 1,
    params: { name: 'example', arguments: { action: 'greet', name, format } }
  })
}

async function callEcho(core, format, text = 'hello') {
  return core.handle({
    jsonrpc: '2.0', method: 'tools/call', id: 1,
    params: { name: 'example', arguments: { action: 'echo', text, format } }
  })
}

describe('Output Formats', () => {

  afterEach(() => {
    currentCore?.lifecycle?.cleanup()
    currentCore = null
    if (existsSync(testOutputDir)) rmSync(testOutputDir, { recursive: true })
  })

  // ===== JSON format =====

  it('format=json returns raw JSON object', async () => {
    const core = await setup()
    const res = await callGreet(core, 'json')
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, Test!')
  })

  it('format=json echo returns structured data', async () => {
    const core = await setup()
    const res = await callEcho(core, 'json', 'world')
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.text, 'world')
    assert.equal(data.length, 5)
    assert.ok(data.timestamp)
  })

  // ===== MD format =====

  it('format=md returns Markdown with bold keys', async () => {
    const core = await setup()
    const res = await callGreet(core, 'md')
    const text = res.result.content[0].text
    assert.ok(text.includes('**message**'))
    assert.ok(text.includes('Hello, Test!'))
  })

  it('format=md echo includes all fields', async () => {
    const core = await setup()
    const res = await callEcho(core, 'md', 'test')
    const text = res.result.content[0].text
    assert.ok(text.includes('**text**'))
    assert.ok(text.includes('**length**'))
    assert.ok(text.includes('**timestamp**'))
  })

  // ===== File format =====

  it('format=file writes JSON to disk and returns path', async () => {
    const core = await setup({ output: { fileDir: testOutputDir } })
    const res = await callGreet(core, 'file')
    const data = JSON.parse(res.result.content[0].text)
    assert.ok(data.saved, 'should return file path')
    assert.equal(data.format, 'json')
    assert.ok(data.size > 0)
    assert.ok(existsSync(data.saved))
    const content = JSON.parse(readFileSync(data.saved, 'utf-8'))
    assert.equal(content.message, 'Hello, Test!')
  })

  it('format=file with fileFormat=md writes Markdown', async () => {
    const core = await setup({ output: { fileDir: testOutputDir, fileFormat: 'md' } })
    const res = await callGreet(core, 'file')
    const data = JSON.parse(res.result.content[0].text)
    assert.ok(data.saved.endsWith('.md'))
    const content = readFileSync(data.saved, 'utf-8')
    assert.ok(content.includes('**message**'))
  })

  it('format=file uses naming pattern', async () => {
    const core = await setup({
      output: { fileDir: testOutputDir, fileNamePattern: '{category}_{action}_{ts}' }
    })
    const res = await callEcho(core, 'file', 'naming')
    const data = JSON.parse(res.result.content[0].text)
    assert.ok(data.saved.includes('example_echo_'))
  })

  // ===== Global default =====

  it('global format=json applies to all actions', async () => {
    const core = await setup({ output: { format: 'json' } })
    // Call without per-request format override
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 1,
      params: { name: 'example', arguments: { action: 'greet', name: 'Global' } }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.equal(data.message, 'Hello, Global!')
  })

  it('per-request format overrides global', async () => {
    const core = await setup({ output: { format: 'json' } })
    const res = await callGreet(core, 'md')
    const text = res.result.content[0].text
    assert.ok(text.includes('**message**'), 'per-request md should override global json')
  })

  // ===== Action list format =====

  it('no action with format=json returns JSON list', async () => {
    const core = await setup()
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 1,
      params: { name: 'example', arguments: { format: 'json' } }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.ok(Array.isArray(data))
    assert.ok(data.find(a => a.name === 'greet'))
    assert.ok(data.find(a => a.name === 'echo'))
  })

  it('no action with format=file writes action list to disk', async () => {
    const core = await setup({ output: { fileDir: testOutputDir } })
    const res = await core.handle({
      jsonrpc: '2.0', method: 'tools/call', id: 1,
      params: { name: 'example', arguments: { format: 'file' } }
    })
    const data = JSON.parse(res.result.content[0].text)
    assert.ok(existsSync(data.saved))
  })
})
