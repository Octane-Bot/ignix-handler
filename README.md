# Ignix Handler 1.1

The repository root is the handler package. Use Node.js 22.12 or later. Run `npm ci`, then `npm test` for an offline startup check. Your existing bot supplies the Discord client and handles login.

## Folder layout

- `src/command-handler/` holds the command classes, seven built-in commands, and separate syntax and runtime validators. The alternate `run-time` folder points to the same validators.
- `src/event-handler/events/` contains the interaction and message listeners. The tutorial button example only runs with `testButton: true` in test servers for the `testing` button.
- `src/models/` contains the seven Mongoose schemas.
- `src/util/` handles cooldowns, features and file discovery.

## Episode 35 compatibility

- Commands support type LEGACY, BOTH or SLASH, expectedArgs such as "<name> [note]", minArgs, maxArgs, correctSyntax with {PREFIX} and {ARGS}, reply, and deferReply (true or 'ephemeral'). For typed commands, init receives (client, instance), callback gets instance, guild, member, channel, user, text and string args alongside the Ignix fields. Autocomplete receives (interaction, command, optionName) and returns strings.
- Use botOwners and testServers arrays of string IDs. With test servers the seven admin commands load automatically. Set defaultCommands explicitly to enable or disable them. disabledDefaultCommands excludes individual names. Local commands win name conflicts. Built-ins require Administrator and default to test servers. Set adminTestOnly to false for global use.
- /prefix also accepts !prefix. /customcommand adds a guild response and /delcustomcmd deletes it. /togglecommand changes availability. /requiredroles, /requiredpermissions and /channelcommand toggle a specified item. Omit the item on the role and permission commands to list overrides. The last removal clears the restriction. Code-defined permissions always apply.
- Set syncSlash to true explicitly for registration. Custom commands also sync as guild slash commands. Use a fresh namespace for a new bot. Review matching remote commands before enabling adoptExisting.
- cooldowns accepts exactly one of perUser, perUserPerGuild, perGuild or global with seconds or a string like '5 m'. cooldownConfig supports dbRequired (persistence threshold in seconds), botOwnersBypass and errorMessage with {TIME}. Commands can override errorMessage in cooldowns. Use await updateCooldown(new Date(Date.now()+60000)) or await cancelCooldown() in the callback.
- validations.syntax modules receive command and throw on invalid definitions. validations.runtime modules receive (command, usage, prefix) and must return true to continue. A rejecting runtime plugin handles its own response. events.dir supports event folders and isButton, isCommand or isHuman subfolders. Register custom checks under events[eventName][filterName]. Feature modules receive (instance, client). The instance also exposes handler and client for destructuring.
- This is an adaptation of the supplied ending project. Internal database classes and sharding scripts are not part of the public API.

## Integrate into another bot

CommonJS handler for a discord.js v14 client using the clientReady event. Use Node 22.12+ with current discord.js. The handler accepts your existing client. The bot project supplies discord.js and handles login.

If you copy the package to a folder named `command_handler` in your bot project, run `npm install ./command_handler` from that project. Create your own `commands` folder beside the bot entry point. Add this before login inside your async startup function.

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

Enable Guilds, GuildMessages and MessageContent intents on the client and Message Content in the developer portal for prefix commands. Invite the bot with bot and applications.commands scopes. An administrator in your test guild can use `!prefix ?` to change the prefix. Call await handler.close() on shutdown.

## Command files

Export one object per .js or .cjs file. Names default to the lowercase filename. Nested directories are scanned. Use lowercase letters, digits, underscores and hyphens. The original callback({ message }) still works. Return text or a Discord reply payload, or call await reply(data) directly. Avoid doing both.

```js
module.exports = {
  testOnly: true, slash: 'both', description: 'Pick a color', aliases: ['colour'],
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
- Flags include guildOnly, ownerOnly, testOnly, defer (slash), enabled (default true). Set guildOnly to true when specifying permissions. Set permissions to Discord permission names (all required), roles to role IDs (any match), channels to allowed channel IDs. Empty arrays remove the corresponding restriction.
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

Use one process per state file or MongoDB namespace. Keep the file private, outside command folders and version control. For MongoDB replace stateFile with mongoUri from your environment and set a unique namespace per bot. A dedicated Mongoose connection uses the original schema collections plus ignix_slash for registration IDs. The namespace prefixes collection names. Omit it to use the original tutorial collections. The earlier flat Ignix build used a different ignix_settings collection. Its MongoDB settings are not migrated automatically, so review and transfer restrictions before going live. With neither option all state is in memory.

Slash registration is opt-in. syncSlash runs on clientReady or call await handler.syncSlash() after login. handler.ready covers local initialization only. Errors go to onError (default console.error). Test-only commands register in testServers, others globally. Mark commands testOnly before testing to avoid global registration. Restart after changing files. Sync edits matching tracked IDs and deletes tracked commands removed from the loaded set. Keep the previous test server IDs configured during cleanup. Unrelated names are left alone. Existing same-name commands block sync unless adoptExisting is true, which allows taking over and subsequently deleting those commands. Preserve state across restarts to retain ownership.
