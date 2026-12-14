module.exports = (option) => [
  'Show or toggle allowed channels',
  option('command'),
  option('channel', 7, false),
]
