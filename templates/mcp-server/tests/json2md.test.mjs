import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { json2md } from '../server/json2md.mjs'

describe('json2md', () => {
  it('null returns empty string', () => {
    assert.equal(json2md(null), '')
  })

  it('undefined returns empty string', () => {
    assert.equal(json2md(undefined), '')
  })

  it('empty string returns empty string', () => {
    assert.equal(json2md(''), '')
  })

  it('string passes through', () => {
    assert.equal(json2md('hello'), 'hello')
  })

  it('number converts to string', () => {
    assert.equal(json2md(42), '42')
  })

  it('boolean converts to string', () => {
    assert.equal(json2md(true), 'true')
  })

  it('empty array returns (empty)', () => {
    assert.ok(json2md([]).includes('(empty)'))
  })

  it('object with key/value contains both', () => {
    const result = json2md({ name: 'Alice' })
    assert.ok(result.includes('name'))
    assert.ok(result.includes('Alice'))
  })

  it('array of objects with few keys renders as table', () => {
    const data = [
      { a: '1', b: '2' },
      { a: '3', b: '4' }
    ]
    const result = json2md(data)
    assert.ok(result.includes('|'), 'should contain pipe for table format')
  })

  it('array of objects with many keys renders as list', () => {
    const data = [
      { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 }
    ]
    const result = json2md(data)
    assert.ok(result.includes('-'), 'should contain dash for list format')
  })

  it('omitKeys option filters keys', () => {
    const result = json2md({ visible: 'yes', secret: 'no' }, 0, {
      omitKeys: new Set(['secret'])
    })
    assert.ok(result.includes('visible'))
    assert.ok(!result.includes('secret'))
  })

  it('urlKeys option wraps URLs in angle brackets', () => {
    const result = json2md({ source: 'https://example.com' }, 0, {
      urlKeys: new Set(['source'])
    })
    assert.ok(result.includes('<https://example.com>'))
  })

  it('ISO date gets shortened', () => {
    const result = json2md({ date: '2024-01-01T00:00:00.000Z' })
    assert.ok(!result.includes('.000Z'), 'milliseconds should be removed')
    assert.ok(result.includes('2024-01-01'))
  })

  it('nested object renders with headings', () => {
    const result = json2md({ outer: { inner: 'value' } })
    assert.ok(result.includes('##'))
    assert.ok(result.includes('outer'))
    assert.ok(result.includes('inner'))
  })

  it('pipe character in table values gets escaped', () => {
    const data = [
      { col: 'a|b' }
    ]
    const result = json2md(data)
    assert.ok(result.includes('\\|'))
  })

  it('array of primitives renders as list items', () => {
    const result = json2md(['one', 'two', 'three'])
    assert.ok(result.includes('- one'))
    assert.ok(result.includes('- two'))
  })
})
