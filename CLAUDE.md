# portfolio-app

The public half of CapitalOS, a personal portfolio tracker: the installable iPhone web app, the rules engine, and the code the scheduled jobs run. This repo is public and published to GitHub Pages at `https://<org>.github.io/portfolio-app/`, so it holds code only.

## Rules for this repo

- **No personal data.** No real holdings, purchases, amounts, targets, fund lists, alert history or fixtures built from them. Tests, screenshots, Lighthouse runs and examples use the demo mode's made-up funds. `npm run privacy-check` must pass before every commit.
- **No secrets.** The app reads a token the user enters on their own device. Job code reads keys only from its environment. Nothing sensitive is ever committed or logged.
- **No runtime dependencies, no build step.** Plain ES modules, self-hosted fonts, hand-written service worker. Dev-only tools are fine.
- **Engine purity.** `engine/` takes inputs, a `now` value and any typed amount, and returns results. No network, storage, clock reads or randomness inside it.
- **Jobs run pinned.** `job/` is run from the private repo at a fixed commit. Keep its command-line interface stable, and note any change in the commit message, because the pin moves only by a reviewed change.
- **Every rule has a test,** and every rule is described in `RULES.md` with made-up examples.
- **Relative URLs.** The app lives under `/portfolio-app/`.
- **Content Security Policy:** this site's own files, `https://api.github.com`, and Google's two published-sheet addresses (`https://docs.google.com`, `https://*.googleusercontent.com`) for the owner's live prices (16 Dec 2026), and nothing else. No picture, font or script comes from another host.
- Plain American English in code, docs and interface text.

## Layout

```
app/        the installable app: the page, styles, service worker, manifest, icons; published at the top of the site
  js/       the app's code: screens, unlock, encrypted offline copy, sync, demo mode; published at app/js/
  test/     unit tests
engine/     the rules: positions, month state, orders, dips, market mood, projection, performance, alert text
  test/     unit tests and golden fixtures on made-up funds
job/        the scheduled jobs: price providers, validation, engine run, alerts; secrets from the environment only
e2e/        browser tests on the assembled site, with a stand-in for the GitHub API and made-up data
scripts/    privacy check, site assembly, precache fingerprint, local server, placeholder icons
RULES.md    every rule in plain English, linked to its tests
```

The site is `app/` plus exact copies of `app/js/`, `engine/` and the job files the app shares (`scripts/site-files.mjs` lists them). Those keep their repo paths on the site, so `../../engine/index.js` is the same import in both. A shared job file must read no file, key or clock.

## Commands

```
npm test              # engine, job and app unit tests
npm run typecheck     # tsc --noEmit over JSDoc types
npm run privacy-check # fails on personal-data paths or secrets
npm run check         # all of the above
npm run precache      # after changing any published file: rewrites the worker's file list and fingerprint
npm run e2e           # browser tests (Playwright, Chromium) on the assembled site; this run gates CI and the deploy
npm run e2e:webkit    # the same tests in WebKit, without the service worker; a second opinion that gates nothing
npm run serve         # assembles site/ and serves it at http://localhost:4173/portfolio-app/
```
