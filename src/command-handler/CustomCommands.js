const Command = require('./Command')
class CustomCommands {
  constructor(handler) {
    this.handler = handler
    this.instance = handler.instance
  }
  names(id) {
    const prefix = 'custom:' + id + '-'
    return [...this.instance.store.data.keys()]
      .filter((k) => k.startsWith(prefix))
      .map((k) => k.slice(prefix.length))
  }
  get(id, name) {
    const entry = this.instance.store.get('custom:' + id + '-' + name)
    if (!entry) return
    return new Command(this.instance, name, {
      slash: 'both',
      description: entry.description || 'Custom command',
      callback: () => ({
        content: entry.response,
        allowedMentions: { parse: [] },
      }),
    })
  }
  async create(id, name, description, response) {
    if (
      !id ||
      !/^[a-z0-9_-]{1,32}$/.test(name) ||
      this.handler.lookup.has(name) ||
      !description?.trim() ||
      description.length > 100 ||
      !response?.trim() ||
      response.length > 2000
    )
      throw Error('Invalid or reserved custom command')
    await this.instance.store.update('custom:' + id + '-' + name, () => ({
      description,
      response,
    }))
    await this.sync()
    return response
  }
  async delete(id, name) {
    if (!this.get(id, name)) return false
    await this.instance.store.update('custom:' + id + '-' + name, () => null)
    await this.sync()
    return true
  }
  async sync() {
    if (
      this.instance.initialized &&
      this.instance.config.syncSlash &&
      this.instance.client.isReady?.()
    )
      await this.instance.syncSlash()
  }
  run(name, message, interaction) {
    if (this.get((message || interaction).guildId, name))
      return this.instance.run(message || interaction, !!interaction)
  }
}
module.exports = CustomCommands
