module.exports = (command, usage) =>
  command.enabled !== false &&
  !command.instance.commandHandler.disabledCommands.isDisabled(
    usage.guildId,
    command.name,
  )
