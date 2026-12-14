class DisabledCommands {
  constructor(instance) {
    this.store = instance.store
  }
  disable(guildId, name) {
    return this.store.update('disabled:' + guildId + '-' + name, () => ({}))
  }
  enable(guildId, name) {
    return this.store.update('disabled:' + guildId + '-' + name, () => null)
  }
  isDisabled(guildId, name) {
    return Boolean(this.store.get('disabled:' + guildId + '-' + name))
  }
}
module.exports = DisabledCommands
