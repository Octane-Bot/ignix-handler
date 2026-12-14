module.exports = (command, usage) =>
  !usage.policy.permissions.length ||
  !!(
    usage.input.memberPermissions ??
    usage.member?.permissionsIn?.(usage.channel) ??
    usage.member?.permissions
  )?.has(usage.policy.permissions)
