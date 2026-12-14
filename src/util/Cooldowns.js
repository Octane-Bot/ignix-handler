const cooldownDurations = {
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 60 * 60 * 24,
}

const cooldownTypes = ['perUser', 'perUserPerGuild', 'perGuild', 'global']

class Cooldowns {
  // perUser:
  // <`${userId}-${actionId}`: expires>
  // perUsePerGuild:
  // <`${userId}-${guildId}-${actionId}`: expires>
  // perGuild:
  // <`${guildId}-${actionId}`: expires>
  // global:
  // <action: expires>
  _cooldowns = new Map()

  constructor({
    instance,
    errorMessage = 'Please wait {TIME} before doing that again.',
    botOwnersBypass = false,
    dbRequired = 300, // 5 minutes
  }) {
    this._instance = instance
    this._errorMessage = errorMessage
    this._botOwnersBypass = botOwnersBypass
    this._dbRequired = dbRequired
  }

  async loadCooldowns() {
    const { store } = this._instance
    for (const [key, row] of store.data) {
      if (key.startsWith('cooldown:') && new Date(row.expires) > new Date())
        this._cooldowns.set(key.slice(9), new Date(row.expires))
    }
  }

  getKeyFromCooldownUsage(cooldownUsage) {
    const { cooldownType, userId, actionId, guildId } = cooldownUsage

    return this.getKey(cooldownType, userId, actionId, guildId)
  }

  async cancelCooldown(cooldownUsage) {
    const key = this.getKeyFromCooldownUsage(cooldownUsage)

    this._cooldowns.delete(key)

    await this._instance.store.update('cooldown:' + key, () => null)
  }

  async updateCooldown(cooldownUsage, expires) {
    const key = this.getKeyFromCooldownUsage(cooldownUsage)

    if (!Number.isFinite(expires.getTime())) throw Error('Invalid expiration')
    this._cooldowns.set(key, expires)
    const persist =
      cooldownUsage.persistent ??
      (expires.getTime() - Date.now()) / 1000 >= this._dbRequired
    if (persist || this._instance.store.data.has('cooldown:' + key))
      await this._instance.store.update('cooldown:' + key, () =>
        persist ? { expires } : null,
      )
  }

  verifyCooldown(duration) {
    if (typeof duration === 'number') {
      if (!Number.isFinite(duration) || duration <= 0)
        throw Error('Invalid cooldown duration')
      return duration
    }

    const split = String(duration)
      .replace(/(\d)([smhd])$/i, '$1 $2')
      .trim()
      .split(/\s+/)

    if (split.length !== 2) {
      throw new Error(
        `Duration "${duration}" is an invalid duration. Please use "10 m", "15 s" etc.`,
      )
    }

    const quantity = +split[0]
    const type = split[1].toLowerCase()

    if (!cooldownDurations[type]) {
      throw new Error(
        `Unknown duration type "${type}". Please use one of the following: ${Object.keys(
          cooldownDurations,
        )}`,
      )
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(
        `Invalid quantity of "${quantity}". Please use a value greater than 0.`,
      )
    }

    return quantity * cooldownDurations[type]
  }

  getKey(cooldownType, userId, actionId, guildId) {
    const isPerUser = cooldownType === cooldownTypes[0]
    const isPerUserPerGuild = cooldownType === cooldownTypes[1]
    const isPerGuild = cooldownType === cooldownTypes[2]
    const isGlobal = cooldownType === cooldownTypes[3]

    if ((isPerUserPerGuild || isPerGuild) && !guildId) {
      throw new Error(
        `Invalid cooldown type "${cooldownType}" used outside of a guild.`,
      )
    }

    if (isPerUser) {
      return `${userId}-${actionId}`
    }

    if (isPerUserPerGuild) {
      return `${userId}-${guildId}-${actionId}`
    }

    if (isPerGuild) {
      return `${guildId}-${actionId}`
    }

    if (isGlobal) {
      return actionId
    }
  }

  canBypass(userId) {
    return this._botOwnersBypass && this._instance.botOwners.includes(userId)
  }

  async start({
    cooldownType,
    userId,
    actionId,
    guildId = '',
    duration,
    persistent,
  }) {
    if (this.canBypass(userId)) {
      return
    }

    if (!cooldownTypes.includes(cooldownType)) {
      throw new Error(
        `Invalid cooldown type "${cooldownType}". Please use one of the following: ${cooldownTypes}`,
      )
    }

    const seconds = this.verifyCooldown(duration)

    await this.updateCooldown(
      {
        cooldownType,
        userId,
        actionId,
        guildId,
        persistent: persistent ?? seconds >= this._dbRequired,
      },
      new Date(Date.now() + seconds * 1000),
    )
  }

  canRunAction({
    cooldownType,
    userId,
    actionId,
    guildId = '',
    errorMessage = this._errorMessage,
    secondsOnly = false,
  }) {
    if (this.canBypass(userId)) {
      return true
    }

    const key = this.getKey(cooldownType, userId, actionId, guildId)
    const expires = this._cooldowns.get(key)

    if (!expires) {
      return true
    }

    const now = new Date()
    if (now >= expires) {
      this._cooldowns.delete(key)
      return true
    }

    const secondsDiff = Math.ceil((expires.getTime() - now.getTime()) / 1000)
    if (secondsOnly) return errorMessage.replace('{TIME}', secondsDiff + 's')
    const d = Math.floor(secondsDiff / (3600 * 24))
    const h = Math.floor((secondsDiff % (3600 * 24)) / 3600)
    const m = Math.floor((secondsDiff % 3600) / 60)
    const s = Math.floor(secondsDiff % 60)

    let time = ''
    if (d > 0) time += `${d}d `
    if (h > 0) time += `${h}h `
    if (m > 0) time += `${m}m `
    time += `${s}s`

    return errorMessage.replace('{TIME}', time)
  }
}

module.exports = Cooldowns
module.exports.cooldownTypes = cooldownTypes
