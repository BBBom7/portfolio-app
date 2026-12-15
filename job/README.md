# job

Code the scheduled jobs run. The private data repo checks out this repo at a pinned commit and runs only that code, so keep each script's command-line interface stable and note any change in the commit message.

Rules:

- Keys come only from the environment. Never print, log or store them.
- Nothing personal lives here. Inputs such as the ticker list arrive as file paths at run time.
- The probe prints JSON to stdout. The price job writes its files into the data folder it is given; the calling workflow commits them.
- Every data file is checked against its schema in `schemas/` before use and before it is written.

| Script | What it does |
| --- | --- |
| `probe-tickers.mjs <plan.json>` | Phase 0 probe. Requests each ticker once from each configured price source and prints found, currency, latest date and latest close per symbol. |
| `run.mjs <night\|morning> <data folder>` | The price job: fetches the missing closes, validates, writes `data/prices.json`, `data/bars/`, `data/status.json` and the run-start log. `morning` also runs the engine on the new prices and logs the three performance readings. Sends nothing. |
| `check-data.mjs <data folder>` | Checks every data file against its schema and the bar files against the stored closes. Reads only. |

Environment for `run.mjs`: `EODHD_API_KEY` (needed), `ALPHAVANTAGE_API_KEY` (without it there is no cross-check), `APP_COMMIT` and `GITHUB_EVENT_NAME` (recorded). A `schedule` or `workflow_dispatch` run serves a slot and stops at once, asking for nothing and writing nothing, when a run of the same job already finished that slot (`RULES.md`, "Run slots"); without `GITHUB_EVENT_NAME` the run is local and always runs. Exit code 1 means every request to the first source failed, or an error; the files written before that are still good to commit.

What the second source's free daily history lacks: any currency field, split-adjusted prices (a paid endpoint), the S&P 500, and more than the last 100 days.

The data folder needs `data/prices.json` to exist before the first run, holding empty series and the starting S&P 500 record.
