module.exports = (command) => {
  const { commandObject, commandName } = command

  if (typeof commandObject.callback !== 'function') {
    throw new Error(
      `Command "${commandName}" does not have a callback function.`,
    )
  }
}
