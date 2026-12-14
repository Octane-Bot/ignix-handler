const CommandHandler = require('./CommandHandler')

module.exports = class Main extends CommandHandler {
  constructor(options = {}) {
    super(options.commandsDir, options.client, options)
  }
}
