module.exports = {
  guildOnly: true,
  permissions: ['ManageGuild'],
  minArgs: 1,
  maxArgs: 1,
  usage: 'Supply one new prefix.',
  async callback({ handler, guildId, args }) {
    await handler.setPrefix(guildId, args[0])
    return 'Prefix updated.'
  }
}
