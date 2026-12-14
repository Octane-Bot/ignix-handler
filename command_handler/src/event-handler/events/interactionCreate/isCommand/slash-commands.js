module.exports = (interaction, handler) => {
  if (interaction.isChatInputCommand?.() || interaction.isAutocomplete?.())
    return handler.run(interaction, true)
}
