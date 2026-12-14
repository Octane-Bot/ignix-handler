class Command {
  constructor(instance, commandName, commandObject) {
    Object.assign(this, commandObject)
    this.name = commandName.toLowerCase()
    Object.defineProperty(this, 'instance', { value: instance })
  }
  get commandName() {
    return this.name
  }
  get commandObject() {
    return this
  }
}
module.exports = Command
