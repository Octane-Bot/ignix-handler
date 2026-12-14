// Only handle the tutorial button when explicitly enabled.
module.exports = (interaction, instance) => {
  if (
    instance.config.testButton &&
    interaction.customId === 'testing' &&
    instance.testServers.includes(interaction.guildId)
  )
    return interaction.reply('testing')
}
