module.exports = async function features(handler, modules) {
  const { config, client } = handler
  for (const [, start] of modules(config.featuresDir)) {
    const stop = await start(handler, client)
    if (typeof stop === 'function') handler.cleanup.push(stop)
  }
}
