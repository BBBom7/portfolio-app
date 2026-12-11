# job

Code the scheduled jobs run. The private data repo checks out this repo at a pinned commit and runs only that code, so keep each script's command-line interface stable and note any change in the commit message.

Rules:

- Keys come only from the environment. Never print, log or store them.
- Nothing personal lives here. Inputs such as the ticker list arrive as file paths at run time.
- Output goes to stdout as JSON; the calling workflow decides where it is saved.

| Script | What it does |
| --- | --- |
| `probe-tickers.mjs <plan.json>` | Phase 0 probe. Requests each ticker once from each configured price source and prints found, currency, latest date and latest close per symbol. |
