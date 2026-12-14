const {
  PermissionFlagsBits,
  ApplicationCommandOptionType,
} = require('discord.js')

module.exports = {
  description: 'Sets what commands require what roles',

  type: 'SLASH',
  testOnly: true,
  deferReply: true,
  guildOnly: true,

  permissions: [PermissionFlagsBits.Administrator],

  options: [
    {
      name: 'command',
      description: 'The command to set roles to',
      type: ApplicationCommandOptionType.String,
      required: true,
      autocomplete: true,
    },
    {
      name: 'role',
      description: 'The role to set for the command',
      type: ApplicationCommandOptionType.Role,
      required: false,
    },
  ],

  autocomplete: (interaction, command) => {
    return command.instance.commandHandler.targets(interaction.guildId)
  },

  callback: async ({ instance, guild, args }) => {
    const [target, value] = args
    const handler = instance.commandHandler
    const command = handler.target(guild.id, target)
    if (!command) return 'Unknown or protected command.'
    const list = await handler.toggle(guild.id, command.name, 'roles', value)
    return ('Configured roles: ' + (list.join(', ') || 'None')).slice(0, 2000)
  },
}
