// stdio transport — stdin/stdout JSON-RPC adapter

import { createInterface } from 'node:readline'

export function startStdio(core, transportConfig, errorCodes) {
  const rl = createInterface({ input: process.stdin })

  rl.on('line', async (line) => {
    if (!line.trim()) return
    try {
      const message = JSON.parse(line)
      const response = await core.handle(message)
      if (response) {
        process.stdout.write(JSON.stringify(response) + '\n')
      }
    } catch (err) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0', id: null,
        error: { code: errorCodes.PARSE_ERROR, message: 'Parse error' }
      }) + '\n')
    }
  })

  // Signal handling owned by core/lifecycle.mjs
}
