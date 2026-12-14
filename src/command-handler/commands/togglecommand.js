const {
  PermissionFlagsBits,
  ApplicationCommandOptionType,
} = require('discord.js')

module.exports = {
  description: 'Toggles a command on or off for your guild',

  type: 'SLASH',
  guildOnly: true,
  testOnly: true,
  deferReply: true,

  permissions: [PermissionFlagsBits.Administrator],

  options: [
    {
      name: 'command',
      description: 'The command to toggle on or off',
      type: ApplicationCommandOptionType.String,
      required: true,
      autocomplete: true,
    },
  ],

  autocomplete: (interaction, command) => {
    return command.instance.commandHandler.targets(interaction.guildId)
  },

  callback: async ({ instance, guild, text }) => {
    const handler = instance.commandHandler
    const command = handler.target(guild.id, text)
    if (!command) return 'Unknown or protected command.'
    const { disabledCommands } = handler
    if (disabledCommands.isDisabled(guild.id, command.name)) {
      await disabledCommands.enable(guild.id, command.name)
      return 'Command enabled.'
    }
    await disabledCommands.disable(guild.id, command.name)
    return 'Command disabled.'
  },
}
