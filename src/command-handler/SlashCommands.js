const { ApplicationCommandOptionType } = require('discord.js')

class SlashCommands {
  constructor(client) {
    this._client = client
  }

  async getCommands(guildId) {
    let commands

    if (guildId) {
      const guild = await this._client.guilds.fetch(guildId)
      commands = guild.commands
    } else {
      commands = this._client.application.commands
    }

    await commands.fetch()

    return commands
  }

  async create(name, description, options, guildId) {
    const commands = await this.getCommands(guildId)
    const existing = commands.cache.find(
      (cmd) => cmd.type === 1 && cmd.name === name,
    )
    const spec = { name, description, options }
    if (!existing) return commands.create(spec)
    return existing.equals(spec) ? existing : commands.edit(existing.id, spec)
  }

  async delete(commandName, guildId) {
    const commands = await this.getCommands(guildId)

    const existingCommand = commands.cache.find(
      (cmd) => cmd.type === 1 && cmd.name === commandName,
    )
    if (!existingCommand) {
      return
    }

    await existingCommand.delete()
  }

  async sync(handler) {
    const { client, config, store } = handler
    const scopes = new Map([['global', []]])
    for (const id of config.testServers || []) scopes.set(id, [])
    for (const c of handler.commands.values()) {
      if (!c.slash) continue
      const spec = {
        name: c.name,
        description: c.description,
        options: c.options,
      }
      if (!c.testOnly) scopes.get('global').push(spec)
      else for (const [id, list] of scopes) if (id !== 'global') list.push(spec)
    }
    for (const key of store.data.keys()) {
      if (key.startsWith('slash:' + client.application.id + ':')) {
        const id = key.split(':')[2]
        if (!scopes.has(id)) scopes.set(id, [])
      }
      if (!key.startsWith('custom:')) continue
      const split = key.indexOf('-')
      const id = key.slice(7, split)
      const name = key.slice(split + 1)
      if (handler.commandHandler.lookup.has(name)) continue
      if (!scopes.has(id)) scopes.set(id, [])
      scopes.get(id).push({
        name,
        options: [],
        description: store.get(key).description || 'Custom command',
      })
    }
    for (const [id, specs] of scopes) {
      const key = 'slash:' + client.application.id + ':' + id
      const owned = store.get(key) || []
      if (!owned.length && !specs.length) continue
      const manager =
        id === 'global'
          ? client.application.commands
          : (await client.guilds.fetch(id)).commands
      const remote = await manager.fetch()
      const keep = new Set()
      for (const spec of specs) {
        const current = [...remote.values()].find(
          (r) => r.type === 1 && r.name === spec.name,
        )
        if (current && !owned.includes(current.id) && !config.adoptExisting) {
          throw Error(
            'Existing slash command requires adoptExisting: ' + spec.name,
          )
        }
        const result = !current
          ? await manager.create(spec)
          : current.equals?.(spec)
            ? current
            : await manager.edit(current.id, spec)
        keep.add(result.id)
        if (!owned.includes(result.id)) {
          owned.push(result.id)
          await store.update(key, () => owned)
        }
      }
      for (const old of owned)
        if (!keep.has(old) && remote.has(old)) await manager.delete(old)
      await store.update(key, () => (keep.size ? [...keep] : null))
    }
  }

  createOptions({ expectedArgs = '', minArgs = 0 }) {
    const options = []

    // <num 1> <num 2>

    if (expectedArgs) {
      const split = expectedArgs
        .substring(1, expectedArgs.length - 1)
        // num 1> <num 2
        .split(/[>\]] [<\[]/)
      // ['num 1', 'num 2']

      for (let a = 0; a < split.length; ++a) {
        const arg = split[a]

        options.push({
          name: arg.toLowerCase().replace(/\s+/g, '-'),
          description: arg,
          type: ApplicationCommandOptionType.String,
          required: a < minArgs,
        })
      }
    }

    return options
  }
}

module.exports = SlashCommands
