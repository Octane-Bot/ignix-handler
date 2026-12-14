module.exports = (command, usage) =>
  !usage.policy.roles?.length ||
  usage.policy.roles.some((id) => usage.member?.roles?.cache?.has(id))
