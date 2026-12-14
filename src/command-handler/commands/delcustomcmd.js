const { PermissionFlagsBits } = require('discord.js')

module.exports = {
  description: 'Deletes a custom command',

  minArgs: 1,
  syntaxError: 'Correct syntax: {PREFIX}delCustomCmd {ARGS}',
  expectedArgs: '<command name>',

  type: 'SLASH',
  guildOnly: true,
  testOnly: true,
  deferReply: true,

  permissions: [PermissionFlagsBits.Administrator],

  callback: async ({ instance, text: commandName, guild }) => {
    if (
      !(await instance.commandHandler.customCommands.delete(
        guild.id,
        commandName,
      ))
    )
      return 'Unknown custom command.'

    return `Custom command "${commandName}" has been deleted!`
  },
}
