module.exports = (command, usage) =>
  !usage.policy.channels?.length ||
  usage.policy.channels.includes(usage.channel?.id ?? usage.input.channelId)
