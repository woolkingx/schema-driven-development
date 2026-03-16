// CLI adapter — direct tool invocation without JSON-RPC ceremony.
// L3: receives { handle, lifecycle } via injection. No L1/L2 imports.
//
// Usage:
//   node main.mjs cli                           List all categories
//   node main.mjs cli example                   List actions in category
//   node main.mjs cli example --help            Detailed help per action
//   node main.mjs cli example greet             Execute with defaults
//   node main.mjs cli example greet name=Claude Execute with args

export function runCLI(core, argv) {
  const args = argv || process.argv.slice(2)

  const flags = new Set()
  const positional = []
  for (const a of args) {
    if (a === '--help' || a === '-h') flags.add('help')
    else if (a === '--json') flags.add('json')
    else if (!a.startsWith('--')) positional.push(a)
  }

  const category = positional[0]
  const action = positional[1]

  return dispatch(core, { category, action, positional, flags })
}

async function dispatch(core, { category, action, positional, flags }) {
  if (!category) {
    const res = await send(core, 'tools/list')
    for (const t of res.result.tools) {
      const match = t.description.match(/^(.+?)(?:\s*Actions:)/)
      const desc = match ? match[1].trim() : t.description
      process.stdout.write(`  ${t.name.padEnd(20)} ${desc}\n`)
    }
    return exit(core, 0)
  }

  if (flags.has('help') && !action) {
    const res = await call(core, category, {})
    if (res.result?.isError) return fail(core, res)
    const actions = parseContent(res)
    for (const a of actions) {
      process.stdout.write(`  ${a.name.padEnd(30)} ${a.summary}\n`)
    }
    return exit(core, 0)
  }

  if (!action) {
    const res = await call(core, category, {})
    if (res.result?.isError) return fail(core, res)
    const actions = parseContent(res)
    for (const a of actions) {
      process.stdout.write(`  ${a.name.padEnd(30)} ${a.summary}\n`)
    }
    return exit(core, 0)
  }

  const params = {}
  for (const arg of positional.slice(2)) {
    const eq = arg.indexOf('=')
    if (eq !== -1) {
      const key = arg.slice(0, eq)
      let val = arg.slice(eq + 1)
      try { val = JSON.parse(val) } catch {}
      params[key] = val
    }
  }

  if (flags.has('json')) params.format = 'json'

  const res = await call(core, category, { action, ...params })
  if (res.error) {
    process.stderr.write(`Error: ${res.error.message}\n`)
    return exit(core, 1)
  }
  if (res.result?.isError) return fail(core, res)

  const text = res.result?.content?.[0]?.text
  if (!text) return exit(core, 0)

  try {
    const parsed = JSON.parse(text)
    process.stdout.write(JSON.stringify(parsed, null, 2) + '\n')
  } catch {
    process.stdout.write(text + '\n')
  }
  return exit(core, 0)
}

async function send(core, method, params) {
  return core.handle({ jsonrpc: '2.0', method, id: 1, params })
}

async function call(core, category, args) {
  return send(core, 'tools/call', { name: category, arguments: args })
}

function parseContent(res) {
  const text = res.result?.content?.[0]?.text
  try { return JSON.parse(text) } catch { return [] }
}

function fail(core, res) {
  const text = res.result?.content?.[0]?.text || 'Unknown error'
  process.stderr.write(text + '\n')
  return exit(core, 1)
}

function exit(core, code) {
  if (typeof core.lifecycle?.cleanup === 'function') core.lifecycle.cleanup()
  process.exit(code)
}
