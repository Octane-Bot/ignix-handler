const fs = require('node:fs/promises')
// Values are JSON-compatible. A namespace isolates bots sharing a database.
module.exports = class Store {
  data = new Map()
  pending = Promise.resolve()

  async open(uri, namespace = 'default', stateFile) {
    if (stateFile && uri) throw Error('Choose stateFile or mongoUri')
    if (stateFile) {
      this.file = stateFile
      try {
        this.data = new Map(JSON.parse(await fs.readFile(stateFile, 'utf8')))
      } catch (err) {
        if (err.code !== 'ENOENT') throw err
      }
    }
    if (!uri) return
    this.connection = require('mongoose').createConnection(uri)
    await this.connection.asPromise()
    this.collection = this.connection.db.collection('ignix_settings')
    this.namespace = namespace
    for await (const row of this.collection.find({ namespace })) {
      this.data.set(row.key, row.value)
    }
  }

  get(key) {
    return structuredClone(this.data.get(key))
  }

  update(key, change) {
    const result = this.pending.then(async () => {
      const value = structuredClone(change(this.get(key)))
      if (this.file) {
        const next = new Map(this.data)
        if (value == null) next.delete(key)
        else next.set(key, value)
        await fs.writeFile(this.file + '.tmp', JSON.stringify([...next]), {
          mode: 0o600,
        })
        await fs.rename(this.file + '.tmp', this.file)
      }
      if (this.collection) {
        const filter = { _id: JSON.stringify([this.namespace, key]) }
        if (value == null) await this.collection.deleteOne(filter)
        else
          await this.collection.replaceOne(
            filter,
            {
              namespace: this.namespace,
              key,
              value,
            },
            { upsert: true },
          )
      }
      if (value == null) this.data.delete(key)
      else this.data.set(key, value)
      return structuredClone(value)
    })
    this.pending = result.catch(() => {})
    return result
  }

  async close() {
    await this.pending
    await this.connection?.close()
  }
}
