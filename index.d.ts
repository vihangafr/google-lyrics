export type LyricsErrorCode = 'NOT_FOUND' | 'BLOCKED' | 'NO_BROWSER' | 'CONSENT' | 'FAILED' | 'INVALID'

export class LyricsError extends Error {
  code: LyricsErrorCode
  warnings?: string[]
}

export interface Options {
  /** 'auto' tries Google first, then lrclib. Default 'auto'. */
  source?: 'auto' | 'google' | 'lrclib'
  /** Path to Chrome, Edge, Brave or Chromium. Found automatically, or set CHROME_PATH. */
  browserPath?: string
  /** Google interface language, default 'en'. */
  lang?: string
  /** Milliseconds before giving up. Default 60000 for Google, 20000 for lrclib. */
  timeout?: number
  /** How long the page may run scripts in the headless browser, ms. Default 15000. */
  virtualTimeBudget?: number
  /** Add --no-sandbox (added automatically when running as root). */
  noSandbox?: boolean
}

export interface LyricsResult {
  query: string
  source: 'google' | 'lrclib'
  /** Lyrics provider shown by Google, e.g. 'Musixmatch' or 'Lyricfind'; 'LRCLIB' for lrclib. */
  provider: string | null
  id: string | null
  title: string
  /** Google only, e.g. 'Song by Dua Lipa ‧ 2020' */
  subtitle?: string | null
  artists: string[]
  album: string | null
  released: string | null
  songwriters: string[]
  /** Language code of the original lyrics when Google reports it, e.g. 'si' */
  language: string | null
  /** Full text, lines separated by \n and stanzas by a blank line */
  lyrics: string
  stanzas: string[][]
  lineCount: number
  /** Google search URL that was read */
  url?: string
  /** lrclib only */
  duration?: number | null
  /** lrclib only: LRC text with [mm:ss.xx] timestamps, when available */
  synced?: string | null
  /** Why Google was skipped, when lrclib answered in auto mode */
  warnings?: string[]
}

export function lyrics(query: string, options?: Options): Promise<LyricsResult>
export function google(query: string, options?: Options): Promise<LyricsResult>
export function lrclib(query: string, options?: Options): Promise<LyricsResult>
/** Parse the rendered HTML of a Google results page (for example from your own Puppeteer/Playwright). */
export function parseGoogleHtml(html: string): Omit<LyricsResult, 'query' | 'url'>
/** Path of the Chrome/Edge/Brave/Chromium that google() will use. Throws NO_BROWSER if none. */
export function findBrowser(browserPath?: string): string
export default lyrics
