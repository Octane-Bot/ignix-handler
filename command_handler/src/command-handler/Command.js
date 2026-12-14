const path = require('node:path')
const files = require('../util/get-all-files')
const modules = (dir) =>
  dir
    ? files(path.resolve(dir))
        .filter((file) => /\.c?js$/.test(file))
        .sort()
        .map((file) => [path.parse(file).name, require(file), file])
    : []

function check(ok, detail) {
  if (!ok) throw new Error('Invalid ' + detail)
}
const validName = (name) =>
  typeof name === 'string' && /^[a-z0-9_-]{1,32}$/.test(name)
function rules(config) {
  for (const key of ['permissions', 'roles', 'channels']) {
    if (key in config)
      check(
        Array.isArray(config[key]) &&
          config[key].every((id) => typeof id === 'string' && id.length),
        key,
      )
  }
  if ('enabled' in config) check(typeof config.enabled === 'boolean', 'enabled')
  return config
}

function load(dir, commands, lookup, config) {
  for (const [file, raw] of modules(dir)) {
    const c = rules({
      name: file.toLowerCase(),
      aliases: [],
      options: [],
      ...require('./validations/syntax/normalize').normalize(raw, config),
    })
    const { name, slash, options } = c
    check(typeof c.callback === 'function', name + ' callback')
    check(Array.isArray(c.aliases) && Array.isArray(options), name + ' arrays')
    for (const key of [name, ...c.aliases]) {
      check(validName(key) && !lookup.has(key), 'or duplicate command ' + key)
      lookup.set(key, c)
    }
    check(
      [undefined, false, true, 'both'].includes(slash),
      name + ' slash mode',
    )
    for (const key of ['minArgs', 'maxArgs', 'cooldown']) {
      if (key in c)
        check(Number.isSafeInteger(c[key]) && c[key] >= 0, name + ' ' + key)
    }
    check((c.minArgs ?? 0) <= (c.maxArgs ?? Infinity), name + ' argument range')
    check(
      [undefined, 'member', 'guild', 'user', 'global'].includes(
        c.cooldownScope,
      ),
      name + ' scope',
    )
    if (slash) {
      const description = (s) =>
        typeof s === 'string' && s.trim() && s.length <= 100
      check(
        description(c.description) && options.length <= 25,
        name + ' description or options',
      )
      const names = new Set()
      let optional = false
      for (const o of options) {
        check(
          validName(o.name) &&
            !names.has(o.name) &&
            description(o.description) &&
            Number.isInteger(o.type) &&
            o.type >= 3 &&
            o.type <= 11 &&
            !(optional && o.required),
          name + ' option ' + o.name,
        )
        if (o.autocomplete)
          check(
            [3, 4, 10].includes(o.type) &&
              !o.choices &&
              typeof c.autocomplete === 'function',
            name + ' autocomplete',
          )
        names.add(o.name)
        if (!o.required) optional = true
      }
    }
    commands.set(name, c)
  }
}

module.exports = { modules, load, rules, validName, check }
