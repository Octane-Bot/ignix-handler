module.exports = async function sync(handler) {
  const { client, config, store } = handler
  const scopes = new Map([['global', []]])
  for (const id of config.testServers || []) scopes.set(id, [])
  for (const c of handler.commands.values()) {
    if (!c.slash) continue
    const spec = {
      name: c.name,
      description: c.description,
      options: c.options,
    }
    if (!c.testOnly) scopes.get('global').push(spec)
    else for (const [id, list] of scopes) if (id !== 'global') list.push(spec)
  }
  for (const key of store.data.keys()) {
    if (
      !key.startsWith('custom:') &&
      !key.startsWith('slash:' + client.application.id + ':')
    )
      continue
    const id = key.split(':')[key.startsWith('custom:') ? 1 : 2]
    if (!scopes.has(id)) scopes.set(id, [])
    if (key.startsWith('custom:')) {
      const name = key.split(':')[2]
      if (!handler.lookup.has(name))
        scopes.get(id).push({
          name,
          options: [],
          description:
            store.get('description:' + id + ':' + name) || 'Custom command',
        })
    }
  }
  for (const [id, specs] of scopes) {
    const key = 'slash:' + client.application.id + ':' + id
    const owned = store.get(key) || []
    if (!owned.length && !specs.length) continue
    const manager =
      id === 'global'
        ? client.application.commands
        : (await client.guilds.fetch(id)).commands
    const remote = await manager.fetch()
    const keep = new Set()
    for (const spec of specs) {
      const current = [...remote.values()].find(
        (r) => r.type === 1 && r.name === spec.name,
      )
      if (current && !owned.includes(current.id) && !config.adoptExisting) {
        throw Error(
          'Existing slash command requires adoptExisting: ' + spec.name,
        )
      }
      const result = !current
        ? await manager.create(spec)
        : current.equals?.(spec)
          ? current
          : await manager.edit(current.id, spec)
      keep.add(result.id)
      if (!owned.includes(result.id)) {
        owned.push(result.id)
        await store.update(key, () => owned)
      }
    }
    for (const old of owned)
      if (!keep.has(old) && remote.has(old)) await manager.delete(old)
    await store.update(key, () => (keep.size ? [...keep] : null))
  }
}
