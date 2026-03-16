# MCP Server Template

## Architecture

Three-layer architecture (see `docs/architecture.md`):
- L1 `foundation/`: bus, lifecycle, schema2object, errors, env — zero business logic
- L2 `server/`: protocol, dispatch, assemble, output, log — MCP logic
- L3 `adapters/`: stdio, sse, cli, daemon — pure I/O, DI only

Dependency rule: L1←L2←L3, never reverse. L3 receives `handle(msg)` via DI.

## Key Conventions

- `server/assemble.mjs` — single assembly point. main.mjs and tests both call it
- `main.mjs` — single entry: start, stop, status, cli
- Handler contract: **named exports only** (`export function greet()`), not namespace objects
- `x-handler` in tools.json wires handlers: `"./handlers/example.mjs#greet"`
- Three-level MCP tools: category → action → parameters
- Schema is the single source of truth for all wiring — code implements schema, not the reverse
- `bus.has()` enables auto-derived MCP capabilities in `protocol.mjs`

## User Space

Users only touch `project/`:
- `project/config/` — schema files (tools.json with x-handler, runtime.schema.json, etc.)
- `project/handlers/` — business logic (one named export per action)

Adding a tool = 1 schema entry in tools.json + 1 export function in a handler file. No core code touched.

## Testing

- Run all: `node --test tests/*.test.mjs`
- `tests/helper.mjs` wraps `assemble()` for test use
- Tests that use `createCore()` are async (dynamic handler import)

## Security

- `dispatch.mjs` enforces path traversal check on x-handler imports
- `transport.schema.json` has `maxSessions` to prevent session leak in SSE adapter
- Default bus handlers use `has()` guard — project handlers registered first won't be overwritten
