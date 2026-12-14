const test = require('node:test')
const assert = require('node:assert/strict')
const EventEmitter = require('node:events')
const Handler = require('..')
const fs = require('node:fs')
const path = require('node:path')

async function setup(t, extra = {}) {
  const client = new EventEmitter()
  const errors = []
  const h = new Handler({
    client,
    commandsDir: './examples/commands',
    onError: (e) => errors.push(e),
    ...extra,
  })
  await h.ready
  t.after(async () => {
    await h.close()
    assert.deepEqual(errors, [])
  })
  const user = { id: '1' }
  const msg = { guildId: 'g', author: user, content: '!p', reply: (x) => x }
  const slash = { ...msg, commandName: 'ping', user, options: { data: [] } }
  return { h, msg, slash, client }
}

test('legacy routing, concurrent cooldown and bot filtering', async (t) => {
  const { h, msg } = await setup(t)
  const results = await Promise.all([h.run(msg), h.run(msg)])
  assert.match(results[1], /Try again/)
  assert.equal(await h.run({ ...msg, author: { bot: true } }), undefined)
  await h.setCustom('g', 'hi', 'Hello')
  await h.setPrefix('g', '?')
  let response
  await h.run({ ...msg, content: '?HI', reply: (x) => (response = x) })
  assert.equal(response.content, 'Hello')
  await h.configure('g', 'hi', { enabled: false })
  assert.match(await h.run({ ...msg, content: '?hi' }), /unavailable/)
  await h.setCustom('g', 'hi', null)
  assert.equal(await h.run({ ...msg, content: '?hi' }), undefined)
})

test('permissions, arguments, guild prefix and channel limits', async (t) => {
  const { h, msg } = await setup(t)
  msg.content = '!prefix'
  assert.match(await h.run(msg), /unavailable/)
  msg.member = {
    permissionsIn: () => ({ has: (p) => p.includes('ManageGuild') }),
  }
  assert.match(await h.run(msg), /Supply/)
  msg.content += ' $'
  await h.run(msg)
  assert.equal(h.store.get('prefix:g'), '$')
  await h.configure('g', 'ping', { channels: ['a'] })
  assert.match(await h.run({ ...msg, content: '$p' }), /unavailable/)
})

test('deferred response, cooldown cancellation and autocomplete', async (t) => {
  const { h, slash } = await setup(t)
  const edits = []
  Object.assign(h.commands.get('ping'), {
    defer: true,
    autocomplete: () => [{ name: 'a', value: 'a' }],
    callback: async (ctx) => {
      await ctx.cancelCooldown()
      return 'done'
    },
  })
  slash.deferReply = () => (slash.deferred = true)
  slash.editReply = (x) => edits.push(x)
  await h.run(slash, true)
  await h.run(slash, true)
  assert.deepEqual(edits, ['done', 'done'])
  assert.equal(
    (
      await h.run(
        { ...slash, isAutocomplete: () => true, respond: (x) => x },
        true,
      )
    )[0].value,
    'a',
  )
})

test('sync creates, edits and removes only tracked commands', async (t) => {
  const { h, client } = await setup(t)
  const remote = new Map([['other', { name: 'other', type: 1 }]])
  const put = (id, data) => {
    const row = { ...data, id, type: 1 }
    remote.set(id, row)
    return row
  }
  client.application = {
    id: 'app',
    commands: {
      fetch: () => remote,
      create: (d) => put('owned', d),
      edit: put,
      delete: (id) => remote.delete(id),
    },
  }
  await h.syncSlash()
  assert.equal(remote.get('owned').name, 'ping')
  h.commands.get('ping').description = 'Updated'
  await h.syncSlash()
  assert.equal(remote.get('owned').description, 'Updated')
  h.commands.delete('ping')
  await h.syncSlash()
  assert.deepEqual([...remote.keys()], ['other'])
})

test('recursive discovery, validation and event lifecycle', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ignix-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  fs.writeFileSync(
    path.join(dir, 'check.js'),
    'module.exports = () => "Denied"',
  )
  const { h, client, msg } = await setup(t, { validationsDir: dir })
  assert.equal(await h.run(msg), 'Denied')
  await h.close()
  assert.equal(client.listenerCount('messageCreate'), 0)
  assert.throws(() => new Handler({ client, commandsDir: dir }), /callback/)
})

test('settings and persistent cooldown survive a restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ignix-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  const opts = { stateFile: path.join(dir, 'bot.json') }
  const first = await setup(t, opts)
  await first.h.setPrefix('g', '?')
  first.h.commands.get('ping').persistent = true
  await first.h.run({ ...first.msg, content: '?p' })
  await first.h.close()
  const second = await setup(t, opts)
  second.h.commands.get('ping').persistent = true
  assert.match(
    await second.h.run({ ...second.msg, content: '?ping' }),
    /Try again/,
  )
})

const tutorial = { commandsDir: 'demo/original', testServers: ['g'] }
test('unchanged tutorial add.js runs on both routes and generates options', async (t) => {
  const { h, msg, slash } = await setup(t, tutorial)
  assert.equal(h.commands.size, 8)
  assert.deepEqual(
    h.commands.get('add').options.map((o) => o.name),
    ['num-1', 'num-2'],
  )
  assert.equal(
    await h.run({ ...msg, channel: { send: (x) => x }, content: '!add' }),
    'Correct syntax: !add <num 1> <num 2>',
  )
  const out = []
  await h.run({
    ...msg,
    content: '!add 3 4',
    channel: { send: (data) => out.push(data) },
  })
  await h.run(
    {
      ...slash,
      commandName: 'add',
      options: { data: [{ value: '3' }, { value: '4' }] },
      reply: (data) => out.push(data),
    },
    true,
  )
  assert.deepEqual(
    out.map((o) => o.content),
    ['The sum is 7', 'The sum is 7'],
  )
  assert.equal(out[0].components[0].toJSON().components[0].custom_id, 'testing')
})

test('admin permissions, disabled defaults, custom replies and guild isolation', async (t) => {
  const { h, slash } = await setup(t, {
    ...tutorial,
    disabledDefaultCommands: ['prefix'],
  })
  assert.equal(h.commands.has('prefix'), false)
  const out = []
  const invoke = (commandName, ...args) =>
    h.run(
      {
        ...slash,
        commandName,
        options: { data: args.map((value) => ({ value })) },
        deferReply() {
          this.deferred = true
        },
        editReply: (data) => out.push(data),
        reply: (data) => out.push(data),
      },
      true,
    )
  await invoke('customcommand', 'hello', 'Welcome', 'hi')
  assert.match(out.pop(), /unavailable/)
  slash.memberPermissions = { has: (p) => p.includes('Administrator') }
  await invoke('customcommand', 'hello', 'Welcome', 'hi')
  await invoke('hello')
  assert.equal(out.pop().content, 'hi')
  assert.deepEqual(h.customNames('other'), [])
  await invoke('requiredroles', 'hello', 'r')
  await invoke('hello')
  assert.match(out.pop(), /unavailable/)
  await invoke('delcustomcmd', 'hello')
  assert.deepEqual(h.customNames('g'), [])
})

test('tutorial cooldown syntax, validation hooks, events and features', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ignix-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  function plugin(folder, code) {
    const d = path.join(dir, folder)
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'sample.js'), 'module.exports=' + code)
    return d
  }
  const commandsDir = plugin(
    'commands',
    `({type:'LEGACY',reply:true,cooldowns:{perUserPerGuild:'1 m'},
    init(client,instance){client.ok=instance.botOwners[0]},callback:ctx=>ctx.text})`,
  )
  const syntax = plugin('syntax', 'c=>{c.instance.seen=c.commandName}')
  const runtime = plugin('runtime', '(c,u)=>u.text!=="skip"')
  const featuresDir = plugin('features', '(h,c)=>{c.started=h.seen}')
  plugin('events/messageCreate/isHuman', '(m,h)=>{h.last=m.content}')
  const { h, msg, client } = await setup(t, {
    commandsDir,
    featuresDir,
    validations: { syntax, runtime },
    botOwners: ['2'],
    events: { dir: path.join(dir, 'events') },
    cooldownConfig: { errorMessage: 'Wait {TIME}' },
  })
  assert.equal(client.started, 'sample')
  assert.equal(client.ok, '2')
  const out = []
  msg.reply = (data) => out.push(data)
  msg.content = '!sample skip'
  client.emit('messageCreate', msg)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.last, msg.content)
  msg.content = '!sample ok'
  await h.run(msg)
  await h.run(msg)
  await h.run({ ...msg, guildId: 'other' })
  assert.deepEqual(out, ['ok', 'Wait 60s', 'ok'])
})
