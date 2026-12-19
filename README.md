# @vihangayt_npm/google-lyrics

Get song lyrics the way Google shows them: the lyrics panel of a Google search. Works with any language, including Sinhala. One tiny package, no dependencies, Node.js 18+.

Google only builds its results page with JavaScript, so a plain HTTP request gets no lyrics. This package opens the search in your own **headless Chrome, Edge, Brave or Chromium** (nothing to download, it uses the one already installed) and reads the panel. If no browser is installed or Google shows nothing, it falls back to the free [lrclib.net](https://lrclib.net) database.

## Install

```sh
npm i @vihangayt_npm/google-lyrics
```

## Usage

```js
const { lyrics } = require('@vihangayt_npm/google-lyrics')

async function main() {
  const res = await lyrics('lelena lyrics')
  console.log(res)
}

main()
```

Output:

```js
{
  query: 'lelena lyrics',
  url: 'https://www.google.com/search?q=lelena%20lyrics&hl=en',
  source: 'google',
  provider: 'Musixmatch',
  id: '129918168',
  title: 'Lelena',
  subtitle: 'Song ‧ 2021',
  artists: ['Nilan Hettiarachchi', 'Dulan ARX', 'Naveen Perera', 'Chamath Sangeeth'],
  album: 'Lelena',
  released: '2021',
  songwriters: [],
  language: 'si',
  lyrics: 'ඔය නෙතඟින් පෑ නුරා\nගත හිරි වැටී ගියා\n...',   // stanzas separated by a blank line
  stanzas: [['ඔය නෙතඟින් පෑ නුරා', 'ගත හිරි වැටී ගියා', '...'], ...],
  lineCount: 47
}
```

ES modules: `import { lyrics } from '@vihangayt_npm/google-lyrics'`.

## Functions

| Function | What it does |
| --- | --- |
| `lyrics(query, options)` | Google first, then lrclib. When Google was skipped, `warnings` says why. |
| `google(query, options)` | Google only (needs a Chromium based browser). |
| `lrclib(query, options)` | lrclib.net only, no browser. Also returns `synced` lyrics (`[00:09.76] line`) when available. |
| `parseGoogleHtml(html)` | Reads the lyrics panel from Google results HTML you fetched yourself (Puppeteer, Playwright ...). |
| `findBrowser(path?)` | Returns the browser that `google()` would use. |

Options: `source` (`'auto'`, `'google'`, `'lrclib'`), `browserPath`, `lang` (Google language, default `'en'`), `timeout` (ms), `virtualTimeBudget` (ms the page may run scripts, default 15000), `noSandbox`.

The word "lyrics" is added to the search when missing, so `lyrics('shape of you ed sheeran')` works. Adding the artist avoids picking the wrong song.

Errors are `LyricsError` with a `code`: `NOT_FOUND` (no lyrics shown), `BLOCKED` (Google captcha), `CONSENT` (Google cookie page, common in the EU), `NO_BROWSER`, `INVALID` (empty query) and `FAILED` (network or browser problem).

## Command line

```sh
npx @vihangayt_npm/google-lyrics "lelena" 
npx @vihangayt_npm/google-lyrics "levitating dua lipa" --json
npx @vihangayt_npm/google-lyrics "levitating dua lipa" --source lrclib
```

## Notes

- Each Google lookup starts a browser and takes about 5 to 15 seconds. Cache the result if you call it often. Google may show a captcha if you search a lot from one network.
- The package reads the page structure Google uses today. If Google changes it, `google()` stops finding lyrics and `lyrics()` keeps working through lrclib until the package is updated.
- On servers without a display it runs the browser headless. On Linux as root it adds `--no-sandbox` automatically.
- Lyrics are copyrighted by their owners. Use them for personal projects and respect Google's and the lyric providers' terms.

## Links

- Website: [vihangayt.com](https://vihangayt.com)
- Deploy a WhatsApp bot: [deploy.vihangayt.com](https://deploy.vihangayt.com)
- API: [api.vihangayt.com](https://api.vihangayt.com)

MIT licensed.
