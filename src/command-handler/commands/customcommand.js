const { PermissionFlagsBits } = require('discord.js')

module.exports = {
  description: 'Creates a custom command',

  minArgs: 3,
  syntaxError: 'Correct syntax: {PREFIX}customCommand {ARGS}',
  expectedArgs: '<command name> <description> <response>',

  type: 'SLASH',
  guildOnly: true,
  testOnly: true,
  deferReply: true,

  permissions: [PermissionFlagsBits.Administrator],

  callback: async ({ instance, args, guild }) => {
    const [commandName, description, response] = args

    if (
      !/^[a-z0-9_-]{1,32}$/.test(commandName) ||
      instance.commandHandler.lookup.has(commandName) ||
      !description.trim() ||
      description.length > 100 ||
      !response.trim() ||
      response.length > 2000
    )
      return 'Invalid or reserved custom command.'
    await instance.commandHandler.customCommands.create(
      guild.id,
      commandName,
      description,
      response,
    )

    return `Custom command "${commandName}" has been created!`
  },
}
