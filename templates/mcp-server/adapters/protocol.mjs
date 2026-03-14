// MCP JSON-RPC protocol handler
// All protocol constants from mcp-schema.json via ObjectTree — zero hardcoded values.

import { ObjectTree } from '../core/schema2object.mjs'

function jsonrpcResult(id, result) {
  return { jsonrpc: '2.0', id, result }
}

function jsonrpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

export function createProtocol(bus, mcpSchema, toolList, serverInfo) {
  const defs = mcpSchema.definitions
  const errorCodes = new ObjectTree({}, defs.ErrorCode, null).withDefaults().toDict()
  const protocolVersion = defs.ProtocolVersion?.default || mcpSchema.protocolVersion
  const capabilities = new ObjectTree({}, defs.Capabilities, null).withDefaults().toDict()

  bus.handle('validate', (msg) => {
    if (msg.jsonrpc !== '2.0') {
      throw new Error('Invalid JSON-RPC: missing jsonrpc 2.0')
    }
    if (!msg.method || typeof msg.method !== 'string') {
      throw new Error('Invalid JSON-RPC: missing method')
    }
    return msg
  })

  bus.handle('route', async (msg, reqId) => {
    const { method, params, id } = msg

    switch (method) {
      case 'initialize':
        return jsonrpcResult(id, {
          protocolVersion,
          capabilities,
          serverInfo
        })

      case 'notifications/initialized':
        return null

      case 'tools/list':
        return jsonrpcResult(id, { tools: toolList })

      case 'tools/call': {
        const name = params.name
        const args = params.arguments || {}
        try {
          const result = await bus.send('dispatch', { name, arguments: args }, reqId)
          return jsonrpcResult(id, {
            content: [{ type: 'text', text: typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2) }]
          })
        } catch (err) {
          return jsonrpcResult(id, {
            content: [{ type: 'text', text: 'Error: ' + err.message }], isError: true
          })
        }
      }

      case 'ping':
        return jsonrpcResult(id, {})

      default:
        return jsonrpcError(id, errorCodes.METHOD_NOT_FOUND, 'Method not found')
    }
  })
}
