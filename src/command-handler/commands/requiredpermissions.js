const {
  PermissionFlagsBits,
  ApplicationCommandOptionType,
} = require('discord.js')

const clearAllPermissions = 'Clear All Permissions'

module.exports = {
  description: 'Sets what commands require what permissions',

  type: 'SLASH',
  testOnly: true,
  deferReply: true,
  guildOnly: true,

  permissions: [PermissionFlagsBits.Administrator],

  options: [
    {
      name: 'command',
      description: 'The command to set permissions to',
      type: ApplicationCommandOptionType.String,
      required: true,
      autocomplete: true,
    },
    {
      name: 'permission',
      description: 'The permission to set for the command',
      type: ApplicationCommandOptionType.String,
      required: false,
      autocomplete: true,
    },
  ],

  autocomplete: (interaction, command, arg) => {
    if (arg === 'command') {
      return command.instance.commandHandler.targets(interaction.guildId)
    } else if (arg === 'permission') {
      return [clearAllPermissions, ...Object.keys(PermissionFlagsBits)]
    }
  },

  callback: async ({ instance, guild, args }) => {
    const [target, value] = args
    const handler = instance.commandHandler
    const command = handler.target(guild.id, target)
    if (!command) return 'Unknown or protected command.'
    if (value === clearAllPermissions) {
      await handler.configure(guild.id, command.name, { permissions: [] })
      return 'Additional permissions cleared.'
    }
    if (value && !Object.hasOwn(PermissionFlagsBits, value))
      return 'Unknown permission.'
    const list = await handler.toggle(
      guild.id,
      command.name,
      'permissions',
      value,
    )
    return ('Configured permissions: ' + (list.join(', ') || 'None')).slice(
      0,
      2000,
    )
  },
}
