// Schema-driven dispatch: tools.json → category → action → handler
// Reads schema definitions, validates input via ObjectTree, routes to handlers.

import { ObjectTree } from './schema2object.mjs'
import { formatOutput } from './output.mjs'

export function createDispatch(bus, toolsSchema, loader, localHandlers = {}, ctx = {}) {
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
  } catch {}

  function getToolList() {
    const tools = []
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
        } catch {}
      }
      tools.push({
        name: catName,
        description: `${cat.description} Actions: ${summaries.join(', ')}`,
        inputSchema: { type: 'object', properties: mergedProps }
      })
    }
    return tools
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

    const fn = localHandlers[action]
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

  return { getToolList }
}
