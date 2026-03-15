# Changelog

## 0.3.0 — Complete MCP Server

### Transport
- Three transports: stdio, Streamable HTTP (MCP 2025-03-26), CLI
- `transport.schema.json` separated from runtime — dedicated transport config
- `adapters/transport.mjs` routes all 15 MCP spec methods + 6 notification builders
- `adapters/sse.mjs` rewritten: proper Streamable HTTP (POST/GET/DELETE, session management, SSE keepalive)
- `adapters/cli.mjs` added: four-level routing (tools → categories → actions → execute)
- `cli.mjs` entry point for standalone CLI use
- `package.json` with npm scripts and bin entries

### Schema
- `mcp-schema.json` upgraded to official MCP 2025-03-26 protocol schema (89KB, 83 definitions)
- `transport.schema.json` created: type, port, host, endpoint, session, SSE, CORS, HTTP config
- `runtime.schema.json` gains ProtocolVersion, ErrorCode definitions; transport via cross-file `$ref`
- `config.json` OutputFormat enum extended: `['json', 'md', 'file']`

### MCP Spec Coverage
- All 15 protocol methods routed and handled (initialize, ping, tools/*, resources/*, prompts/*, completion/complete, logging/setLevel, notifications/*)
- Full capabilities declared: tools, resources, prompts, logging, completion
- Server→client notification builders: toolsChanged, resourcesChanged, resourceUpdated, promptsChanged, progress, log

### Output
- `core/output.mjs` added: centralized formatting (json/md/file)
- File output mode: write JSON or Markdown to disk with configurable naming pattern
- OutputConfig gains fileDir, fileNamePattern, fileFormat

### Architecture
- `adapters/protocol.mjs` renamed to `adapters/transport.mjs` (aligns with transport.schema.json)
- `core.mjs` declares all MCP capabilities, registers bus handlers for all spec methods
- `dispatch.mjs` uses centralized `formatOutput()` instead of inline json2md

### Tests
- 73 → 98 tests across 9 suites
- New: `output.test.mjs` — json/md/file formats, global vs per-request override, file naming
- `system.test.mjs` expanded: all 15 MCP spec methods + 6 notification builders
- `schema.test.mjs` updated: official schema validation, transport.schema.json tests

## 0.2.0 — Production Hardening

### Security
- Block `$ref` path traversal outside config base directory
- Cap regex pattern cache at 100 entries; catch invalid patterns (ReDoS prevention)
- Cap `uniqueItems` O(n²) duplicate check at 1000 elements
- CLI `--port` validated (1-65535), `--host` null-checked
- Internal error messages no longer leaked to callers; logged to stderr only
- CORS default changed from `*` to `"null"` (restrictive); configurable via schema

### Schema Purity
- `Capabilities` added to `mcp-schema.json` — initialize response from schema
- Greeting strings moved from handler code to `tools.json` action `data` field
- `OutputConfig` gains `tableMaxColumns` (default 6) and `tableMaxCellLength` (default 120)
- `OutputFormat` fallback no longer duplicates schema enum values
- `BusConfig` removed — log pruning fields moved to `LogConfig`

### Architecture
- Dead `dispatchCategory` function removed after dispatch unification
- Transport selection via map lookup, not if/else
- `createLogger` returns `{ setLevel }` for dynamic log level changes
- Adapter signatures unified — read config from `core.runtime` internally
- Handler `ctx.data` now passes action-specific data from `tools.json`
- `lifecycle.cleanup()` removes signal listeners (was leaking across test runs)

### Tests
- 28 → 73 tests across 8 suites
- New: bus, json2md, errors, lifecycle, edge test suites

## 0.1.0 — Initial Release

- Schema-driven MCP server template
- `config.json` as root schema with `$ref` chain to runtime + protocol + tools
- ObjectTree fills all defaults from schema — sparse overrides only
- Seven core modules: bus, dispatch, log, lifecycle, errors, env, json2md
- Two transports: stdio, SSE
- Example tool category with greet (multilingual) + echo actions
- Three-layer tests: schema integrity, runtime defaults, system end-to-end
