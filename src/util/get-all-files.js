const fs = require('node:fs')
const path = require('node:path')

function getAllFiles(dir, foldersOnly = false) {
  if (!dir) return []
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.resolve(dir, entry.name)
    if (entry.isDirectory()) {
      if (foldersOnly) files.push(file)
      else files.push(...getAllFiles(file))
    } else if (!foldersOnly && entry.isFile() && /\.c?js$/.test(file))
      files.push(file)
  }
  return files.sort()
}
module.exports = getAllFiles
