#!/usr/bin/env node
'use strict'

const { lyrics, LyricsError } = require('../index.js')

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const v = args[i + 1]
  args.splice(i, v && !v.startsWith('--') ? 2 : 1)
  return v && !v.startsWith('--') ? v : true
}
const json = flag('--json')
const source = flag('--source') || 'auto'
const browserPath = flag('--browser')
const lang = flag('--lang') || 'en'
const query = args.join(' ').trim()

if (!query || args.includes('--help') || args.includes('-h')) {
  console.log('Usage: google-lyrics <song name> [--source auto|google|lrclib] [--lang en] [--browser <path>] [--json]')
  process.exit(query ? 0 : 1)
}

lyrics(query, { source, browserPath: browserPath === true ? undefined : browserPath, lang }).then(
  (r) => {
    if (json) return console.log(JSON.stringify(r, null, 2))
    console.log(`${r.title}${r.artists.length ? ' - ' + r.artists.join(', ') : ''}`)
    console.log(`(${r.source}${r.provider ? ', ' + r.provider : ''})\n`)
    console.log(r.lyrics)
  },
  (err) => {
    console.error(err instanceof LyricsError ? err.message : err)
    process.exit(1)
  }
)
