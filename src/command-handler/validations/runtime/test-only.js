module.exports = (command, usage) =>
  !command.testOnly || command.instance.testServers.includes(usage.guildId)
