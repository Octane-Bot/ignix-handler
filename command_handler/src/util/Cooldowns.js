const { check } = require('../command-handler/Command')
module.exports = async function cooldown(ctx) {
  const { command: c, handler, guildId, user } = ctx
  const scope =
    c.cooldownScope === 'global'
      ? '*'
      : c.cooldownScope === 'member'
        ? user.id + ':' + guildId
        : c.cooldownScope === 'guild'
          ? guildId || user.id
          : user.id
  const key = 'cooldown:' + c.name + ':' + scope
  const timers = c.persistent ? handler.store : handler.timers
  ctx.setCooldown = (ms) => {
    check(Number.isSafeInteger(ms) && ms >= 0, 'cooldown')
    return timers.update(key, () => (ms ? Date.now() + ms : null))
  }
  ctx.cancelCooldown = () => ctx.setCooldown(0)
  ctx.updateCooldown = (date) =>
    ctx.setCooldown(Math.max(0, date.getTime() - Date.now()))
  const settings = handler.config.cooldownConfig || {}
  const bypass = settings.botOwnersBypass && handler.botOwners.includes(user.id)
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
    return (
      c.cooldowns?.errorMessage ||
      settings.errorMessage ||
      'Try again in {TIME}.'
    ).replaceAll('{TIME}', Math.ceil(remaining / 1000) + 's')
}
