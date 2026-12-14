class ChannelCommands {
  constructor(instance) {
    this.store = instance.store
  }
  async action(action, guildId, name, channelId) {
    const result = await this.store.update(
      'channels:' + guildId + '-' + name,
      (old) => {
        const channels = new Set(old?.channels)
        if (action === 'add') channels.add(channelId)
        else channels.delete(channelId)
        return { channels: [...channels] }
      },
    )
    return result.channels
  }
  add(...args) {
    return this.action('add', ...args)
  }
  remove(...args) {
    return this.action('remove', ...args)
  }
  async getAvailableChannels(guildId, name) {
    return this.store.get('channels:' + guildId + '-' + name)?.channels || []
  }
}
module.exports = ChannelCommands
