const { PermissionFlagsBits } = require('discord.js')
const option = (name, type = 3, required = true) => ({
  name,
  description: name,
  type,
  required,
})
const definitions = {
  prefix: ['Change the server prefix', option('prefix')],
  customcommand: [
    'Create or update a custom command',
    option('command'),
    option('description'),
    option('response'),
  ],
  delcustomcmd: ['Remove a custom command', option('command')],
  togglecommand: ['Enable or disable a command', option('command')],
  requiredroles: [
    'Show or toggle allowed roles',
    option('command'),
    option('role', 8, false),
  ],
  requiredpermissions: [
    'Show or toggle extra permissions',
    option('command'),
    option('permission', 3, false),
  ],
  channelcommand: [
    'Show or toggle allowed channels',
    option('command'),
    option('channel', 7, false),
  ],
}

function install(handler) {
  const disabled = handler.config.disabledDefaultCommands.map((s) =>
    s.toLowerCase(),
  )
  for (const [name, [description, ...options]] of Object.entries(definitions)) {
    if (disabled.includes(name) || handler.lookup.has(name)) continue
    const c = {
      name,
      description,
      options,
      slash: name === 'prefix' ? 'both' : true,
      guildOnly: true,
      testOnly: handler.config.adminTestOnly ?? true,
      defer: true,
      permissions: ['Administrator'],
      admin: true,
      minArgs: options.filter((o) => o.required).length,
      maxArgs: options.length,
      callback: (ctx) => execute(handler, name, ctx),
    }
    for (const o of options) {
      if (
        o.name === 'permission' ||
        (o.name === 'command' && name !== 'customcommand')
      )
        o.autocomplete = true
    }
    c.autocomplete = ({ interaction, guildId }) => {
      const focus = interaction.options.getFocused(true)
      const values =
        focus.name === 'permission'
          ? Object.keys(PermissionFlagsBits)
          : [...handler.commands.keys(), ...handler.customNames(guildId)]
      return values
        .filter((v) => v.toLowerCase().startsWith(focus.value.toLowerCase()))
        .map((value) => ({ name: value, value }))
    }
    handler.commands.set(name, c)
    handler.lookup.set(name, c)
  }
}

async function execute(
  h,
  action,
  { guildId: id, args: [first, value, response] },
) {
  if (action === 'prefix') {
    await h.setPrefix(id, first)
    return 'Prefix updated.'
  }
  const name = first.toLowerCase()
  const command = h.commands.get(name)
  const custom = h.customNames(id).includes(name)
  if (action === 'customcommand') {
    if (
      h.lookup.has(name) ||
      !/^[a-z0-9_-]{1,32}$/.test(name) ||
      value.length > 100 ||
      !value.trim() ||
      response.length > 2000 ||
      !response.trim()
    )
      return 'Invalid or reserved command.'
    await h.setCustom(id, name, response, value)
    return 'Custom command saved.'
  }
  if (!command && !custom) return 'Unknown command.'
  if (action === 'delcustomcmd') {
    if (!custom) return 'Only custom commands can be deleted.'
    await h.setCustom(id, name, null)
    return 'Custom command deleted.'
  }
  if (command?.admin) return 'Built-in administration commands are protected.'
  const key = 'rules:' + id + ':' + name
  if (action === 'togglecommand') {
    const next = await h.store.update(key, (old) => ({
      ...old,
      enabled: !(old?.enabled ?? command?.enabled ?? true),
    }))
    return next.enabled ? 'Enabled.' : 'Disabled.'
  }
  const field = {
    requiredroles: 'roles',
    requiredpermissions: 'permissions',
    channelcommand: 'channels',
  }[action]
  if (
    field === 'permissions' &&
    value &&
    !Object.hasOwn(PermissionFlagsBits, value)
  )
    return 'Unknown permission.'
  const initial = field === 'permissions' ? [] : command?.[field] || []
  const current = value
    ? await h.store.update(key, (old) => {
        const list = old?.[field] ?? initial
        return {
          ...old,
          [field]: list.includes(value)
            ? list.filter((v) => v !== value)
            : [...list, value],
        }
      })
    : h.store.get(key)
  return (
    field +
    ' = ' +
    ((current?.[field] ?? initial).join(', ') || 'none')
  ).slice(0, 2000)
}
module.exports = { install }
