# Changelog

## 0.2.0 — Production Hardening

### Security
- Block `$ref` path traversal outside config base directory
- Cap regex pattern cache at 100 entries; catch invalid patterns (ReDoS prevention)
- Cap `uniqueItems` O(n²) duplicate check at 1000 elements
- CLI `--port` validated (1–65535), `--host` null-checked
- Internal error messages no longer leaked to callers; logged to stderr only
- CORS default changed from `*` to `"null"` (restrictive); configurable via `CorsConfig` schema

### Schema Purity
- `CorsConfig` added to `runtime.schema.json` — CORS headers from schema, not hardcoded
- `Capabilities` added to `mcp-schema.json` — initialize response from schema
- Greeting strings moved from handler code to `tools.json` action `data` field
- `OutputConfig` gains `tableMaxColumns` (default 6) and `tableMaxCellLength` (default 120)
- `OutputFormat` fallback no longer duplicates schema enum values
- `BusConfig` removed — log pruning fields moved to `LogConfig` (`logPurgeMs`, `maxTrackedRequests`)

### Architecture
- Dead `dispatchCategory` function removed after dispatch unification
- Redundant `cleanup` removed from `createCore` return (use `lifecycle.cleanup()`)
- Transport selection via map lookup, not if/else — adding transports is one-line
- `createLogger` returns `{ setLevel }` for dynamic log level changes
- Adapter signatures unified — read config from `core.runtime` internally
- Handler `ctx.data` now passes action-specific data from `tools.json`
- `env.mjs` uses `process.cwd()` for `.env` path (was source-relative)
- `json2md` `omitKeys`/`urlKeys` configurable via opts (was hardcoded RSS fields)
- Async `appendFile` for audit log (was blocking `appendFileSync`)
- `lifecycle.cleanup()` removes signal listeners (was leaking across test runs)
- `$ref` resolution in `_applyDefaults` uses correct scope (was using `$id`)
- SSE body accumulation uses `Buffer.concat` (was string concatenation, mojibake risk)
- Property collision in `getToolList` warns to stderr (was silent first-wins)
- `inputSchema` without `$ref` throws clear error (was undefined crash)
- `core.mjs` user configuration zone clearly marked at top of file

### Tests
- 28 → 73 tests across 8 suites
- New: `bus.test.mjs` — message bus handler registration, send, errors
- New: `json2md.test.mjs` — table/list rendering, omitKeys, urlKeys, dates, escaping
- New: `errors.test.mjs` — error hierarchy, toJSON, isSafeToRetry, cause chaining
- New: `lifecycle.test.mjs` — state machine, signal cleanup, idempotent shutdown
- New: `edge.test.mjs` — missing params, parallel requests, long method names

## 0.1.0 — Initial Release

- Schema-driven MCP server template
- `config.json` as root schema with `$ref` chain to runtime + protocol + tools
- ObjectTree fills all defaults from schema — sparse overrides only
- Seven core modules: bus, dispatch, log, lifecycle, errors, env, json2md
- Two transports: stdio, SSE
- Example tool category with greet (multilingual) + echo actions
- Three-layer tests: schema integrity, runtime defaults, system end-to-end
