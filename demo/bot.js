const { Client, GatewayIntentBits: I } = require('discord.js')
const path = require('node:path')
const Handler = require('..')

async function main() {
  const { TOKEN, TEST_GUILD_ID, OWNER_ID, MONGO_URI } = process.env
  if (!TOKEN || !/^\d{17,20}$/.test(TEST_GUILD_ID))
    throw Error('Set TOKEN and TEST_GUILD_ID in .env')
  const client = new Client({
    intents: [I.Guilds, I.GuildMessages, I.MessageContent],
  })
  const handler = new Handler({
    client,
    commandsDir: path.join(__dirname, 'commands'),
    events: { dir: path.join(__dirname, 'events') },
    testServers: [TEST_GUILD_ID],
    botOwners: OWNER_ID ? [OWNER_ID] : [],
    defaultCommands: true,
    syncSlash: true,
    ...(MONGO_URI
      ? { mongoUri: MONGO_URI, namespace: TEST_GUILD_ID }
      : { stateFile: path.resolve('ignix-state.json') }),
  })
  try {
    await handler.ready
    client.once('clientReady', () =>
      console.log('Ignix connected. Check the test server for /add.'),
    )
    await client.login(TOKEN)
  } catch (error) {
    await client.destroy()
    await handler.close()
    throw error
  }
}
main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
