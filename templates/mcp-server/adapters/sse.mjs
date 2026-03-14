// HTTP/SSE transport — reads port, host, maxBodySize from runtime config

import { createServer } from 'node:http'

export function startSSE(core, transportConfig, httpConfig, errorCodes, corsConfig = {}) {
  const { port, host } = transportConfig
  const { maxBodySize } = httpConfig
  const allowOrigin = corsConfig.allowOrigin || 'null'
  const allowMethods = corsConfig.allowMethods || 'GET, POST, OPTIONS'
  const allowHeaders = corsConfig.allowHeaders || 'Content-Type'
  const exposeHeaders = corsConfig.exposeHeaders || ''

  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', allowOrigin)
    res.setHeader('Access-Control-Allow-Methods', allowMethods)
    res.setHeader('Access-Control-Allow-Headers', allowHeaders)
    if (exposeHeaders) res.setHeader('Access-Control-Expose-Headers', exposeHeaders)

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    if (req.method === 'POST') {
      const chunks = []
      let totalBytes = 0
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        totalBytes += buf.length
        if (totalBytes > maxBodySize) {
          res.writeHead(413)
          res.end('Payload too large')
          return
        }
        chunks.push(buf)
      }
      const body = Buffer.concat(chunks).toString('utf-8')
      try {
        const message = JSON.parse(body)
        const response = await core.handle(message)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(response ? JSON.stringify(response) : '')
      } catch (err) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          jsonrpc: '2.0', id: null,
          error: { code: errorCodes.PARSE_ERROR, message: 'Parse error' }
        }))
      }
      return
    }

    res.writeHead(405)
    res.end('Method not allowed')
  })

  server.listen(port, host, () => {
    process.stderr.write(`MCP SSE server listening on ${host}:${port}\n`)
  })

  // Signal handling owned by core/lifecycle.mjs
}
