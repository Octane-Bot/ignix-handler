module.exports = (command, usage) => !command.guildOnly || !!usage.guildId
