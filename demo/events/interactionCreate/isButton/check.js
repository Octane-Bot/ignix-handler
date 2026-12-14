module.exports = (interaction) => {
  if (interaction.customId === 'ignix-check')
    return interaction.reply({ content: 'Ignix is online.', flags: 64 })
}
