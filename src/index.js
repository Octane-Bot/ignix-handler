const fs = require('node:fs/promises')
const mongoose = require('mongoose')
const CommandHandler = require('./command-handler/CommandHandler')
const Cooldowns = require('./util/Cooldowns')
const EventHandler = require('./event-handler/EventHandler')
const FeatureHandler = require('./util/FeatureHandler')

// The original collection names and record IDs are used by default.
const schemas = {
  prefix: require('./models/guild-prefix-schema'),
  custom: require('./models/custom-command-schema'),
  disabled: require('./models/disabled-commands-schema'),
  permissions: require('./models/required-permissions-schema'),
  roles: require('./models/required-roles-schema'),
  channels: require('./models/channel-commands-schema'),
  cooldown: require('./models/cooldown-schema'),
}

class Settings {
  data = new Map()
  pending = Promise.resolve()

  async open({ mongoUri, stateFile, namespace }) {
    if (mongoUri && stateFile) throw Error('Choose mongoUri or stateFile')
    if (stateFile) {
      this.file = stateFile
      try {
        this.data = new Map(JSON.parse(await fs.readFile(stateFile, 'utf8')))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    if (!mongoUri) {
      // Read local files created by the earlier flat Ignix build.
      for (const [key, value] of [...this.data]) {
        const [kind, id, name, scope] = key.split(':')
        if (kind === 'prefix' && typeof value === 'string')
          this.data.set(key, { prefix: value })
        if (kind === 'custom' && name) {
          this.data.set('custom:' + id + '-' + name, {
            response: value,
            description: this.data.get('description:' + id + ':' + name),
          })
          this.data.delete(key)
          this.data.delete('description:' + id + ':' + name)
        }
        if (kind === 'rules') {
          for (const field of ['roles', 'channels', 'permissions']) {
            if (value[field])
              this.data.set(field + ':' + id + '-' + name, {
                [field]: value[field],
              })
          }
          if (value.enabled === false)
            this.data.set('disabled:' + id + '-' + name, {})
          this.data.delete(key)
        }
        if (kind === 'cooldown' && typeof value === 'number') {
          const prefix =
            name === '*' ? '' : name + '-' + (scope ? scope + '-' : '')
          this.data.set('cooldown:' + prefix + 'command_' + id, {
            expires: new Date(value),
          })
          this.data.delete(key)
        }
      }
      return
    }
    this.connection = mongoose.createConnection(mongoUri)
    await this.connection.asPromise()
    // Avoid silently starting without access restrictions stored by the flat build.
    const legacy = await this.connection.db
      .collection('ignix_settings')
      .findOne(
        { namespace: namespace ?? 'default', key: /^rules:/ },
        { projection: { _id: 1 } },
      )
    if (legacy) {
      await this.connection.close()
      throw Error(
        'Existing ignix_settings rules found. Transfer restrictions to the handler schemas before using this namespace.',
      )
    }
    this.collections = new Map()
    const prefix = namespace ? namespace + '_' : ''
    for (const [key, model] of Object.entries(schemas)) {
      const collection = this.connection.model(
        model.modelName,
        model.schema,
        prefix + model.collection.name,
      )
      this.collections.set(key, collection)
      const filter = key === 'cooldown' ? { expires: { $gt: new Date() } } : {}
      for (const { _id, __v, ...value } of await collection
        .find(filter)
        .lean()) {
        this.data.set(key + ':' + _id, value)
      }
    }
    this.slash = this.connection.db.collection(prefix + 'ignix_slash')
    for await (const { _id, value } of this.slash.find({}))
      this.data.set(_id, value)
  }

  get(key) {
    const value = this.data.get(key)
    return key.startsWith('prefix:') ? value?.prefix : structuredClone(value)
  }

  update(key, change) {
    const result = this.pending.then(async () => {
      const value = structuredClone(change(structuredClone(this.data.get(key))))
      const apply = (map) =>
        value == null ? map.delete(key) : map.set(key, value)
      if (this.file) {
        const next = new Map(this.data)
        apply(next)
        await fs.writeFile(this.file + '.tmp', JSON.stringify([...next]), {
          mode: 0o600,
        })
        await fs.rename(this.file + '.tmp', this.file)
      }
      if (this.collections) {
        const split = key.indexOf(':')
        const model = this.collections.get(key.slice(0, split))
        const filter = { _id: model ? key.slice(split + 1) : key }
        const collection = model || this.slash
        if (value == null) await collection.deleteOne(filter)
        else
          await collection.replaceOne(filter, model ? value : { value }, {
            upsert: true,
            runValidators: true,
          })
      }
      apply(this.data)
      return structuredClone(value)
    })
    this.pending = result.catch(() => {})
    return result
  }
}

class Main {
  store = new Settings()
  cleanup = []
  constructor(options = {}) {
    if (!options.client) throw Error('A client is required.')
    this.config = options
    this.client = options.client
    this.handler = this
    this.onError = options.onError || console.error
    this.testServers = options.testServers || []
    this.botOwners = options.botOwners || options.owners || []
    this.disabledDefaultCommands = (options.disabledDefaultCommands || []).map(
      (name) => name.toLowerCase(),
    )
    this.validations = options.validations || {}
    this.cooldowns = new Cooldowns({
      instance: this,
      ...options.cooldownConfig,
    })
    this.commandHandler = new CommandHandler(
      this,
      options.commandsDir,
      this.client,
    )
    this.commands = this.commandHandler.commands
    this.settingsReady = this.store.open(this.config)
    this.ready = this.init()
    this.ready.catch(this.onError)
    this.eventHandler = new EventHandler(
      this,
      options.events || {},
      this.client,
    )
    if (options.commandsDir && options.syncSlash) {
      if (this.client.isReady?.()) this.syncSlash().catch(this.onError)
      else this.listen('clientReady', () => this.syncSlash())
    }
  }

  async init() {
    await this.settingsReady
    await this.cooldowns.loadCooldowns()
    await this.commandHandler.initialize()
    if (this.config.featuresDir)
      await new FeatureHandler(this, this.config.featuresDir, this.client).ready
    this.initialized = true
  }

  listen(event, fn) {
    const listener = (...args) =>
      this.ready.then(() => fn(...args)).catch(this.onError)
    this.client.on(event, listener)
    this.cleanup.push(() => this.client.off(event, listener))
  }

  async close() {
    await this.ready.catch(() => {})
    try {
      for (const stop of this.cleanup.splice(0).reverse()) await stop()
      await this.syncing?.catch(() => {})
      await this.store.pending
    } finally {
      await this.store.connection?.close()
    }
  }

  async syncSlash() {
    await this.ready
    if (!this.client.application?.commands || !this.config.commandsDir)
      throw Error('Missing application or commandsDir')
    this.syncing = (this.syncing || Promise.resolve())
      .catch(() => {})
      .then(() => this.commandHandler.slashCommands.sync(this))
    return this.syncing
  }
  async run(input, slash = false) {
    await this.ready
    return this.commandHandler.run(input, slash)
  }
  async setPrefix(id, prefix) {
    await this.settingsReady
    return this.commandHandler.prefixHandler.set(id, prefix)
  }
  customNames(id) {
    return this.commandHandler.customCommands.names(id)
  }
  async setCustom(id, name, response, description = 'Custom command') {
    await this.settingsReady
    const custom = this.commandHandler.customCommands
    return response === null
      ? custom.delete(id, name)
      : custom.create(id, name, description, response)
  }
  async configure(id, name, patch) {
    await this.settingsReady
    return this.commandHandler.configure(id, name, patch)
  }
}
module.exports = Main
