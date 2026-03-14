# Schema-DD MCP Server Template

A reusable template for building MCP servers where **all behavior is defined by JSON Schema** — zero hardcoded values. Schema defines both data structure and runtime configuration. Code reads schema; schema drives code.

## Core Idea

Traditional approach: scatter config across code, constants, env vars.

Schema-driven approach: one schema root (`config.json`) connects everything via `$ref`. Change a default in the schema, the entire system picks it up. No grep-and-replace.

```
config.json (root)
  ├── $ref → runtime.schema.json    (server, log, transport, output, http, lifecycle, cors)
  ├── $ref → mcp-schema.json        (protocol version, error codes, capabilities)
  └── $ref → tools.json             (your categories, actions, input/output definitions)
```

ObjectTree reads the schema, fills defaults, merges your sparse overrides, returns a plain object. That object IS your runtime config.

```javascript
const rt = new ObjectTree(overrides, runtimeSchema, loader).withDefaults().toDict()
// rt.server.name     → "my-server"   (from schema default)
// rt.transport.type  → "stdio"       (from schema default)
// rt.log.level       → "debug"       (from your override)
```

## Project Structure

```
core/                    # Infrastructure — don't touch
  schema2object.mjs      # Loader ($ref resolver) + ObjectTree (schema → object)
  bus.mjs                # Message bus + request correlation
  dispatch.mjs           # tools.json → category → action → handler routing
  log.mjs                # Structured logging (reads LogConfig from schema)
  lifecycle.mjs          # init → ready → draining → stopped (reads LifecycleConfig)
  errors.mjs             # Typed error hierarchy (AppError, ValidationError, etc.)
  env.mjs                # .env loader (uses process.cwd())
  json2md.mjs            # JSON → Markdown (configurable via OutputConfig schema)

adapters/                # Protocol layer — don't touch
  protocol.mjs           # MCP JSON-RPC (reads ErrorCode + ProtocolVersion + Capabilities)
  stdio.mjs              # stdin/stdout transport
  sse.mjs                # HTTP/SSE transport (reads port/host/cors from schema)

project/                 # YOUR code — edit these
  config/
    config.json          # Root schema — $ref to everything
    runtime.schema.json  # Runtime defaults (7 sections: server, log, transport,
                         #   output, http, lifecycle, cors)
    mcp-schema.json      # MCP protocol constants (don't modify)
    tools.json           # YOUR tool categories, actions, input/output + action data
  handlers/
    example.mjs          # YOUR handler functions (one per action)
  core.mjs               # Assembly — wire schemas + handlers together

server.mjs               # Entry point — CLI args → sparse overrides → start
tests/                   # 73 tests across 8 suites
  schema.test.mjs        # Layer 1: $ref chain integrity, single-source definitions
  runtime.test.mjs       # Layer 2: ObjectTree defaults, overrides, protocol constants
  system.test.mjs        # Layer 3: end-to-end JSON-RPC → response
  bus.test.mjs           # Unit: message bus handler registration, send, errors
  json2md.test.mjs       # Unit: table/list rendering, omitKeys, urlKeys, dates
  errors.test.mjs        # Unit: error hierarchy, toJSON, isSafeToRetry
  lifecycle.test.mjs     # Unit: state machine, signal cleanup, idempotent shutdown
  edge.test.mjs          # Edge: missing params, parallel requests, long methods
```

## Quick Start

```bash
# 1. Copy template
cp -r templates/mcp-server my-server
cd my-server

# 2. Run tests (73 tests, 8 suites)
node --test tests/*.test.mjs

# 3. Try the example server
echo '{"jsonrpc":"2.0","method":"initialize","id":1}' | node server.mjs
echo '{"jsonrpc":"2.0","method":"tools/call","id":2,"params":{"name":"example","arguments":{"action":"greet","name":"World"}}}' | node server.mjs

# 4. SSE mode
node server.mjs --sse --port 3000
curl -X POST http://localhost:3000 -d '{"jsonrpc":"2.0","method":"ping","id":1}'
```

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

- `validatedInput`: plain object with schema defaults filled
- `ctx.data`: action-specific data from `tools.json` (e.g., `apiEndpoint`)
- `ctx.output`: output config from `runtime.schema.json` (format, table thresholds)
- `ctx.http`: HTTP config (timeout, maxBodySize, userAgent)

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

### Step 4: Customize Runtime (`runtime.schema.json`)

Edit the defaults to match your server:

```json
"ServerInfo": {
  "type": "object",
  "properties": {
    "name":    { "type": "string", "default": "weather-server" },
    "version": { "type": "string", "default": "1.0.0" }
  }
}
```

Change any default you need — log level, port, timeout, CORS origin, drain time. All in one file, all type-checked by schema.

Done. Run `node server.mjs` and you have a working MCP weather server.

## How It Works

### The $ref Chain

Every value traces back to a schema definition. Nothing is hardcoded in code.

| Value | Defined In | Used By |
|---|---|---|
| Server name/version | `runtime.schema.json#ServerInfo` | `protocol.mjs` → initialize response |
| Log level | `runtime.schema.json#LogConfig` | `log.mjs` → filter output |
| Transport port | `runtime.schema.json#TransportConfig` | `sse.mjs` → listen |
| Output format | `config.json#OutputFormat` | `dispatch.mjs` → json2md or raw |
| Table thresholds | `runtime.schema.json#OutputConfig` | `json2md.mjs` → table vs list |
| Error codes | `mcp-schema.json#ErrorCode` | `protocol.mjs` → error responses |
| Protocol version | `mcp-schema.json#ProtocolVersion` | `protocol.mjs` → initialize |
| Capabilities | `mcp-schema.json#Capabilities` | `protocol.mjs` → initialize |
| CORS policy | `runtime.schema.json#CorsConfig` | `sse.mjs` → response headers |
| Shutdown signals | `runtime.schema.json#LifecycleConfig` | `lifecycle.mjs` → process.on |
| Drain timeout | `runtime.schema.json#LifecycleConfig` | `lifecycle.mjs` → graceful shutdown |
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

### Output Format

Every action automatically supports `format` parameter:

```json
{ "action": "forecast", "city": "Tokyo", "format": "json" }
{ "action": "forecast", "city": "Tokyo", "format": "md" }
```

- `md` (default): json2md converts to Markdown tables/lists — saves ~40% tokens for LLM consumers
- `json`: raw JSON output

Table rendering thresholds (`tableMaxColumns`, `tableMaxCellLength`) are configurable in `OutputConfig` schema. Global default set in schema. Per-request override via `format` argument. No code needed.

### CORS (SSE Transport)

CORS headers are schema-driven via `CorsConfig` in `runtime.schema.json`:

```json
"CorsConfig": {
  "properties": {
    "allowOrigin":  { "default": "null" },
    "allowMethods": { "default": "GET, POST, OPTIONS" },
    "allowHeaders": { "default": "Content-Type" },
    "exposeHeaders": { "default": "" }
  }
}
```

Default `allowOrigin` is `"null"` (restrictive). Override in schema or via sparse overrides for development.

### Lifecycle

Schema-driven graceful shutdown:

```json
"LifecycleConfig": {
  "properties": {
    "signals":        { "default": ["SIGINT", "SIGTERM"] },
    "drainMs":        { "default": 5000 },
    "exitCode":       { "default": 0 },
    "exitOnUncaught": { "default": true }
  }
}
```

State machine: `init → ready → draining → stopped`. Add your cleanup logic in `core.mjs`:

```javascript
const lifecycle = createLifecycle(rt.lifecycle, async () => {
  await db.close()        // your cleanup
  await cache.flush()
})
```

Signal listeners are properly cleaned up via `lifecycle.cleanup()` — no leaks in tests or multi-instance scenarios.

### Security

Built-in protections:

- **$ref path traversal blocked**: Loader rejects `$ref` paths that escape the config directory
- **Regex cache capped**: Pattern cache limited to 100 entries, invalid patterns caught
- **Array DoS capped**: `uniqueItems` O(n²) check limited to 1000 elements
- **CLI validation**: `--port` bounds-checked (1–65535), `--host` null-checked
- **Error sanitization**: Internal error details logged to stderr, generic message to callers
- **CORS restrictive default**: `allowOrigin: "null"` by default, explicit opt-in required

## Testing

Eight test suites, 73 tests across three layers + unit + edge:

```bash
# By layer
node --test tests/schema.test.mjs      # $ref chain integrity
node --test tests/runtime.test.mjs     # ObjectTree defaults, overrides
node --test tests/system.test.mjs      # end-to-end JSON-RPC

# Unit tests
node --test tests/bus.test.mjs         # message bus
node --test tests/json2md.test.mjs     # output rendering
node --test tests/errors.test.mjs      # error hierarchy
node --test tests/lifecycle.test.mjs   # state machine, signal cleanup

# Edge cases
node --test tests/edge.test.mjs        # missing params, parallel requests

# All
node --test tests/*.test.mjs           # 73 tests
```

When adding your own tools, add tests at the system layer:

```javascript
it('weather forecast returns 3 days by default', async () => {
  const core = setup()
  const res = await core.handle({
    jsonrpc: '2.0', method: 'tools/call', id: 1,
    params: { name: 'weather', arguments: { action: 'forecast', city: 'Tokyo' } }
  })
  const data = JSON.parse(res.result.content[0].text)
  assert.equal(data.forecast.length, 3)  // schema default: days=3
})
```

## CLI Flags

All flags produce sparse overrides — schema fills the rest:

```
node server.mjs                    # stdio, all defaults from schema
node server.mjs --sse              # HTTP transport
node server.mjs --port 3000        # custom port (default: 8000, validated 1-65535)
node server.mjs --host 0.0.0.0     # bind address (default: 127.0.0.1)
node server.mjs --debug            # log level debug (default: info)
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
