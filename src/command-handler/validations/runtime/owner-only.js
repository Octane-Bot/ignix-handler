module.exports = (command, usage) =>
  !command.ownerOnly || command.instance.botOwners.includes(usage.user.id)
