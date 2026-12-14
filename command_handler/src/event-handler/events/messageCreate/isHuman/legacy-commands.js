module.exports = (message, handler) => {
  if (!message.author?.bot) return handler.run(message)
}
