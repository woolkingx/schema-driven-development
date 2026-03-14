// Typed error hierarchy. Domain-agnostic base classes.
// Extend these for your project's specific error types.

export class AppError extends Error {
  name = 'AppError'

  constructor(message, { code, isSafeToRetry, cause } = {}) {
    super(message, { cause })
    this.code = code
    this.isSafeToRetry = isSafeToRetry ?? null
  }

  toJSON() {
    return { error: true, message: this.message, code: this.code }
  }
}

export class ValidationError extends AppError {
  name = 'ValidationError'

  constructor(message, { field, expected, actual } = {}) {
    super(message, { code: 'VALIDATION_ERROR' })
    this.field = field
    this.expected = expected
    this.actual = actual
  }
}

export class NotFoundError extends AppError {
  name = 'NotFoundError'

  constructor(resource, id) {
    super(`${resource} not found: ${id}`, { code: 'NOT_FOUND' })
    this.resource = resource
    this.resourceId = id
  }
}

export class HttpError extends AppError {
  name = 'HttpError'

  constructor(message, statusCode, { isSafeToRetry } = {}) {
    super(message, { code: statusCode, isSafeToRetry })
    this.statusCode = statusCode
  }
}

export class NetworkError extends AppError {
  name = 'NetworkError'

  constructor(message, options = {}) {
    super(message, { code: 'NETWORK_ERROR', isSafeToRetry: true, ...options })
  }
}

export class TimeoutError extends NetworkError {
  name = 'TimeoutError'

  constructor(message) {
    super(message ?? 'Request timed out', { isSafeToRetry: true })
  }
}

/** Check retry safety from error instance. */
export function isSafeToRetry(error) {
  if (error && typeof error.isSafeToRetry !== 'undefined') return error.isSafeToRetry
  return null
}
