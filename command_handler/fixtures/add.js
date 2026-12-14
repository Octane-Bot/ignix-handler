module.exports = {
  type: 'BOTH',
  guildOnly: true,
  testOnly: true,
  description: 'Test addition',
  minArgs: 2,
  maxArgs: 2,
  expectedArgs: '<num 1> <num 2>',
  correctSyntax: 'Correct syntax: {PREFIX}add {ARGS}',
  callback: ({ args }) => ({
    content: 'The sum is ' + (Number(args[0]) + Number(args[1])),
  }),
}
