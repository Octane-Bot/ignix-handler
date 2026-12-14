module.exports = function validate(ctx, input, auto) {
  const { command: c, handler, guildId, user, args, prefix } = ctx
  const policy = {
    ...c,
    ...handler.store.get('rules:' + guildId + ':' + c.name),
  }
  policy.permissions = [
    ...new Set([...(c.permissions || []), ...(policy.permissions || [])]),
  ]
  if (
    policy.enabled === false ||
    (c.testOnly && !handler.config.testServers?.includes(guildId)) ||
    (c.guildOnly && !guildId) ||
    (c.ownerOnly && !handler.config.owners?.includes(user.id)) ||
    (policy.channels?.length && !policy.channels.includes(input.channelId)) ||
    (policy.roles?.length &&
      !policy.roles.some((id) => input.member?.roles?.cache?.has(id))) ||
    (policy.permissions?.length &&
      !(
        input.memberPermissions ?? input.member?.permissionsIn?.(input.channel)
      )?.has(policy.permissions))
  ) {
    return 'This command is unavailable here or you lack access.'
  }
  if (
    !auto &&
    (args.length < (c.minArgs ?? 0) || args.length > (c.maxArgs ?? Infinity))
  ) {
    return (
      c.correctSyntax
        ?.replaceAll('{PREFIX}', () => prefix)
        .replaceAll('{ARGS}', () => c.expectedArgs || '') ||
      c.usage ||
      'Invalid argument count.'
    )
  }
}
