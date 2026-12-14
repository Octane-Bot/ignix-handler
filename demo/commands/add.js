const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js')
module.exports = {
  type: 'BOTH',
  description: 'Add two numbers',
  guildOnly: true,
  testOnly: true,
  aliases: ['sum'],
  minArgs: 2,
  maxArgs: 2,
  correctSyntax: 'Use {PREFIX}add {ARGS}',
  expectedArgs: '<first> <second>',
  options: ['first', 'second'].map((name) => ({
    name,
    description: name,
    type: 10,
    required: true,
  })),
  callback({ args }) {
    const [a, b] = args.map(Number)
    if (![a, b, a + b].every(Number.isFinite))
      return 'Enter two finite numbers.'
    const button = new ButtonBuilder()
      .setCustomId('ignix-check')
      .setLabel('Check bot')
      .setStyle(ButtonStyle.Success)
    return {
      content: 'The sum is ' + (a + b),
      components: [new ActionRowBuilder().addComponents(button)],
    }
  },
}
