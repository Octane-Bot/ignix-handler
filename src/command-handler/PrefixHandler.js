class PrefixHandler {
  constructor(instance) {
    this.store = instance.store
    this.defaultPrefix = instance.config.prefix || '!'
  }
  get(guildId) {
    return this.store.get('prefix:' + guildId) || this.defaultPrefix
  }
  async set(guildId, prefix) {
    if (!guildId || typeof prefix !== 'string' || !/^\S{1,32}$/.test(prefix))
      throw Error('Invalid guild or prefix')
    await this.store.update('prefix:' + guildId, () => ({ prefix }))
    return prefix
  }
}
module.exports = PrefixHandler
