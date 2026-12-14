const path = require('path')

const getAllFiles = require('../util/get-all-files')

class EventHandler {
  // <eventName, array of [function, dynamic validation functions]>
  _eventCallbacks = new Map()

  constructor(instance, events, client) {
    this._instance = instance
    this._eventsDir = events?.dir
    this._client = client

    this._events = events

    this._builtInEvents = {
      interactionCreate: {
        isButton: (interaction) => interaction.isButton?.(),
        isCommand: (interaction) =>
          interaction.isChatInputCommand?.() || interaction.isAutocomplete?.(),
      },
      messageCreate: {
        isHuman: (message) => !message.author.bot,
      },
    }

    this.readFiles()
    this.registerEvents()
  }

  readFiles() {
    const defaultEvents = getAllFiles(path.join(__dirname, 'events'), true)
    const folders = this._eventsDir ? getAllFiles(this._eventsDir, true) : []

    for (const folderPath of [...defaultEvents, ...folders]) {
      const event = path.basename(folderPath)
      const files = getAllFiles(folderPath)

      const functions = this._eventCallbacks.get(event) || []

      for (const file of files) {
        const func = require(file)
        const methodName = path.basename(path.dirname(file))
        const check =
          this._events[event]?.[methodName] ||
          this._builtInEvents[event]?.[methodName]
        if (path.dirname(file) !== folderPath && typeof check !== 'function')
          throw Error('Unknown event filter ' + methodName)
        functions.push([func, check])
      }
      this._eventCallbacks.set(event, functions)
    }
  }

  registerEvents() {
    const instance = this._instance

    for (const eventName of this._eventCallbacks.keys()) {
      const functions = this._eventCallbacks.get(eventName)

      for (const [func, check] of functions) {
        instance.listen(eventName, async (...args) => {
          if (!check || (await check(...args))) return func(...args, instance)
        })
      }
    }
    for (const file of getAllFiles(instance.config.eventsDir)) {
      const fn = require(file)
      instance.listen(path.parse(file).name, (...args) =>
        fn(...args, { client: this._client, handler: instance }),
      )
    }
  }
}
module.exports = EventHandler
