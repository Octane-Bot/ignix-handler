module.exports = (option) => [
  'Show or toggle extra permissions',
  option('command'),
  option('permission', 3, false),
]
