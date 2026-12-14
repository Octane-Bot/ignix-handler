const getAllFiles = require('./get-all-files')

class FeatureHandler {
  constructor(instance, featuresDir, client) {
    this.ready = this.readFiles(instance, featuresDir, client)
  }

  async readFiles(instance, featuresDir, client) {
    const files = getAllFiles(featuresDir)

    for (const file of files) {
      const func = require(file)
      if (func instanceof Function) {
        const stop = await func(instance, client)
        if (typeof stop === 'function') instance.cleanup.push(stop)
      }
    }
  }
}

module.exports = FeatureHandler
