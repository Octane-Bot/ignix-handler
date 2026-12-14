const {
  ApplicationCommandOptionType,
  PermissionFlagsBits,
} = require('discord.js')

module.exports = {
  description: 'Specifies what commands can be ran inside of what channels',

  type: 'SLASH',
  testOnly: true,
  deferReply: true,
  guildOnly: true,
  permissions: [PermissionFlagsBits.Administrator],

  options: [
    {
      name: 'command',
      description: 'The command to restrict to specific channels',
      required: true,
      type: ApplicationCommandOptionType.String,
      autocomplete: true,
    },
    {
      name: 'channel',
      description: 'The channel to use for this command',
      required: true,
      type: ApplicationCommandOptionType.Channel,
    },
  ],

  autocomplete: (interaction, command) => {
    return command.instance.commandHandler.targets(interaction.guildId)
  },

  callback: async ({ instance, guild, args }) => {
    const [target, channelId] = args
    const handler = instance.commandHandler
    const command = handler.target(guild.id, target)
    if (!command) return 'Unknown or protected command.'
    const channels = await handler.toggle(
      guild.id,
      command.name,
      'channels',
      channelId,
    )
    return channels.length
      ? (
          'Allowed channels: ' +
          channels.map((id) => '<#' + id + '>').join(', ')
        ).slice(0, 2000)
      : 'All channels allowed.'
  },
}
