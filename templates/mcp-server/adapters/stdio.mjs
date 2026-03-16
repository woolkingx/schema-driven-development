// stdio transport — stdin/stdout JSON-RPC line protocol.
// L3: receives { handle, lifecycle, errorCodes } via injection. No L1/L2 imports.

import { createInterface } from 'node:readline'

export function startStdio({ handle, errorCodes }) {
  const rl = createInterface({ input: process.stdin })

  rl.on('line', async (line) => {
    if (!line.trim()) return
    try {
      const message = JSON.parse(line)
      const response = await handle(message)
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
}
