# MCP Server Template — Architecture

## Overview

Three-layer architecture with strict dependency rules. Schema is the single source of truth for all wiring.

```
main.mjs (bootstrap — assembles L1+L2, injects into L3)
   |
   +---> L3  adapters/       I/O interfaces (stdio, sse, cli, daemon)
   |        |
   |        v  handle(msg)
   |
   +---> L2  server/         MCP server logic (protocol, dispatch, output, log)
   |        |
   |        v  bus.send()
   |
   +---> L1  foundation/     Infrastructure (bus, lifecycle, schema2object, errors, env)
```

## Layers

### L1: Foundation

Pure infrastructure. Zero business knowledge. Zero I/O formatting. Only imports Node stdlib.

| Module | Responsibility |
|--------|---------------|
| `bus.mjs` | Event pub/sub with message correlation and status tracking |
| `lifecycle.mjs` | State machine (init -> ready -> draining -> stopped) + signal handling |
| `schema2object.mjs` | JSON Schema Draft-07 Loader + ObjectTree — the SDD engine |
| `errors.mjs` | Typed error hierarchy (AppError, ValidationError, NotFoundError, etc.) |
| `env.mjs` | `.env` file loader, process.env cascade |

### L2: Server

MCP server logic. Depends on L1 only. Does not know which I/O adapter is running.

| Module | Responsibility |
|--------|---------------|
| `protocol.mjs` | JSON-RPC 2.0 validation + MCP method routing (initialize, tools/call, etc.) -> bus events |
| `dispatch.mjs` | tools.json x-handler resolution -> dynamic import -> ObjectTree validation -> execute handler |
| `output.mjs` | Result formatting: json / md / file |
| `json2md.mjs` | JSON-to-Markdown converter for token-efficient output |
| `log.mjs` | Structured logging: per-event debug, per-request summary, audit file |

### L3: Adapters

Pure I/O. Receives a `handle(msg)` function via dependency injection. Does not import L1 or L2 modules.

| Module | Responsibility |
|--------|---------------|
| `stdio.mjs` | stdin/stdout line-delimited JSON-RPC |
| `sse.mjs` | HTTP + Server-Sent Events (MCP Streamable HTTP spec) |
| `cli.mjs` | argv parsing -> dispatch, human-readable output |
| `daemon.mjs` | fork + detach + pidfile + log redirect |

### Bootstrap: main.mjs

Single entry point. Privileged — imports all three layers.

```
main.mjs start              foreground, stdio (default)
main.mjs start --sse        foreground, HTTP+SSE
main.mjs start --daemon     background, HTTP+SSE, pidfile
main.mjs stop               signal daemon via pidfile
main.mjs status             check daemon alive
main.mjs cli <cat> [action] CLI mode, no transport
```

### User Space: project/

The only directory users need to touch.

```
project/
  config/
    config.json               root schema ($ref to all others)
    runtime.schema.json       server runtime defaults
    transport.schema.json     adapter config
    mcp-schema.json           MCP protocol shapes
    tools.json                tool categories + actions + x-handler
  handlers/
    example.mjs               example handlers
    admin.mjs                 built-in admin tools
    (your-domain.mjs)         add your handlers here
```

## Dependency Rule

```
L1 imports: node stdlib ONLY
L2 imports: L1 ONLY (bus, lifecycle, schema2object, errors)
L3 imports: NOTHING from L1 or L2 — receives handle(msg) via injection
main.mjs:   L1 + L2 + L3 (bootstrap privilege)
```

Reverse dependency = bug. Enforced by import analysis, not convention alone.

## Schema-Driven Wiring

### x-handler Extension

tools.json actions declare their handler location:

```json
{
  "name": "greet",
  "summary": "Generate a greeting message",
  "inputSchema": { "$ref": "#/definitions/GreetInput" },
  "x-handler": "./handlers/example.mjs#greet"
}
```

Format: `{relative-path}#{export-name}`

dispatch.mjs reads x-handler, calls `import()`, resolves the named export. Adding a tool = one schema entry + one handler function. No wiring code touched.

### Capabilities Auto-Derivation

L2 protocol.mjs checks which bus events have registered handlers:

- `resources/list` handler exists -> `capabilities.resources` enabled
- `prompts/list` handler exists -> `capabilities.prompts` enabled
- tools always enabled (core feature)

No hardcoded capabilities object.

### ProcessConfig (runtime.schema.json)

```json
{
  "ProcessConfig": {
    "type": "object",
    "properties": {
      "mode":    { "type": "string", "enum": ["foreground", "daemon"], "default": "foreground" },
      "pidFile": { "type": "string", "default": "./server.pid" },
      "logFile": { "type": "string", "default": "./server.log" }
    }
  }
}
```

## Data Flow

### Inbound Request (e.g. tools/call)

```
adapter (L3)
  -- raw bytes -> JSON parse -> msg object -->
protocol.mjs (L2)
  -- JSON-RPC validate -> MCP method match -> bus.send('dispatch', ...) -->
dispatch.mjs (L2)
  -- tools.json lookup -> x-handler import -> ObjectTree validate input -->
handler (project/)
  -- business logic -> return result -->
output.mjs (L2)
  -- format (json/md/file) -> response -->
protocol.mjs (L2)
  -- wrap JSON-RPC response -->
adapter (L3)
  -- serialize -> write to I/O
```

### Lifecycle

```
main.mjs
  load schemas (L1 schema2object)
  create bus (L1)
  create lifecycle (L1)
  wire protocol + dispatch + log (L2)
  load handlers via x-handler (L2 dispatch)
  select adapter by transport.type (L3)
  inject handle(msg) into adapter
  lifecycle.ready()
```

## Design Decisions

| Decision | Rationale |
|----------|-----------|
| Three layers, not hexagonal | Template needs clarity over abstraction. Hex ports/adapters add cognitive load for a few-hundred-line server |
| log.mjs in L2, not L1 | It depends on bus message structure — that is server-level knowledge |
| output.mjs in L2, not L1 | Presentation formatting is server concern, not infrastructure |
| protocol.mjs replaces transport.mjs | "transport" is I/O (L3). "protocol" is message semantics (L2). Name matches responsibility |
| x-handler in schema, not code registry | SDD: schema is the wiring spec. Zero code changes to add a tool |
| DI for adapters | L3 receives `handle(msg)` function, never imports L2. Clean seam for testing |
| Single main.mjs entry | Replaces server.mjs + cli.mjs. One place to understand all modes |
