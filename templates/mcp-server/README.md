# Schema-DD MCP Server Template

A reusable template for building MCP servers where **all behavior is defined by JSON Schema** — zero hardcoded values. Schema defines both data structure and runtime configuration. Code reads schema; schema drives code.

## Core Idea

Traditional approach: scatter config across code, constants, env vars.

Schema-driven approach: one schema root (`config.json`) connects everything via `$ref`. Change a default in the schema, the entire system picks it up. No grep-and-replace.

```
config.json (root)
  ├── $ref → runtime.schema.json    (server, log, output, lifecycle)
  ├── $ref → transport.schema.json  (type, port, host, session, SSE, CORS, HTTP)
  ├── $ref → mcp-schema.json        (official MCP 2025-03-26 protocol schema)
  └── $ref → tools.json             (your categories, actions, input/output definitions)
```

ObjectTree reads the schema, fills defaults, merges your sparse overrides — the instance IS your runtime config. Use it directly.

```javascript
const rt = new ObjectTree(overrides, runtimeSchema, loader).withDefaults()
rt.server.name     // "my-server"   (from schema default)
rt.transport.type  // "stdio"       (from schema default)
rt.log.level       // "debug"       (from your override)
rt.log.level = 'warn'  // setter validates against schema instantly
```

`toDict()` is for output only — serialization, API response, writing to disk. Not for extracting data to work with.

## Project Structure

```
core/                    # Infrastructure — don't touch
  schema2object.mjs      # Loader ($ref resolver) + ObjectTree (schema → object)
  bus.mjs                # Message bus + request correlation
  dispatch.mjs           # tools.json → category → action → handler routing
  output.mjs             # Centralized output formatting (json/md/file)
  log.mjs                # Structured logging (reads LogConfig from schema)
  lifecycle.mjs          # init → ready → draining → stopped (reads LifecycleConfig)
  errors.mjs             # Typed error hierarchy (AppError, ValidationError, etc.)
  env.mjs                # .env loader (uses process.cwd())
  json2md.mjs            # JSON → Markdown (configurable via OutputConfig schema)

adapters/                # Transport layer — don't touch
  transport.mjs          # MCP JSON-RPC router — all 15 spec methods + 6 notifications
  stdio.mjs              # stdin/stdout transport
  sse.mjs                # Streamable HTTP transport (MCP 2025-03-26 spec)
  cli.mjs                # CLI transport (human-friendly terminal interface)

project/                 # YOUR code — edit these
  config/
    config.json          # Root schema — $ref to everything
    runtime.schema.json  # Runtime defaults (server, log, output, lifecycle,
                         #   protocolVersion, errorCodes)
    transport.schema.json # Transport config (type, port, host, session, SSE, CORS, HTTP)
    mcp-schema.json      # Official MCP 2025-03-26 protocol schema (don't modify)
    tools.json           # YOUR tool categories, actions, input/output + action data
  handlers/
    example.mjs          # YOUR handler functions (one per action)
  core.mjs               # Assembly — wire schemas + handlers + MCP capabilities

server.mjs               # Entry point — CLI args → sparse overrides → start
cli.mjs                  # CLI entry point — human-friendly terminal interface
package.json             # npm scripts: start, start:sse, cli, test
tests/                   # 98 tests across 9 suites
  schema.test.mjs        # Layer 1: $ref chain integrity, official schema validation
  runtime.test.mjs       # Layer 2: ObjectTree defaults, overrides, protocol constants
  system.test.mjs        # Layer 3: all 15 MCP spec methods + 6 notification builders
  output.test.mjs        # Layer 4: json/md/file output formats, overrides, file naming
  bus.test.mjs           # Unit: message bus handler registration, send, errors
  json2md.test.mjs       # Unit: table/list rendering, omitKeys, urlKeys, dates
  errors.test.mjs        # Unit: error hierarchy, toJSON, isSafeToRetry
  lifecycle.test.mjs     # Unit: state machine, signal cleanup, idempotent shutdown
  edge.test.mjs          # Edge: missing params, parallel requests, long methods
```

## MCP Spec Coverage

All 15 MCP 2025-03-26 protocol methods are routed and handled:

| Method | Status |
|--------|--------|
| `initialize` | Full capabilities response |
| `notifications/initialized` | Acknowledged |
| `ping` | Pong response |
| `tools/list` | Schema-driven from tools.json |
| `tools/call` | Dispatch → validate → handler |
| `resources/list` | Stub (empty list) |
| `resources/templates/list` | Stub (empty list) |
| `resources/read` | Stub (not found error) |
| `resources/subscribe` | Stub (accepted) |
| `resources/unsubscribe` | Stub (accepted) |
| `prompts/list` | Stub (empty list) |
| `prompts/get` | Stub (not found error) |
| `completion/complete` | Stub (empty completions) |
| `logging/setLevel` | Dynamic log level change |
| `notifications/cancelled` | In-flight request cleanup |

Server→client notification builders: `notifyToolsChanged`, `notifyResourcesChanged`, `notifyResourceUpdated`, `notifyPromptsChanged`, `notifyProgress`, `notifyLog`.

Capabilities declared: `tools`, `resources`, `prompts`, `logging`, `completion`.

## Quick Start

```bash
# 1. Copy template
cp -r templates/mcp-server my-server
cd my-server
npm install  # (no external deps — just sets up package.json)

# 2. Run tests (98 tests, 9 suites)
npm test

# 3. Stdio transport
echo '{"jsonrpc":"2.0","method":"initialize","id":1}' | node server.mjs
echo '{"jsonrpc":"2.0","method":"tools/call","id":2,"params":{"name":"example","arguments":{"action":"greet","name":"World"}}}' | node server.mjs

# 4. Streamable HTTP transport
node server.mjs --sse --port 3000
curl -X POST http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'

# 5. CLI transport
node cli.mjs                          # list tools
node cli.mjs example                  # list actions
node cli.mjs example greet name=World # execute action
node cli.mjs example greet name=World --json  # JSON output
```

## Three Transports

| Transport | Entry | Use Case |
|-----------|-------|----------|
| **stdio** | `node server.mjs` | Claude Desktop, MCP clients |
| **Streamable HTTP** | `node server.mjs --sse` | Web clients, multi-session |
| **CLI** | `node cli.mjs` | Human terminal use, debugging |

### Streamable HTTP (MCP 2025-03-26)

Single endpoint (`/mcp`), three HTTP methods:
- **POST**: JSON-RPC request/response
- **GET**: SSE stream for server→client notifications
- **DELETE**: Session termination

Session management via `Mcp-Session-Id` header. CORS with MCP-specific headers. SSE keepalive heartbeat. All configurable via `transport.schema.json`.

### CLI

Four routing levels:
```
node cli.mjs                    → tools/list (all categories)
node cli.mjs <category>         → list actions in category
node cli.mjs <category> --help  → detailed action descriptions
node cli.mjs <cat> <action> k=v → execute action with arguments
```

## Output Formats

Every action supports three output formats via `format` parameter:

| Format | Description |
|--------|-------------|
| `md` (default) | Markdown tables/lists — saves ~40% tokens for LLM consumers |
| `json` | Raw JSON output |
| `file` | Write to disk, return file path + metadata |

```json
{ "action": "forecast", "city": "Tokyo", "format": "json" }
{ "action": "forecast", "city": "Tokyo", "format": "file" }
```

File output is configurable via `OutputConfig` in `runtime.schema.json`:
- `fileDir`: output directory (default: `./output`)
- `fileNamePattern`: naming template with `{category}`, `{action}`, `{ts}`, `{id}` placeholders
- `fileFormat`: file content format — `json` or `md` (default: `json`)

Global default format set in schema. Per-request override via `format` argument.

## Tutorial: Build a Weather Server

Walk through building a complete MCP server in 4 steps. Schema first, then code.

### Step 1: Define Your Schema (`tools.json`)

Replace the example with your domain. Define input/output as JSON Schema definitions, reference them in actions. Action-specific data goes in the `data` field.

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "WeatherTools",

  "definitions": {
    "ForecastInput": {
      "type": "object",
      "properties": {
        "city":  { "type": "string" },
        "days":  { "type": "integer", "minimum": 1, "maximum": 7, "default": 3 },
        "units": { "type": "string", "enum": ["celsius", "fahrenheit"], "default": "celsius" }
      },
      "required": ["city"],
      "additionalProperties": false
    },
    "AlertInput": {
      "type": "object",
      "properties": {
        "region": { "type": "string" },
        "severity": { "type": "string", "enum": ["all", "warning", "critical"], "default": "all" }
      },
      "required": ["region"],
      "additionalProperties": false
    }
  },

  "tools": [
    {
      "name": "weather",
      "description": "Weather data tools",
      "actions": [
        {
          "name": "forecast",
          "summary": "Get weather forecast for a city",
          "inputSchema": { "$ref": "#/definitions/ForecastInput" },
          "data": {
            "apiEndpoint": "https://api.weather.example.com/forecast"
          }
        },
        {
          "name": "alerts",
          "summary": "Check weather alerts for a region",
          "inputSchema": { "$ref": "#/definitions/AlertInput" }
        }
      ]
    }
  ]
}
```

What this gives you for free:

- `days` defaults to `3` if omitted — ObjectTree fills it from schema
- `units` defaults to `"celsius"` — no fallback code needed
- `city` is required — dispatch validates before your handler runs
- MCP `tools/list` auto-generates from this schema — one source of truth
- `data.apiEndpoint` is available in your handler via `ctx.data`

### Step 2: Write Handlers (`handlers/weather.mjs`)

One exported function per action name. Receives `(validatedInput, ctx)`:

- `validatedInput`: ObjectTree instance with schema defaults filled — destructure or use directly
- `ctx.data`: action-specific data from `tools.json` (e.g., `apiEndpoint`)
- `ctx.output`: output config from `runtime.schema.json` (format, table thresholds)

```javascript
// project/handlers/weather.mjs

async function forecast({ city, days, units }, ctx) {
  // days guaranteed to be 3 if omitted (schema default)
  // ctx.data.apiEndpoint from tools.json action data
  const data = await fetchWeatherAPI(ctx.data.apiEndpoint, city, days)
  return {
    city, days, units,
    forecast: data.map(d => ({
      date: d.date,
      high: convert(d.high, units),
      low: convert(d.low, units),
      condition: d.condition
    }))
  }
}

async function alerts({ region, severity }) {
  const data = await fetchAlertAPI(region)
  const filtered = severity === 'all' ? data : data.filter(a => a.severity === severity)
  return { region, count: filtered.length, alerts: filtered }
}

export const handlers = { forecast, alerts }
```

Notice: no default handling, no input validation, no format switching in your handler. Schema and dispatch handle all of that.

### Step 3: Wire in `core.mjs`

The top of `core.mjs` has a clearly marked configuration zone:

```javascript
// ===== YOUR CONFIGURATION =====
import { handlers as weatherHandlers } from './handlers/weather.mjs'
const allHandlers = { ...weatherHandlers }
// ===== END CONFIGURATION =====
```

Multiple handler files? Just merge:

```javascript
import { handlers as weatherHandlers } from './handlers/weather.mjs'
import { handlers as geoHandlers } from './handlers/geo.mjs'
const allHandlers = { ...weatherHandlers, ...geoHandlers }
```

### Step 4: Customize Runtime

Edit `runtime.schema.json` defaults for your server:

```json
"ServerInfo": {
  "properties": {
    "name":    { "type": "string", "default": "weather-server" },
    "version": { "type": "string", "default": "1.0.0" }
  }
}
```

Edit `transport.schema.json` for transport preferences (port, CORS, session, etc.).

Done. Run `node server.mjs` and you have a working MCP weather server with all three transports.

## How It Works

### The $ref Chain

Every value traces back to a schema definition. Nothing is hardcoded in code.

| Value | Defined In | Used By |
|---|---|---|
| Server name/version | `runtime.schema.json#ServerInfo` | `transport.mjs` → initialize response |
| Log level | `runtime.schema.json#LogConfig` | `log.mjs` → filter output |
| Transport type/port | `transport.schema.json` | `sse.mjs` → listen |
| Output format | `config.json#OutputFormat` | `output.mjs` → json/md/file |
| Table thresholds | `runtime.schema.json#OutputConfig` | `json2md.mjs` → table vs list |
| Error codes | `runtime.schema.json#ErrorCode` | `transport.mjs` → error responses |
| Protocol version | `runtime.schema.json#ProtocolVersion` | `transport.mjs` → initialize |
| CORS policy | `transport.schema.json#cors` | `sse.mjs` → response headers |
| Session config | `transport.schema.json#session` | `sse.mjs` → session management |
| Shutdown signals | `runtime.schema.json#LifecycleConfig` | `lifecycle.mjs` → process.on |
| File output | `runtime.schema.json#OutputConfig` | `output.mjs` → write to disk |
| Greeting strings | `tools.json` action `data` | `example.mjs` → handler reads ctx.data |

### Single Definition Rule

OutputFormat is defined once in `config.json#/definitions/OutputFormat`. Runtime references it via cross-file `$ref`:

```json
// runtime.schema.json — OutputConfig
"format": { "$ref": "config.json#/definitions/OutputFormat" }
```

Change the enum or default in one place, everything updates.

### Sparse Overrides

You never build a complete config object. Pass only what differs from defaults:

```javascript
createCore({
  configDir,
  overrides: {
    log: { level: 'debug' },
    transport: { type: 'sse', port: 3000 }
  }
})
```

ObjectTree deep-merges your overrides with schema defaults. Result is a complete, typed config.

### Security

Built-in protections:

- **$ref path traversal blocked**: Loader rejects `$ref` paths that escape the config directory
- **Regex cache capped**: Pattern cache limited to 100 entries, invalid patterns caught
- **Array DoS capped**: `uniqueItems` O(n²) check limited to 1000 elements
- **CLI validation**: `--port` bounds-checked (1-65535), `--host` null-checked
- **Error sanitization**: Internal error details logged to stderr, generic message to callers
- **CORS restrictive default**: `allowOrigin: "null"` by default, explicit opt-in required
- **Session ID**: Cryptographically random via `crypto.randomBytes`

## Testing

Nine test suites, 98 tests across four layers + unit + edge:

```bash
# By layer
node --test tests/schema.test.mjs      # $ref chain, official schema validation
node --test tests/runtime.test.mjs     # ObjectTree defaults, overrides
node --test tests/system.test.mjs      # all 15 MCP spec methods end-to-end
node --test tests/output.test.mjs      # json/md/file output formats

# Unit tests
node --test tests/bus.test.mjs         # message bus
node --test tests/json2md.test.mjs     # output rendering
node --test tests/errors.test.mjs      # error hierarchy
node --test tests/lifecycle.test.mjs   # state machine, signal cleanup

# Edge cases
node --test tests/edge.test.mjs        # missing params, parallel requests

# All
npm test                               # 98 tests
```

## CLI Flags

All flags produce sparse overrides — schema fills the rest:

```
node server.mjs                    # stdio, all defaults from schema
node server.mjs --sse              # Streamable HTTP transport
node server.mjs --port 3000        # custom port (default: 8000, validated 1-65535)
node server.mjs --host 0.0.0.0     # bind address (default: 127.0.0.1)
node server.mjs --debug            # log level debug (default: info)
node server.mjs --cli              # CLI transport (alternative to cli.mjs)
```

## Claude Desktop Integration

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/path/to/my-server/server.mjs"]
    }
  }
}
```

## Real Projects Built on This Pattern

- [mcp-arango-mind](https://codeberg.org/woolkingx/mcp-arango-mind) — ArangoDB MCP server (250+ operations)
- [mcp-personal-rss](https://codeberg.org/woolkingx/mcp-personal-rss) — RSS feed reader + AI digest (17 actions)
