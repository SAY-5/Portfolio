# portfolio

Sai Asish Y's portfolio (GitHub: [SAY-5](https://github.com/SAY-5)). One site
that indexes projects: systems and infrastructure work, agents, web
apps, and a few C++ experiments. There is a home page with the whole catalog
rendered as one scene, an index you can filter and search, and a page per
project with a summary, the parts worth knowing, and usually a live demo.

## Stack

React 19, TypeScript, Vite, React Router, Framer Motion, and three.js through
react-three-fiber for the home scene, with Lenis for wheel smoothing on that
page. The build is a static single page app.

## Run it locally

Use Node.js 20.19+, 22.13+, or 24+ (even-numbered LTS releases).

```bash
npm ci --ignore-scripts
npm run dev
```

Then open the printed local URL.

## Other scripts

```bash
npm run build    # type-check and produce a static build in dist/
npm run preview  # serve the production build locally
npm run lint     # run eslint
npm run test:search # pure search and demo-link behavior
npm run test:unit    # scene formations, scroll mapping, palette ranking
npm run test:browser # production-build browser checks (index and home); run build first
npm run test:live    # the WebGL scene under software rendering; skips without WebGL 2
```

Browser checks use the existing Google Chrome binary at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on macOS or
`/usr/bin/google-chrome` on Linux. Set `CHROME_PATH` to use another installed
Chrome binary. The test runner creates and closes its own temporary browser
profile and loopback-only preview server; it never attaches to personal tabs
or downloads a browser. CI installs dependencies with lifecycle scripts
disabled and runs every test suite.

Project search stays on `/work`. It matches repository names, titles,
descriptions, categories, languages and stack entries, and combines the query
with category/language filters. **Clear search** removes only the query and
returns focus to the input; **Clear** resets all filters. Search and filter
state remain in the URL for sharing and reloading.

## Deploy

`dist/` is static and ready for Vercel. `vercel.json` rewrites every route to
`index.html` so client side routing survives refreshes and deep links.

## Layout

- `/` home: one WebGL scene sits behind the page, one block per project. As
  the page scrolls the same blocks re-form for each section: the catalog slab,
  a street-level view behind the introduction, towers for the selected
  projects, one row per category, a ring behind the open source figures, and
  the `SAY-5` mark at the end. `src/lib/formations.ts` holds the poses and
  `src/lib/scrollTimeline.ts` maps scroll position to a pair of formations.
  The blocks lean toward the pointer, sparks hop between the selected
  projects, and a Solid / Wire switch in the hero redraws the scene as
  outlines. With reduced motion on, or without WebGL, the page is a plain
  document with a static poster and no pinned sections.
- `/work` index: the full project catalog with category and language filters, search,
  and sort. Filters live in the URL, so a filtered view can be shared.
- `/p/:name` detail: summary, highlights, stack, links, and the demo when one
  exists.

## Search from any page

`Cmd+K` (or `Ctrl+K`) opens a palette that searches every project by title,
repository name, language, category and stack, and jumps to the index or the
profile links.

## Sound

Interface sounds are off on every visit until the header's Sound switch turns
them on. They are synthesised with Web Audio in `src/lib/sound.ts`; there are
no audio files.

## Home page images and figures

The selected-work frames on the home page are captures of the running demos:
a still, and a short loop that plays while the project is on screen.
Regenerate them with `node scripts/capture-showcase.mjs <origin>` against a
running dev or preview server (it needs Chrome, plus `cwebp` and `img2webp`
from libwebp).

The open source figures are read at runtime from the daily build of the
GitHub profile repository (`SAY-5/SAY-5`, `assets/numbers.json`), with the
last known values in `src/data/site.ts` as the fallback.

## Demos

Each embedded demo is one file under `src/demos/<repo-name>.tsx`, discovered
automatically and loaded lazily on its own page. See
`src/demos/CONVENTIONS.md`.

An optional `demoUrl` in the project catalog points both outbound app links to
a verified standalone deployment. Public projects without an override retain
their existing showcase destination. An explicit `demoUrl: null` omits hosted
app links. Projects marked `sourceVisibility: 'private'` do not expose a public
GitHub source link or inherit an unverified showcase URL. Slotwise and Waypoint
use this private-project path, with screenshots of their local systems and
explicit validation limits; their application source is not included here.

## License

MIT. See [LICENSE](./LICENSE).
