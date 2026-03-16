// Example handlers — replace with your domain logic.
// Each export matches an action name in tools.json.

export function greet({ name, lang }, ctx) {
  const greetings = ctx.data.greetings || { en: 'Hello' }
  const greeting = greetings[lang] || greetings[Object.keys(greetings)[0]]
  return { message: `${greeting}, ${name}!` }
}

export function echo({ text }) {
  return { text, length: text.length, timestamp: new Date().toISOString() }
}

