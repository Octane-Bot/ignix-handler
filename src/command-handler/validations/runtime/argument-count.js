module.exports = (command, usage, prefix) => {
  const {
    minArgs = 0,
    maxArgs = -1,
    correctSyntax,
    syntaxError,
    expectedArgs = '',
    usage: hint,
  } = command.commandObject
  const count = usage.args.length
  if (!usage.auto && (count < minArgs || (maxArgs !== -1 && count > maxArgs)))
    return (correctSyntax || syntaxError || hint || 'Invalid argument count.')
      .replaceAll('{PREFIX}', () => prefix)
      .replaceAll('{ARGS}', () => expectedArgs)
  return true
}
