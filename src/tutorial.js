const { PermissionFlagsBits } = require('discord.js')
const path = require('node:path')
const scopes = {
  perUser: 'user',
  perGuild: 'guild',
  perUserPerGuild: 'member',
  global: 'global',
}

function seconds(value) {
  if (typeof value === 'number') return value
  const match = /^(\d+)\s*([smhd])$/i.exec(value)
  if (!match) throw Error('Invalid cooldown duration')
  return (
    Number(match[1]) *
    { s: 1, m: 60, h: 3600, d: 86400 }[match[2].toLowerCase()]
  )
}

function normalize(raw, config) {
  const c = { ...raw }
  if (c.type) {
    if (!['BOTH', 'SLASH', 'LEGACY'].includes(c.type))
      throw Error('Invalid command type')
    c.slash = c.type === 'BOTH' ? 'both' : c.type === 'SLASH'
    c.reply ??= false
  }
  if (c.deferReply !== undefined) {
    if (![true, false, 'ephemeral'].includes(c.deferReply))
      throw Error('Invalid deferReply')
    c.defer = Boolean(c.deferReply)
  }
  if (c.expectedArgs && !c.options) {
    c.options = [...c.expectedArgs.matchAll(/<([^>]+)>|\[([^\]]+)\]/g)].map(
      (m, i) => {
        const description = m[1] || m[2]
        return {
          description,
          name: description.toLowerCase().replace(/\s+/g, '-'),
          type: 3,
          required: i < (c.minArgs || 0),
        }
      },
    )
  }
  if (c.permissions)
    c.permissions = c.permissions.map((p) => {
      if (typeof p === 'string' && Object.hasOwn(PermissionFlagsBits, p))
        return p
      const key = Object.keys(PermissionFlagsBits).find(
        (k) => PermissionFlagsBits[k] === p,
      )
      if (!key) throw Error('Unknown permission ' + p)
      return key
    })
  if (c.cooldowns) {
    const keys = Object.keys(scopes).filter((k) => k in c.cooldowns)
    if (keys.length !== 1) throw Error('Specify exactly one cooldown scope')
    c.cooldownScope = scopes[keys[0]]
    c.cooldown = seconds(c.cooldowns[keys[0]]) * 1000
    c.persistent ??=
      c.cooldown >= (config.cooldownConfig?.dbRequired ?? 300) * 1000
  }
  return c
}

function events(handler, modules) {
  const settings = handler.config.events
  if (!settings?.dir) return
  const checks = {
    isHuman: (m) => !m.author.bot,
    isButton: (i) => i.isButton(),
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
module.exports = { normalize, events }
