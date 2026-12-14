const Store = require('./Store')
const { modules, load, sync, rules, validName, check } = require('./commands')

class CommandHandler {
  commands = new Map()
  lookup = new Map()
  store = new Store()
  timers = new Store()
  cleanup = []
  validations = []

  constructor(commandsDir, client, config = {}) {
    if (!client) throw Error('A client is required.')
    Object.assign(this, { client, commandsDir, config })
    this.onError = config.onError || console.error
    this.config = config = {
      owners: config.botOwners || [],
      testServers: [],
      disabledDefaultCommands: [],
      ...config,
    }
    this.botOwners = config.owners
    this.testServers = config.testServers
    this.handler = this
    this.commandHandler = this
    this.prefixHandler = {
      get: (id) => this.store.get('prefix:' + id) ?? config.prefix ?? '!',
    }
    load(commandsDir, this.commands, this.lookup, config)
    if (
      commandsDir &&
      (config.defaultCommands ??
        Boolean(
          config.testServers.length &&
          (config.disabledDefaultCommands.length ||
            [...this.commands.values()].some((c) => c.type)),
        ))
    )
      require('./admin').install(this)
    for (const c of this.commands.values()) {
      if (c.ownerOnly && !this.botOwners.length)
        throw Error('Missing botOwners for ' + c.name)
      if (c.testOnly && !this.testServers.length)
        throw Error('Missing testServers for ' + c.name)
      Object.defineProperties(c, {
        commandObject: { value: c },
        commandName: { value: c.name },
        instance: { value: this },
      })
    }
    this.ready = this.initialize()
    this.ready.catch(this.onError)
    this.listen('messageCreate', (m) => this.run(m))
    this.listen('interactionCreate', (i) => {
      if (i.isChatInputCommand?.() || i.isAutocomplete?.())
        return this.run(i, true)
    })
    if (config.syncSlash && commandsDir) {
      if (client.isReady?.()) this.syncSlash().catch(this.onError)
      else this.listen('clientReady', () => this.syncSlash())
    }
  }

  listen(event, fn) {
    const listener = (...args) =>
      this.ready.then(() => fn(...args)).catch(this.onError)
    this.client.on(event, listener)
    this.cleanup.push(() => this.client.off(event, listener))
  }

  async initialize() {
    const { config, client } = this
    await this.store.open(config.mongoUri, config.namespace, config.stateFile)
    const context = { client, handler: this }
    for (const [, validate] of modules(config.validationsDir)) {
      check(typeof validate === 'function', 'validation plugin')
      this.validations.push(validate)
    }
    const syntax = modules(config.validations?.syntax)
    this.runtime = modules(config.validations?.runtime)
    for (const c of this.commands.values()) {
      for (const [, validate] of syntax) await validate(c)
      if (c.type) await c.init?.(client, this)
      else await c.init?.({ ...context, command: c })
    }
    require('./tutorial').events(this, modules)
    for (const [, start] of modules(config.featuresDir)) {
      const stop = await start(this, client)
      if (typeof stop === 'function') this.cleanup.push(stop)
    }
    for (const [name, listener] of modules(config.eventsDir)) {
      this.listen(name, (...args) => listener(...args, context))
    }
  }

  async close() {
    await this.ready.catch(() => {})
    try {
      for (const stop of this.cleanup.splice(0).reverse()) await stop()
    } finally {
      await this.store.close()
    }
  }

  async syncSlash() {
    await this.ready
    check(
      this.commandsDir && this.client.application?.commands,
      'client or commands directory',
    )
    this.syncing = (this.syncing || Promise.resolve())
      .catch(() => {})
      .then(() => sync(this))
    return this.syncing
  }

  async setPrefix(id, prefix) {
    await this.ready
    check(
      id && typeof prefix === 'string' && /^\S{1,32}$/.test(prefix),
      'prefix',
    )
    return this.store.update('prefix:' + id, () => prefix)
  }

  async configure(id, name, patch) {
    await this.ready
    check(
      id &&
        validName(name) &&
        Object.keys(patch).every((k) =>
          ['roles', 'channels', 'permissions', 'enabled'].includes(k),
        ),
      'command settings',
    )
    return this.store.update('rules:' + id + ':' + name, (old) =>
      rules({ ...old, ...patch }),
    )
  }

  customNames(id) {
    const prefix = 'custom:' + id + ':'
    return [...this.store.data.keys()]
      .filter((k) => k.startsWith(prefix))
      .map((k) => k.slice(prefix.length))
  }

  async setCustom(id, name, response, description = 'Custom command') {
    await this.ready
    check(
      id &&
        validName(name) &&
        !this.lookup.has(name) &&
        (response === null ||
          (typeof response === 'string' &&
            response.trim() &&
            response.length <= 2000)),
      'custom command',
    )
    check(
      typeof description === 'string' &&
        description.trim() &&
        description.length <= 100,
      'description',
    )
    await this.store.update('description:' + id + ':' + name, () =>
      response === null ? null : description,
    )
    await this.store.update('custom:' + id + ':' + name, () => response)
    if (this.config.syncSlash && this.client.isReady?.()) await this.syncSlash()
    return response
  }

  async run(input, slash = false) {
    await this.ready
    const user = slash ? input.user : input.author
    if (!user || user.bot || input.webhookId) return
    const guildId = input.guildId ?? input.guild?.id
    const auto = slash && input.isAutocomplete?.()
    const prefix =
      this.store.get('prefix:' + guildId) ?? this.config.prefix ?? '!'
    let name, args
    if (slash) {
      name = input.commandName
      args = input.options.data.map((o) => o.value)
    } else {
      if (!input.content?.startsWith(prefix)) return
      args = input.content.slice(prefix.length).trim().split(/\s+/)
      name = args.shift().toLowerCase()
    }
    let c = slash ? this.commands.get(name) : this.lookup.get(name)
    if (!c && guildId) {
      const content = this.store.get('custom:' + guildId + ':' + name)
      if (content)
        c = {
          name,
          slash: 'both',
          callback: () => ({ content, allowedMentions: { parse: [] } }),
        }
    }
    if (!c || (slash ? !c.slash : c.slash === true)) {
      if (auto) return input.respond([])
      return
    }
    const reply = async (data) => {
      if (!slash)
        return c.reply === false ? input.channel.send(data) : input.reply(data)
      if (input.replied) return input.followUp(data)
      if (input.deferred) return input.editReply(data)
      return input.reply(data)
    }
    const deny = (reason) => (auto ? input.respond([]) : reply(reason))
    if (slash && c.type) args = args.map(String)
    const ctx = {
      instance: this,
      guild: input.guild,
      channel: input.channel,
      member: input.member,
      text: args.join(' '),
      handler: this,
      client: this.client,
      command: c,
      guildId,
      user,
      message: slash ? undefined : input,
      interaction: slash ? input : undefined,
      args,
      prefix,
      reply,
    }
    try {
      const policy = {
        ...c,
        ...this.store.get('rules:' + guildId + ':' + c.name),
      }
      policy.permissions = [
        ...new Set([...(c.permissions || []), ...(policy.permissions || [])]),
      ]
      if (
        policy.enabled === false ||
        (c.testOnly && !this.config.testServers?.includes(guildId)) ||
        (c.guildOnly && !guildId) ||
        (c.ownerOnly && !this.config.owners?.includes(user.id)) ||
        (policy.channels?.length &&
          !policy.channels.includes(input.channelId)) ||
        (policy.roles?.length &&
          !policy.roles.some((id) => input.member?.roles?.cache?.has(id))) ||
        (policy.permissions?.length &&
          !(
            input.memberPermissions ??
            input.member?.permissionsIn?.(input.channel)
          )?.has(policy.permissions))
      ) {
        return deny('This command is unavailable here or you lack access.')
      }
      if (
        !auto &&
        (args.length < (c.minArgs ?? 0) ||
          args.length > (c.maxArgs ?? Infinity))
      ) {
        return deny(
          c.correctSyntax
            ?.replaceAll('{PREFIX}', () => prefix)
            .replaceAll('{ARGS}', () => c.expectedArgs || '') ||
            c.usage ||
            'Invalid argument count.',
        )
      }
      if (!auto && slash && c.defer)
        await input.deferReply(
          c.deferReply === 'ephemeral' ? { flags: 64 } : {},
        )
      if (!slash && c.deferReply) await input.channel.sendTyping()
      if (!auto)
        for (const [, validate] of this.runtime) {
          if (!(await validate(c, ctx, prefix))) return
        }
      for (const validate of [...this.validations, c.validate]) {
        if (!validate) continue
        const reason = await validate(ctx)
        if (reason === false || typeof reason === 'string')
          return deny(reason || 'Invalid command.')
      }
      if (auto) {
        if (!c.autocomplete) return input.respond([])
        if (!c.type)
          return await input.respond((await c.autocomplete(ctx)).slice(0, 25))
        const focused = input.options.getFocused(true)
        const choices = await c.autocomplete(input, c, focused.name)
        return await input.respond(
          choices
            .filter((v) =>
              v.toLowerCase().startsWith(String(focused.value).toLowerCase()),
            )
            .slice(0, 25)
            .map((value) => ({ name: value, value })),
        )
      }
      const scope =
        c.cooldownScope === 'global'
          ? '*'
          : c.cooldownScope === 'member'
            ? user.id + ':' + guildId
            : c.cooldownScope === 'guild'
              ? guildId || user.id
              : user.id
      const key = 'cooldown:' + c.name + ':' + scope
      const timers = c.persistent ? this.store : this.timers
      ctx.setCooldown = (ms) => {
        check(Number.isSafeInteger(ms) && ms >= 0, 'cooldown')
        return timers.update(key, () => (ms ? Date.now() + ms : null))
      }
      ctx.cancelCooldown = () => ctx.setCooldown(0)
      ctx.updateCooldown = (date) =>
        ctx.setCooldown(Math.max(0, date.getTime() - Date.now()))
      const settings = this.config.cooldownConfig || {}
      const bypass =
        settings.botOwnersBypass && this.botOwners.includes(user.id)
      let remaining = 0
      if (!bypass && (c.cooldown || timers.get(key)))
        await timers.update(key, (expires) => {
          const now = Date.now()
          if (expires > now) {
            remaining = expires - now
            return expires
          }
          return c.cooldown ? now + c.cooldown : null
        })
      if (remaining)
        return deny(
          (
            c.cooldowns?.errorMessage ||
            settings.errorMessage ||
            'Try again in {TIME}.'
          ).replaceAll('{TIME}', Math.ceil(remaining / 1000) + 's'),
        )
      const result = await c.callback(ctx)
      if (
        typeof result === 'string' ||
        (result &&
          !result.id &&
          ['content', 'embeds', 'files', 'components'].some((k) =>
            Object.hasOwn(result, k),
          ))
      ) {
        await reply(result)
      }
    } catch (error) {
      this.onError(error)
      if (!input.replied && !input.responded) await deny('Command failed.')
    }
  }
}
module.exports = CommandHandler
