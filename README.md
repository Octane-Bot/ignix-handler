# Ignix Handler 1.1

## Start the included bot

Use Node.js 22.12+ and run `npm ci`, then `npm test`. Copy .env.example to .env and enter TOKEN and TEST_GUILD_ID. Never share this file. OWNER_ID and MONGO_URI are optional. Enable Message Content Intent in the Discord developer portal and invite your bot with bot and applications.commands scopes plus View Channel and Send Messages. Run `npm start`. Try !add 2 3, !sum 2 3 and /add in the test server. Keep ignix-state.json between runs. The bot uses a single process.

The demo uses demo/commands and demo/events. The unchanged tutorial command in demo/original is only a test fixture. The demo adds decimal support, input checks, and a working button.

## Episode 35 compatibility

- Commands support type LEGACY, BOTH or SLASH, expectedArgs such as "<name> [note]", minArgs, maxArgs, correctSyntax with {PREFIX} and {ARGS}, reply, and deferReply (true or 'ephemeral'). For typed commands, init receives (client, instance), callback gets instance, guild, member, channel, user, text and string args alongside the Ignix fields. Autocomplete receives (interaction, command, optionName) and returns strings.
- Use botOwners and testServers arrays of string IDs. With test servers and typed commands the seven admin commands load automatically. Set defaultCommands explicitly to enable or disable them. disabledDefaultCommands excludes individual names. Local commands win name conflicts. Built-ins require Administrator and default to test servers. Set adminTestOnly to false for global use.
- /prefix also accepts !prefix. /customcommand adds a guild response and /delcustomcmd deletes it. /togglecommand changes availability. /requiredroles, /requiredpermissions and /channelcommand show overrides, or toggle a specified item. The last removal clears the restriction. Code-defined permissions always apply.
- Set syncSlash to true explicitly for registration. Custom commands also sync as guild slash commands. Existing tutorial MongoDB collections are not imported. Use a fresh namespace. Review matching remote commands before enabling adoptExisting.
- cooldowns accepts exactly one of perUser, perUserPerGuild, perGuild or global with seconds or a string like '5 m'. cooldownConfig supports dbRequired (persistence threshold in seconds), botOwnersBypass and errorMessage with {TIME}. Commands can override errorMessage in cooldowns. Use await updateCooldown(new Date(Date.now()+60000)) or await cancelCooldown() in the callback.
- validations.syntax modules receive command and throw on invalid definitions. validations.runtime modules receive (command, usage, prefix) and must return true to continue. A rejecting runtime plugin handles its own response. events.dir supports event folders and isButton, isCommand or isHuman subfolders. Register custom checks under events[eventName][filterName]. Feature modules receive (instance, client). The instance also exposes handler and client for destructuring.
- This is an adaptation of the supplied ending project. Internal database classes and sharding scripts are not part of the public API.

## Integrate into another bot

CommonJS handler for a discord.js v14 client using the clientReady event. Use Node 22.12+ with current discord.js. The handler accepts your existing client. The bot project supplies discord.js and handles login.

Run `npm ci` and `npm test` in the extracted folder. From the bot project, run `npm install ./ignix-handler` if the extracted folder is inside it. Copy examples/commands to your bot's commands folder. Add this before login inside your async startup function.

```js
const Handler = require('ignix-handler')
const path = require('node:path')
const handler = new Handler({
  client,
  commandsDir: path.join(__dirname, 'commands'),
  stateFile: path.join(__dirname, 'ignix-state.json'),
  owners: ['YOUR_DISCORD_USER_ID'],
  testServers: ['YOUR_TEST_GUILD_ID'],
  syncSlash: true
})
await handler.ready
```

Enable Guilds, GuildMessages and MessageContent intents on the client and Message Content in the developer portal for prefix commands. Invite the bot with bot and applications.commands scopes. Try !ping, !p and /ping. A member with Manage Guild can use !prefix ? to change the prefix. Call await handler.close() on shutdown.

## Command files

Export one object per .js or .cjs file. Names default to the lowercase filename. Nested directories are scanned. Use lowercase letters, digits, underscores and hyphens. The original callback({ message }) still works. Return text or a Discord reply payload, or call await reply(data) directly. Avoid doing both.

```js
module.exports = {
  slash: 'both', description: 'Pick a color', aliases: ['colour'],
  minArgs: 1, maxArgs: 1, usage: 'Supply one color.',
  options: [{ type: 3, name: 'color', description: 'Color name',
              required: true, autocomplete: true }],
  autocomplete: ({ interaction }) => ['blue','green','red']
    .filter(x => x.startsWith(interaction.options.getFocused()))
    .map(value => ({ name: value, value })),
  cooldown: 5000, cooldownScope: 'user', persistent: true,
  callback: ({ args }) => 'Selected ' + args[0]
}
```

- Omit slash for prefix only. Use true for slash only or 'both'. Aliases apply to prefix commands. Slash options use flat Discord API fields. Prefix arguments split on whitespace. For optional slash arguments use interaction.options by name.
- Flags include guildOnly, ownerOnly, testOnly, defer (slash), enabled (default true). Set permissions to Discord permission names (all required), roles to role IDs (any match), channels to allowed channel IDs. Empty arrays remove the corresponding restriction.
- init({client, handler, command}) runs once. validate(ctx) returns a denial string or false to reject. Validation also runs for autocomplete, so allow partially typed input there.
- Callback context includes handler, client, command, guildId, user, message or interaction, args, prefix, reply, setCooldown(ms), cancelCooldown(). Cooldowns start before execution, including failed callbacks. Scope is user across servers, guild or global. Only persistent commands save timers. Expired keys are recycled on next use.
- Optional validationsDir loads validation functions in filename order. eventsDir loads functions named by event filename, receiving event arguments followed by {client, handler}. featuresDir loads startup functions receiving that same object and optionally returning a cleanup function. Avoid awaiting handler.ready inside startup hooks.

## Administration

These are trusted JavaScript methods. Check administrator access before exposing any through a command.

```js
await handler.setPrefix(guildId, '?')
await handler.setCustom(guildId, 'rules', 'Be kind.')
await handler.configure(guildId, 'rules', { enabled: false })
await handler.configure(guildId, 'ping', {
  enabled: true, permissions: ['ManageMessages'], roles: [], channels: [channelId]
})
await handler.setCustom(guildId, 'rules', null) // remove
```

Settings apply per guild. Extra permissions are additive. Custom replies support prefix and slash commands when slash sync is enabled.

## Persistence and registration

Use one process per state file or MongoDB namespace. Keep the file private, outside command folders and version control. For MongoDB replace stateFile with mongoUri from your environment and set a unique namespace per bot. Uses a dedicated Mongoose connection and ignix_settings collection. With neither option all state is in memory.

Slash registration is opt-in. syncSlash runs on clientReady or call await handler.syncSlash() after login. handler.ready covers local initialization only. Errors go to onError (default console.error). Test-only commands register in testServers, others globally. Mark ping testOnly before testing to avoid global registration. Restart after changing files. Sync edits matching tracked IDs and deletes tracked commands removed from the loaded set. Keep the previous test server IDs configured during cleanup. Unrelated names are left alone. Existing same-name commands block sync unless adoptExisting is true, which allows taking over and subsequently deleting those commands. Preserve state across restarts to retain ownership.
