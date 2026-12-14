const path = require('node:path')
const legacy = require('./events/messageCreate/isHuman/legacy-commands')
const slash = require('./events/interactionCreate/isCommand/slash-commands')
function register(handler) {
  handler.listen('messageCreate', (m) => legacy(m, handler))
  handler.listen('interactionCreate', (i) => slash(i, handler))
}
function events(handler, modules) {
  const settings = handler.config.events
  if (!settings?.dir) return
  const checks = {
    isHuman: (m) => !m.author.bot,
    isButton: require('./events/interactionCreate/isButton/check'),
    isCommand: (i) => i.isChatInputCommand() || i.isAutocomplete(),
  }
  for (const [name, fn, file] of modules(settings.dir)) {
    const parts = path.relative(settings.dir, file).split(path.sep)
    const event = parts.length === 1 ? name : parts[0]
    const key = parts.length > 2 ? parts.at(-2) : undefined
    const filter = key && (settings[event]?.[key] ?? checks[key])
    if (key && typeof filter !== 'function')
      throw Error('Unknown event filter ' + key)
    handler.listen(event, async (...args) => {
      if (!filter || (await filter(...args))) await fn(...args, handler)
    })
  }
}
module.exports = { events, register }
