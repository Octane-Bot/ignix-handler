const path = require('path')

const getAllFiles = require('../util/get-all-files')
const Command = require('./Command')
const SlashCommands = require('./SlashCommands')
const { cooldownTypes } = require('../util/Cooldowns')
const ChannelCommands = require('./ChannelCommands')
const CustomCommands = require('./CustomCommands')
const DisabledCommands = require('./DisabledCommands')
const PrefixHandler = require('./PrefixHandler')

const { PermissionFlagsBits } = require('discord.js')
const validName = (name) =>
  typeof name === 'string' && /^[a-z0-9_-]{1,32}$/.test(name)
function check(ok, detail) {
  if (!ok) throw Error('Invalid ' + detail)
}
function permissionName(value) {
  if (typeof value === 'string' && Object.hasOwn(PermissionFlagsBits, value))
    return value
  const name = Object.keys(PermissionFlagsBits).find(
    (key) => PermissionFlagsBits[key] === value,
  )
  if (!name) throw Error('Invalid Discord permission')
  return name
}

class CommandHandler {
  commands = new Map()
  lookup = new Map()

  constructor(instance, commandsDir, client) {
    this.instance = instance
    this.client = client
    this.config = instance.config
    this.store = instance.store
    this.onError = instance.onError
    this.prefixHandler = new PrefixHandler(instance)
    this.channelCommands = new ChannelCommands(instance)
    this.disabledCommands = new DisabledCommands(instance)
    this.customCommands = new CustomCommands(this)
    this.slashCommands = new SlashCommands(client)
    this.syntax = this.getValidations(
      path.join(__dirname, 'validations', 'syntax'),
    )
    // Run access checks before returning command syntax to the caller.
    this.checks = [
      'guild-only',
      'test-only',
      'owner-only',
      'disabled-commands',
      'channel-command',
      'has-roles',
      'has-permissions',
      'argument-count',
    ].map((name) => require('./validations/runtime/' + name))
    this.runtime = this.getValidations(instance.validations.runtime)
    this.validations = this.getValidations(this.config.validationsDir)
    if (commandsDir) this.readFiles(commandsDir)
  }

  readFiles(dir) {
    for (const file of getAllFiles(dir)) this.register(file, false)
    const defaults =
      this.config.defaultCommands ?? this.instance.testServers.length > 0
    if (defaults)
      for (const file of getAllFiles(path.join(__dirname, 'commands')))
        this.register(file, true)
  }

  register(file, admin) {
    const raw = require(file)
    const name = raw.name ?? path.parse(file).name.toLowerCase()
    if (
      raw.delete ||
      (admin &&
        (this.instance.disabledDefaultCommands.includes(name) ||
          this.lookup.has(name)))
    )
      return
    const c = new Command(this.instance, name, {
      aliases: [],
      options: [],
      ...raw,
      admin,
    })
    if (admin) c.testOnly = this.config.adminTestOnly ?? true
    if (c.type) {
      check(['SLASH', 'LEGACY', 'BOTH'].includes(c.type), 'command type')
      c.slash = c.type === 'BOTH' ? 'both' : c.type === 'SLASH'
      c.reply ??= false
    }
    if (c.deferReply !== undefined) c.defer = !!c.deferReply
    if (c.permissions) c.permissions = c.permissions.map(permissionName)
    for (const field of ['roles', 'channels']) {
      if (field in c)
        check(
          Array.isArray(c[field]) &&
            c[field].every((id) => typeof id === 'string' && id),
          name + ' ' + field,
        )
    }
    for (const validate of this.syntax) validate(c)
    if (c.cooldowns)
      this.instance.cooldowns.verifyCooldown(
        c.cooldowns[cooldownTypes.find((key) => c.cooldowns[key])],
      )
    if (!raw.options && c.expectedArgs)
      c.options = this.slashCommands.createOptions(c)
    if (c.maxArgs === -1) delete c.maxArgs
    const { slash, options } = c
    const lookup = this.lookup
    check(Array.isArray(c.aliases) && Array.isArray(options), name + ' arrays')
    for (const key of [name, ...c.aliases]) {
      check(validName(key) && !lookup.has(key), 'or duplicate command ' + key)
      lookup.set(key, c)
    }
    check(
      [undefined, false, true, 'both'].includes(slash),
      name + ' slash mode',
    )
    for (const key of ['minArgs', 'maxArgs', 'cooldown']) {
      if (key in c)
        check(Number.isSafeInteger(c[key]) && c[key] >= 0, name + ' ' + key)
    }
    check((c.minArgs ?? 0) <= (c.maxArgs ?? Infinity), name + ' argument range')
    check(
      [undefined, 'member', 'guild', 'user', 'global'].includes(
        c.cooldownScope,
      ),
      name + ' scope',
    )
    if (slash) {
      const description = (s) =>
        typeof s === 'string' && s.trim() && s.length <= 100
      check(
        description(c.description) && options.length <= 25,
        name + ' description or options',
      )
      const names = new Set()
      let optional = false
      for (const o of options) {
        check(
          validName(o.name) &&
            !names.has(o.name) &&
            description(o.description) &&
            Number.isInteger(o.type) &&
            o.type >= 3 &&
            o.type <= 11 &&
            !(optional && o.required),
          name + ' option ' + o.name,
        )
        if (o.autocomplete)
          check(
            [3, 4, 10].includes(o.type) &&
              !o.choices &&
              typeof c.autocomplete === 'function',
            name + ' autocomplete',
          )
        names.add(o.name)
        if (!o.required) optional = true
      }
    }
    this.commands.set(name, c)
  }

  async initialize() {
    const plugins = this.getValidations(this.instance.validations.syntax)
    for (const command of this.commands.values()) {
      for (const validate of plugins) await validate(command)
      if (command.type) await command.init?.(this.client, this.instance)
      else
        await command.init?.({
          handler: this.instance,
          client: this.client,
          command,
        })
    }
  }

  getValidations(folder) {
    return getAllFiles(folder).map((file) => require(file))
  }

  targets(id) {
    return [...this.commands.values()]
      .filter((c) => !c.admin)
      .map((c) => c.name)
      .concat(this.customCommands.names(id))
  }
  target(id, name) {
    const c =
      this.lookup.get(name.toLowerCase()) ||
      this.customCommands.get(id, name.toLowerCase())
    if (!c?.admin) return c
  }
  async configure(id, name, patch) {
    check(id && validName(name), 'guild or command')
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'enabled') check(typeof value === 'boolean', key)
      else
        check(
          ['roles', 'channels', 'permissions'].includes(key) &&
            Array.isArray(value) &&
            value.every(
              (v) =>
                typeof v === 'string' &&
                v.length &&
                (key !== 'permissions' ||
                  Object.hasOwn(PermissionFlagsBits, v)),
            ),
          key,
        )
    }
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'enabled') {
        if (value) await this.disabledCommands.enable(id, name)
        else await this.disabledCommands.disable(id, name)
      } else
        await this.store.update(key + ':' + id + '-' + name, () => ({
          [key]: value,
        }))
    }
  }
  async toggle(id, name, key, value) {
    const storageKey = key + ':' + id + '-' + name
    const initial =
      key === 'permissions' ? [] : this.commands.get(name)?.[key] || []
    if (!value) return this.store.get(storageKey)?.[key] ?? initial
    const result = await this.store.update(storageKey, (old) => {
      const list = old?.[key] ?? initial
      return {
        [key]: list.includes(value)
          ? list.filter((item) => item !== value)
          : [...list, value],
      }
    })
    return result[key]
  }

  async cooldown(ctx) {
    const { command: c, user, guildId } = ctx
    const timers = this.instance.cooldowns
    const cooldownType = c.cooldowns
      ? cooldownTypes.find((key) => c.cooldowns[key])
      : { guild: 'perGuild', global: 'global', member: 'perUserPerGuild' }[
          c.cooldownScope
        ] || 'perUser'
    const duration = c.cooldowns?.[cooldownType] ?? (c.cooldown || 0) / 1000
    const usage = {
      cooldownType,
      userId: user.id,
      guildId,
      actionId: 'command_' + c.name,
      duration,
      persistent: c.persistent ?? (c.cooldowns ? undefined : false),
      secondsOnly: true,
      errorMessage:
        c.cooldowns?.errorMessage ||
        this.config.cooldownConfig?.errorMessage ||
        'Try again in {TIME}.',
    }
    if (!guildId && ['perGuild', 'perUserPerGuild'].includes(cooldownType))
      return 'This command requires a server.'
    ctx.cancelCooldown = () => timers.cancelCooldown(usage)
    ctx.updateCooldown = (date) => timers.updateCooldown(usage, date)
    ctx.setCooldown = (ms) => {
      check(Number.isSafeInteger(ms) && ms >= 0, 'cooldown')
      return ms
        ? ctx.updateCooldown(new Date(Date.now() + ms))
        : ctx.cancelCooldown()
    }
    const result = timers.canRunAction(usage)
    if (typeof result === 'string') return result
    if (duration) await timers.start(usage)
  }

  async run(input, slash = false) {
    const user = slash ? input.user : input.author
    if (!user || user.bot || input.webhookId) return
    const guildId = input.guildId ?? input.guild?.id
    const auto = slash && input.isAutocomplete?.()
    const prefix = this.prefixHandler.get(guildId)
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
    if (!c && guildId) c = this.customCommands.get(guildId, name)
    if (!c || (slash ? !c.slash : c.slash === true)) {
      if (auto) return input.respond([])
      return
    }
    return this.runCommand(
      c,
      args,
      slash ? null : input,
      slash ? input : null,
      true,
    )
  }

  async runCommand(c, args, message, interaction, sendResponse = false) {
    const slash = !!interaction
    if (!c || (slash ? !c.slash : c.slash === true)) return
    const input = interaction || message
    const user = slash ? input.user : input.author
    if (!user || user.bot || input.webhookId) return
    const guildId = input.guildId ?? input.guild?.id
    const prefix = this.prefixHandler.get(guildId)
    const auto = slash && input.isAutocomplete?.()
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
      instance: this.instance,
      guild: input.guild ?? (guildId ? { id: guildId } : undefined),
      input,
      auto,
      channel: input.channel,
      member: input.member,
      text: args.join(' '),
      handler: this.instance,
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
      const key = ':' + guildId + '-' + c.name
      ctx.policy = {
        channels: this.store.get('channels' + key)?.channels ?? c.channels,
        roles: this.store.get('roles' + key)?.roles ?? c.roles,
        permissions: [
          ...new Set([
            ...(c.permissions || []),
            ...(this.store.get('permissions' + key)?.permissions || []),
          ]),
        ],
      }
      for (const check of this.checks) {
        const result = await check(c, ctx, prefix)
        if (result !== true)
          return deny(
            typeof result === 'string'
              ? result
              : 'This command is unavailable here or you lack access.',
          )
      }
      if (sendResponse && !auto && slash && c.defer)
        await input.deferReply(
          c.deferReply === 'ephemeral' ? { flags: 64 } : {},
        )
      if (!slash && c.deferReply) await input.channel.sendTyping()
      if (!auto)
        for (const validate of this.runtime) {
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
      const wait = await this.cooldown(ctx)
      if (wait) return sendResponse ? deny(wait) : wait
      const result = await c.callback(ctx)
      if (!sendResponse) return result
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
