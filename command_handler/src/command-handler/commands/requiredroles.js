module.exports = (option) => [
  'Show or toggle allowed roles',
  option('command'),
  option('role', 8, false),
]
