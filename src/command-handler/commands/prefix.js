const { PermissionFlagsBits } = require('discord.js')

module.exports = {
  description: 'Sets the prefix for this server',

  minArgs: 1,
  syntaxError: 'Correct syntax: {PREFIX}prefix {ARGS}',
  expectedArgs: '<prefix>',

  type: 'BOTH',
  testOnly: true,
  defer: true,
  maxArgs: 1,
  guildOnly: true,

  permissions: [PermissionFlagsBits.Administrator],

  callback: async ({ instance, guild, text: prefix }) => {
    if (!/^\S{1,32}$/.test(prefix))
      return 'Supply a prefix of 1 to 32 characters.'
    await instance.commandHandler.prefixHandler.set(guild.id, prefix)

    return 'Prefix updated.'
  },
}
