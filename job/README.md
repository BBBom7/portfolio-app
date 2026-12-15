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
| `run.mjs <night\|morning> <data folder>` | The price job: fetches the missing closes, validates, writes `data/prices.json`, `data/bars/`, `data/status.json` and the run-start log. `morning` also runs the engine on the new prices and logs the three performance readings, and sends the dip alert and the buy-day reminder when `ALERTS` is set. |
| `weekly.mjs <data folder>` | The weekly summary: value, the week's move, the mix against targets and a health line, as one notification, once a week. Fetches no price. Sends only when `ALERTS` is set. |
| `send-test.mjs <dip\|reminder\|weekly> <data folder>` | One test notification, built from today's data and marked "Test:". Writes nothing and uses nothing up. Run by hand before the real alerts start. |
| `vapid-keys.mjs` | Makes a new key pair for alerts and prints it. Run it on your own computer. |
| `check-data.mjs <data folder>` | Checks every data file against its schema and the bar files against the stored closes. Reads only. |

Environment for `run.mjs`: `EODHD_API_KEY` (needed), `ALPHAVANTAGE_API_KEY` (without it there is no cross-check), `APP_COMMIT` and `GITHUB_EVENT_NAME` (recorded). A `schedule` or `workflow_dispatch` run serves a slot and stops at once, asking for nothing and writing nothing, when a run of the same job already finished that slot (`RULES.md`, "Run slots"); without `GITHUB_EVENT_NAME` the run is local and always runs. Alerts, morning run and weekly summary only: `ALERTS` is `off` (the default: nothing is sent or written), `log` (works the alerts out and logs them, sends nothing) or `send`; `APP_URL` is the app's https address, needed with `ALERTS`; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` address) are the sender's keys. The alerts read `data/push.json`, `data/alerts.json` and `data/alert-log.json`, and check all three before the first request; they write `data/alerts.json`, `data/push.json` (only to remove an ended subscription) and `data/alert-log.json`. **The calling workflow must commit all three**, in the same commit step as the prices, and the weekly summary must share the price workflows' concurrency group: a run that does not store them sends the same alert again at the next run. `RULES.md`, "Alert delivery". Exit code 1 means every request to the first source failed, or an error; the files written before that are still good to commit.

What the second source's free daily history lacks: any currency field, split-adjusted prices (a paid endpoint), the S&P 500, and more than the last 100 days.

The data folder needs `data/prices.json` to exist before the first run, holding empty series and the starting S&P 500 record.
