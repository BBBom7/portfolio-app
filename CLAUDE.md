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
- **Content Security Policy:** this site's own files and `https://api.github.com`, plus images from the chosen logo service's host only.
- Plain American English in code, docs and interface text.

## Layout

```
app/        the installable app: screens, design system, service worker, manifest, demo mode
engine/     the rules: positions, month state, orders, dips, market mood, projection, performance, alert text
  test/     unit tests and golden fixtures on made-up funds
job/        the scheduled jobs: price providers, validation, engine run, alerts; secrets from the environment only
scripts/    privacy check, precache fingerprint
RULES.md    every rule in plain English, linked to its tests
```

## Commands

```
npm test              # engine, job and app unit tests
npm run typecheck     # tsc --noEmit over JSDoc types
npm run privacy-check # fails on personal-data paths or secrets
npm run check         # all of the above
```
