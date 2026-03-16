// Schema-driven dispatch: tools.json x-handler → dynamic import → execute
// L2: depends on L1 (schema2object) only. No I/O knowledge.

import { ObjectTree } from '../foundation/schema2object.mjs'
import { formatOutput } from './output.mjs'
import { resolve as resolvePath } from 'node:path'

/**
 * Load handlers from x-handler declarations in tools.json.
 * Format: "./handlers/example.mjs#greet" → named export
 * @param {object} toolsSchema - parsed tools.json
 * @param {string} baseDir - project directory (resolve relative paths against this)
 * @returns {Promise<Map<string, Function>>}
 */
export async function loadHandlers(toolsSchema, baseDir) {
  const handlers = new Map()
  const moduleCache = new Map()
  const resolvedBase = resolvePath(baseDir)

  for (const cat of toolsSchema.tools || []) {
    for (const action of cat.actions || []) {
      const xHandler = action['x-handler']
      if (!xHandler) continue

      const hashIdx = xHandler.indexOf('#')
      if (hashIdx === -1) throw new Error(`x-handler "${xHandler}" must use format "./path.mjs#exportName"`)

      const modulePath = xHandler.slice(0, hashIdx)
      const exportName = xHandler.slice(hashIdx + 1)

      if (!moduleCache.has(modulePath)) {
        const full = resolvePath(baseDir, modulePath)
        if (!full.startsWith(resolvedBase + '/') && full !== resolvedBase) {
          throw new Error(`x-handler path traversal blocked: ${modulePath}`)
        }
        moduleCache.set(modulePath, await import('file://' + full))
      }

      const mod = moduleCache.get(modulePath)
      const fn = mod[exportName]
      if (typeof fn !== 'function') {
        throw new Error(`x-handler "${xHandler}": export "${exportName}" is not a function`)
      }
      handlers.set(action.name, fn)
    }
  }

  return handlers
}

export function createDispatch(bus, toolsSchema, loader, handlers, ctx = {}) {
  const categories = new Map()

  for (const cat of toolsSchema.tools) {
    const actionMap = new Map()
    for (const action of cat.actions) {
      actionMap.set(action.name, action)
    }
    categories.set(cat.name, { description: cat.description, actions: actionMap })
  }

  // Resolve OutputFormat definition from schema tree — single source of truth
  let outputFormatSchema = { type: 'string', default: 'md' }
  try {
    const { node } = loader.resolve('config.json#/definitions/OutputFormat', null, null)
    outputFormatSchema = node
  } catch (err) {
    process.stderr.write(`Warning: could not resolve OutputFormat from schema: ${err.message}\n`)
  }

  // Build tool list once — static after construction
  const toolList = []
  for (const [catName, cat] of categories) {
    const actionNames = [...cat.actions.keys()]
    const summaries = actionNames.map(n => `${n}: ${cat.actions.get(n).summary}`)
    const mergedProps = {
      action: {
        type: 'string',
        enum: actionNames,
        description: 'Action to execute. Omit to list available actions.'
      },
      format: { ...outputFormatSchema, description: 'Output format. Default: ' + (outputFormatSchema.default || 'md') }
    }
    for (const actionDef of cat.actions.values()) {
      if (!actionDef.inputSchema?.$ref) continue
      try {
        const { node: resolved } = loader.resolve(
          actionDef.inputSchema.$ref,
          loader.scopeOf(actionDef.inputSchema),
          loader.resourceOf(actionDef.inputSchema)
        )
        if (resolved.properties) {
          for (const [k, v] of Object.entries(resolved.properties)) {
            if (mergedProps[k] && !['action', 'format'].includes(k)) {
              process.stderr.write(`Warning: property "${k}" defined by multiple actions in category "${catName}", using first definition\n`)
            } else if (!mergedProps[k]) {
              mergedProps[k] = v
            }
          }
        }
      } catch (err) {
        process.stderr.write(`Warning: could not resolve inputSchema for action in "${catName}": ${err.message}\n`)
      }
    }
    toolList.push({
      name: catName,
      description: `${cat.description} Actions: ${summaries.join(', ')}`,
      inputSchema: { type: 'object', properties: mergedProps }
    })
  }

  bus.handle('dispatch', async ({ name: categoryName, arguments: rawArgs }) => {
    const args = rawArgs || {}
    const { action, format, ...rest } = args
    const outputFormat = format || ctx.output?.format

    const cat = categories.get(categoryName)
    if (!cat) throw new Error(`unknown category: ${categoryName}`)

    if (!action) {
      const list = [...cat.actions.values()].map(a => ({ name: a.name, summary: a.summary }))
      const out = formatOutput(list, outputFormat, ctx.output, { category: categoryName, action: '_list' })
      return { status: 200, data: out.data }
    }

    const actionDef = cat.actions.get(action)
    if (!actionDef) {
      const available = [...cat.actions.keys()].join(', ')
      throw new Error(`unknown action: ${action}. Available: ${available}`)
    }

    const fn = handlers.get(action)
    if (!fn) throw new Error(`no handler registered for: ${action}`)

    const inputSchemaRef = actionDef.inputSchema
    if (!inputSchemaRef?.$ref) throw new Error(`action "${action}" inputSchema must use $ref`)
    const { node: resolvedSchema, loader: resolvedLoader } = loader.resolve(
      inputSchemaRef.$ref,
      loader.scopeOf(inputSchemaRef),
      loader.resourceOf(inputSchemaRef)
    )

    const validated = new ObjectTree(rest, resolvedSchema, resolvedLoader).withDefaults()
    const actionCtx = { ...ctx, data: actionDef.data || {} }
    const result = await fn(validated, actionCtx)

    const out = formatOutput(result, outputFormat, ctx.output, { category: categoryName, action })
    return { status: 200, data: out.data }
  })

  return { toolList }
}
