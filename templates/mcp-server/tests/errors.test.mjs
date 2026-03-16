import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  AppError, ValidationError, NotFoundError,
  HttpError, NetworkError, TimeoutError, isSafeToRetry
} from '../foundation/errors.mjs'

describe('Error hierarchy', () => {
  it('AppError has correct name, message, code', () => {
    const err = new AppError('fail', { code: 'APP_ERR' })
    assert.equal(err.name, 'AppError')
    assert.equal(err.message, 'fail')
    assert.equal(err.code, 'APP_ERR')
    assert.ok(err instanceof Error)
  })

  it('ValidationError extends AppError with VALIDATION_ERROR code', () => {
    const err = new ValidationError('bad input', { field: 'name' })
    assert.equal(err.name, 'ValidationError')
    assert.equal(err.code, 'VALIDATION_ERROR')
    assert.equal(err.field, 'name')
    assert.ok(err instanceof AppError)
  })

  it('NotFoundError has NOT_FOUND code', () => {
    const err = new NotFoundError('User', '123')
    assert.equal(err.name, 'NotFoundError')
    assert.equal(err.code, 'NOT_FOUND')
    assert.equal(err.resource, 'User')
    assert.equal(err.resourceId, '123')
    assert.ok(err.message.includes('User'))
    assert.ok(err.message.includes('123'))
    assert.ok(err instanceof AppError)
  })

  it('HttpError stores statusCode', () => {
    const err = new HttpError('not found', 404)
    assert.equal(err.name, 'HttpError')
    assert.equal(err.statusCode, 404)
    assert.ok(err instanceof AppError)
  })

  it('NetworkError has isSafeToRetry = true', () => {
    const err = new NetworkError('connection failed')
    assert.equal(err.isSafeToRetry, true)
    assert.equal(err.code, 'NETWORK_ERROR')
  })

  it('TimeoutError has isSafeToRetry = true', () => {
    const err = new TimeoutError()
    assert.equal(err.isSafeToRetry, true)
    assert.equal(err.name, 'TimeoutError')
    assert.ok(err.message.includes('timed out'))
    assert.ok(err instanceof NetworkError)
  })

  it('toJSON returns expected shape', () => {
    const err = new AppError('test', { code: 'TEST' })
    const json = err.toJSON()
    assert.deepEqual(json, { error: true, message: 'test', code: 'TEST' })
  })

  it('isSafeToRetry static function works for AppError', () => {
    const retryable = new NetworkError('net')
    const notRetryable = new AppError('app')
    assert.equal(isSafeToRetry(retryable), true)
    assert.equal(isSafeToRetry(notRetryable), null)
  })

  it('isSafeToRetry returns null for plain Error', () => {
    assert.equal(isSafeToRetry(new Error('plain')), null)
  })

  it('cause chaining works', () => {
    const cause = new Error('root cause')
    const err = new AppError('wrapper', { cause })
    assert.equal(err.cause, cause)
  })
})
