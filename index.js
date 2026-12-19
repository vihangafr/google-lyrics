'use strict'

const { execFile } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

class LyricsError extends Error {
  /** @param {string} message @param {string} [code] NOT_FOUND | BLOCKED | NO_BROWSER | CONSENT | FAILED | INVALID */
  constructor(message, code = 'FAILED') {
    super(message)
    this.name = 'LyricsError'
    this.code = code
  }
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex, dec, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16))
    if (dec) return String.fromCodePoint(parseInt(dec, 10))
    return entities[name.toLowerCase()] ?? m
  })
const strip = (html) =>
  decode(
    html
      .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim()

const cleanQuery = (q) => {
  if (typeof q !== 'string' || !q.trim()) throw new LyricsError('A song name is required', 'INVALID')
  return q.trim().replace(/\s+/g, ' ')
}

// ---------------------------------------------------------------- Google

/**
 * Read the lyrics panel out of the rendered HTML of a Google search results page.
 * Throws LyricsError('NOT_FOUND') when Google shows no lyrics for the query.
 */
function parseGoogleHtml(html) {
  const pageTitle = (/<title>([^<]*)/i.exec(html) || [])[1] || ''
  const hasLyrics = /data-lyricid/.test(html)
  if (!hasLyrics && (/^\s*Before you continue/i.test(pageTitle) || /<form[^>]*action="https:\/\/consent\.google\.com/.test(html))) {
    throw new LyricsError('Google asked for cookie consent before showing results', 'CONSENT')
  }
  if (!hasLyrics && (/^\s*Sorry/i.test(pageTitle) || /id="captcha-form"|unusual traffic from your computer/i.test(html))) {
    throw new LyricsError('Google blocked the request (captcha), try again later or use another network', 'BLOCKED')
  }
  const marker = html.indexOf('data-attrid="kc:/music/recording_cluster:lyrics"')
  if (marker < 0 || html.indexOf('data-lyricid', marker) < 0) {
    throw new LyricsError('Google shows no lyrics for this search', 'NOT_FOUND')
  }
  const nextAttr = html.indexOf('data-attrid="kc:/music/recording_cluster:', marker + 50)
  const block = html.slice(marker, nextAttr > 0 ? nextAttr : marker + 400000)

  const stanzas = []
  for (const s of block.matchAll(/<div[^>]*jsname="U8S5sf"[^>]*>([\s\S]*?)<\/div>/g)) {
    const lines = [...s[1].matchAll(/<span[^>]*jsname="YS01Ge"[^>]*>([\s\S]*?)<\/span>/g)]
      .map((l) => strip(l[1]))
      .filter((l) => l !== '')
    if (lines.length) stanzas.push(lines)
  }
  if (!stanzas.length) throw new LyricsError('Google shows no lyrics for this search', 'NOT_FOUND')

  const headline = (/data-attrid="title"[^>]*>([\s\S]*?)<\/div>/.exec(html) || [])[1]
  const subtitles = [...html.matchAll(/data-attrid="subtitle"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => strip(m[1]))
  const subtitle = subtitles.find((t) => t.includes('\u2027')) || subtitles[0]
  const attr = (name) => (new RegExp(name + '="([^"]*)"').exec(block) || [])[1]
  const lyricId = (/data-lyricid="([^"]*)"/.exec(block) || [])[1] || ''
  const idParts = /^([A-Za-z]+)(.*)$/.exec(lyricId) || []

  const section = (key) => {
    const i = html.indexOf('data-attrid="kc:/music/recording_cluster:' + key + '"')
    if (i < 0) return ''
    const next = html.indexOf('data-attrid="', i + 40)
    const end = next > 0 ? html.lastIndexOf('<', next) : -1
    return html.slice(i, end > i ? end : i + 6000)
  }
  const artistsHtml = section('artist')
  const artists = [
    ...new Set([...artistsHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((a) => strip(a[1])).filter(Boolean))
  ]
  const released = (/Released\s*:\s*([^:]*?)(?=\s+(?:Album|Artists?|Genres?|Songwriters?)\s*:|$)/.exec(strip(section('release date'))) || [])[1]
  const albumHtml = section('first album')
  const albumAnchor = /<a\b[^>]*>([\s\S]*?)<\/a>/.exec(albumHtml)
  const albumText = (/Album\s*:\s*([^\n]+?)(?:\s+Feedback|\s+Listen|$)/m.exec(strip(albumHtml)) || [])[1]
  const writers = [...section('songwriters').matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((a) => strip(a[1])).filter(Boolean)

  return {
    source: 'google',
    provider: idParts[1] || null,
    id: idParts[2] ? idParts[2] : lyricId || null,
    title: headline ? strip(headline) : decode(attr('data-song-title') || ''),
    subtitle: subtitle || null,
    artists,
    album: albumAnchor ? strip(albumAnchor[1]) : albumText ? albumText.trim() : null,
    released: released ? released.trim() : null,
    songwriters: writers.length ? [...new Set(writers)] : [],
    language: attr('data-lang-code-from') || null,
    lyrics: stanzas.map((s) => s.join('\n')).join('\n\n'),
    stanzas,
    lineCount: stanzas.reduce((n, s) => n + s.length, 0)
  }
}

function findBrowser(browserPath) {
  const given = browserPath || process.env.CHROME_PATH || process.env.BROWSER_PATH
  if (given) {
    if (fs.existsSync(given)) return given
    throw new LyricsError('Browser not found at ' + given, 'NO_BROWSER')
  }
  const env = process.env
  const candidates = []
  if (process.platform === 'win32') {
    for (const base of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA]) {
      if (!base) continue
      candidates.push(
        path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.join(base, 'Chromium', 'Application', 'chrome.exe')
      )
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    )
  } else {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']
    for (const dir of (env.PATH || '').split(path.delimiter)) for (const n of names) candidates.push(path.join(dir, n))
    candidates.push('/usr/local/bin/google-chrome', '/snap/bin/chromium')
  }
  const found = candidates.find((c) => c && fs.existsSync(c))
  if (!found) {
    throw new LyricsError('Chrome, Edge or Chromium was not found. Install one, or pass { browserPath } or set CHROME_PATH.', 'NO_BROWSER')
  }
  return found
}

function renderWithBrowser(browser, url, { timeout, virtualTimeBudget, noSandbox }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'glyrics-'))
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--lang=en-US',
    '--user-data-dir=' + profile,
    '--user-agent=' + UA,
    '--virtual-time-budget=' + virtualTimeBudget,
    '--dump-dom',
    url
  ]
  const root = typeof process.getuid === 'function' && process.getuid() === 0
  if (noSandbox || root) args.unshift('--no-sandbox')
  return new Promise((resolve, reject) => {
    execFile(browser, args, { timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true, encoding: 'utf8' }, (err, stdout) => {
      fs.rm(profile, { recursive: true, force: true }, () => {})
      if (stdout && stdout.length > 1000) return resolve(stdout)
      if (err && err.killed) return reject(new LyricsError('The browser took too long to load Google', 'FAILED'))
      reject(new LyricsError('The browser failed to load Google' + (err ? ': ' + err.message.split('\n')[0] : ''), 'FAILED'))
    })
  })
}

/** Search Google (in a headless Chrome/Edge) and read the lyrics panel. */
async function google(query, options = {}) {
  query = cleanQuery(query)
  const { lang = 'en', timeout = 60000, virtualTimeBudget = 15000, noSandbox = false, browserPath } = options
  const browser = findBrowser(browserPath)
  const q = /lyrics/i.test(query) ? query : query + ' lyrics'
  const url = `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(lang)}`
  const html = await renderWithBrowser(browser, url, { timeout, virtualTimeBudget, noSandbox })
  const result = parseGoogleHtml(html)
  return { query, url, ...result }
}

// ---------------------------------------------------------------- lrclib

/** Search the free lrclib.net database. No browser needed; also returns time-synced lyrics when available. */
async function lrclib(query, options = {}) {
  query = cleanQuery(query)
  const { timeout = 20000 } = options
  const q = query.replace(/\blyrics\b/gi, '').replace(/\s+/g, ' ').trim()
  let res
  try {
    res = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q), {
      headers: { 'user-agent': 'google-lyrics (https://vihangayt.com)' },
      signal: AbortSignal.timeout(timeout)
    })
  } catch (err) {
    throw new LyricsError('lrclib request failed: ' + err.message, 'FAILED')
  }
  if (!res.ok) throw new LyricsError('lrclib answered with HTTP ' + res.status, 'FAILED')
  const list = await res.json()
  const hit = Array.isArray(list) && list.find((x) => x.plainLyrics && !x.instrumental)
  if (!hit) throw new LyricsError('No lyrics found for this search', 'NOT_FOUND')
  const stanzas = hit.plainLyrics
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .map((s) => s.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((s) => s.length)
  return {
    query,
    source: 'lrclib',
    provider: 'LRCLIB',
    id: String(hit.id),
    title: hit.trackName,
    artists: hit.artistName ? [hit.artistName] : [],
    album: hit.albumName || null,
    released: null,
    songwriters: [],
    language: null,
    duration: hit.duration || null,
    lyrics: stanzas.map((s) => s.join('\n')).join('\n\n'),
    stanzas,
    lineCount: stanzas.reduce((n, s) => n + s.length, 0),
    synced: hit.syncedLyrics || null
  }
}

// ---------------------------------------------------------------- combined

/**
 * Find lyrics. `source`: 'auto' (Google, then lrclib), 'google' or 'lrclib'.
 * In auto mode, `warnings` lists why Google was skipped when lrclib answered.
 */
async function lyrics(query, options = {}) {
  const { source = 'auto' } = options
  cleanQuery(query)
  if (source === 'google') return google(query, options)
  if (source === 'lrclib') return lrclib(query, options)
  if (source !== 'auto') throw new LyricsError('source must be auto, google or lrclib', 'INVALID')
  const warnings = []
  try {
    return await google(query, options)
  } catch (err) {
    if (!(err instanceof LyricsError)) throw err
    warnings.push('google: ' + err.message)
  }
  try {
    const result = await lrclib(query, options)
    result.warnings = warnings
    return result
  } catch (err) {
    if (!(err instanceof LyricsError)) throw err
    const e = new LyricsError(`No lyrics found (${warnings.concat('lrclib: ' + err.message).join('; ')})`, err.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'FAILED')
    e.warnings = warnings
    throw e
  }
}

module.exports = { lyrics, google, lrclib, parseGoogleHtml, findBrowser, LyricsError }
module.exports.default = lyrics
