/**
 * Shared JSDoc types for the rules engine. No code runs here.
 *
 * Inputs are plain JSON, so number fields also accept numeric strings and null: the rules read them the
 * same way the old tracker did (a missing or unreadable number counts as zero unless a rule says otherwise).
 *
 * @module engine/types
 */

/**
 * One fund in the plan.
 * @typedef {object} PlanRow
 * @property {string} ticker
 * @property {string} [name]
 * @property {string} sleeve          Core, Growth or Theme
 * @property {number | string} target target weight, in percent of the portfolio
 * @property {string} [role]
 * @property {string} [label]         short display name; falls back to role
 */

/**
 * Shares held before any recorded purchase.
 * @typedef {object} Holding
 * @property {string} ticker
 * @property {number | string | null} [shares]
 */

/**
 * One recorded purchase.
 * @typedef {object} Buy
 * @property {string | null} [date]            YYYY-MM-DD
 * @property {string} ticker
 * @property {number | string | null} [shares]
 * @property {number | string | null} [price]  price paid per share, USD
 * @property {number | string | null} [fee]    USD
 * @property {string | null} [how]             manual, filled or bonus
 */

/**
 * Latest price data for one fund. Changes are in percent; negative means down.
 * @typedef {object} Quote
 * @property {string} ticker
 * @property {number | null} [close]
 * @property {number | null} [change]   one-day change
 * @property {number | null} [week]     one-week change
 * @property {number | null} [month]    one-month change
 * @property {number | null} [quarter]  three-month change
 * @property {string | null} [mode]     price feed mode, for example "streaming"
 */

/**
 * One market index row: ticker SPX (with its record high) or VIX.
 * @typedef {object} MarketRow
 * @property {string} ticker
 * @property {number | null} [close]
 * @property {number | null} [high_all]  record high
 */

/**
 * @typedef {object} Settings
 * @property {number | string | null} [first_buy_usd]      amount for the first month
 * @property {number | string | null} [monthly_usd]        amount for every later month
 * @property {number | string | null} [min_order_usd]      smallest order worth placing; 250 when missing
 * @property {number | string | null} [fee_per_order_usd]
 * @property {number | string | null} [buffer_pct]         cushion kept back, in percent (0.25 means 0.25%)
 */

/**
 * @typedef {object} Prefs
 * @property {number | string | null} [monthly_usd]  the owner's own monthly amount; wins over settings when above 0
 */

/**
 * Display label for one sleeve key.
 * @typedef {object} SleeveLabel
 * @property {string} key    Core, Growth or Theme
 * @property {string} label
 */

/**
 * Everything the engine reads.
 * @typedef {object} Inputs
 * @property {PlanRow[]} plan
 * @property {Settings | null} [settings]
 * @property {Holding[]} holdings
 * @property {Buy[]} buys
 * @property {Prefs | null} [prefs]
 * @property {Quote[]} quotes
 * @property {MarketRow[]} market
 * @property {SleeveLabel[] | null} [sleeves]  sleeve display labels; the sleeve keys are used when missing
 */

/**
 * Amounts and choices typed on a screen.
 * @typedef {object} Params
 * @property {number | string | null} [amt]           a typed order amount, USD
 * @property {number | string | null} [proj_monthly]  monthly amount for the projection
 * @property {number | string | null} [proj_step]     yearly step-up in percent: 0, 3 or 5
 * @property {number | string | null} [proj_years]    10, 20 or 30
 * @property {number | string | null} [proj_rate]     the middle yearly return in percent: 5, 7 or 10; the low and high paths are 3 points either side
 */

/**
 * @typedef {object} RunOptions
 * @property {Date | number | string} now  the moment to evaluate at; the engine never reads the clock itself
 * @property {Params | null} [params]
 */

/**
 * @typedef {object} Position
 * @property {string} ticker
 * @property {string | undefined} label
 * @property {string} sleeve
 * @property {number} target
 * @property {number} weight
 * @property {number} gap
 * @property {number | null} gap_usd
 * @property {number} shares
 * @property {number} value
 * @property {number} invested
 * @property {number | null} avg_price
 * @property {number | null} gain
 * @property {number | null} gain_pct
 * @property {number | null} price
 * @property {number | null} change
 * @property {number | null} week
 * @property {number | null} month
 * @property {number | null} quarter
 * @property {string | null} mode
 * @property {'Not bought yet' | 'Needs more' | 'Above target' | 'On target'} status
 */

/**
 * @typedef {object} Summary
 * @property {number} total
 * @property {number} invested
 * @property {number} gain
 * @property {number | null} gain_pct
 * @property {number} day_change
 * @property {number} week_change
 * @property {number} owned
 * @property {string | null} top_ticker
 * @property {number | null} top_weight
 * @property {boolean} live
 */

/**
 * @typedef {object} Sleeve
 * @property {string} sleeve  display label
 * @property {number} target
 * @property {number} weight
 * @property {number} value
 */

/**
 * @typedef {'normal' | 'dip' | 'deep'} MarketState
 */

/**
 * @typedef {object} Temp
 * @property {number | null} spx_off_high  S&P 500 against its record, in percent (negative means below)
 * @property {number | null} vix
 * @property {MarketState | null} state
 */

/**
 * @typedef {'first' | 'due' | 'late' | 'partial' | 'done'} MonthState
 */

/**
 * @typedef {object} Action
 * @property {MonthState} state
 * @property {MarketState | null} market  context only; it sizes nothing
 * @property {boolean} bonus_used
 * @property {number} plan_usd
 * @property {number} spent_usd
 * @property {number} amount_usd
 * @property {number} monthly_usd
 * @property {string} ym            the Muscat month, YYYY-MM
 * @property {number} fee_usd
 * @property {string} today
 * @property {string} today_iso
 * @property {string} window_end
 * @property {string} next_window
 * @property {string | null} last_buy
 */

/**
 * @typedef {object} Order
 * @property {string} ticker
 * @property {string | undefined} label
 * @property {number} shares
 * @property {number} price
 * @property {number} limit
 * @property {number} cost
 */

/**
 * @typedef {object} OrderTotal
 * @property {number} amount
 * @property {number} spend
 * @property {number} fees
 * @property {number} left
 * @property {number} orders
 */

/**
 * @typedef {object} ProjectionRow
 * @property {number} year
 * @property {number} put_in
 * @property {number} low
 * @property {number} mid
 * @property {number} high
 * @property {number} real
 * @property {number} monthly
 * @property {number} step
 * @property {number} years
 */

/**
 * @typedef {object} ProjFacts
 * @property {number} years
 * @property {number} end_mid
 * @property {number} end_low
 * @property {number} end_high
 * @property {number} put_in
 * @property {number} growth
 * @property {number} growth_share
 * @property {number} real
 * @property {number} income
 * @property {number | null} m100k
 * @property {number | null} m250k
 * @property {number | null} m500k
 * @property {number | null} m1m
 * @property {number} crash_year
 * @property {number} crash_before
 * @property {number} crash_after
 * @property {number} fee_saved
 * @property {number} extra100
 * @property {number} monthly
 */

/**
 * @typedef {object} Dip
 * @property {string} ticker
 * @property {string | undefined} label
 * @property {string} sleeve
 * @property {number} level        1 good, 2 very good, 3 exceptional
 * @property {string} level_name
 * @property {number | null} month
 * @property {number | null} quarter
 * @property {number} t1
 * @property {number} t2
 * @property {number} t3
 * @property {number} weight
 * @property {number} target
 * @property {string} status
 * @property {number} limit
 * @property {number} range_low     suggested extra, low end, after the cap; 0 when no extra is suggested
 * @property {number} range_high    suggested extra, top, after the cap; 0 when no extra is suggested
 * @property {number} shares_low
 * @property {number} shares
 * @property {number} monthly
 * @property {number} base_low      the low end before the cap
 * @property {number} base_high     the top before the cap
 * @property {number | null} cap_usd  the cap in whole dollars; null when no cap applies
 * @property {boolean} capped       the cap lowered the top of the range
 * @property {boolean} no_extra     the capped top is under $150, so nothing is suggested
 * @property {boolean} on_orders    the fund is also on this month's order list
 * @property {'1m' | '3m'} set_by   which drop reached the level: one-month (also when both did) or three-month
 * @property {number} set_drop      the drop that set the level, in percent, as a positive number
 */

/**
 * One engine run. Every table is a list of rows, as in the old tracker.
 * @typedef {object} Result
 * @property {string} rules_version  the date the rules were last decided
 * @property {Position[]} positions
 * @property {Summary[]} summary
 * @property {Sleeve[]} sleeves
 * @property {Temp[]} temp
 * @property {Action[]} action
 * @property {Order[]} buy_plan
 * @property {OrderTotal[]} order_total
 * @property {ProjectionRow[]} projection
 * @property {ProjFacts[]} proj_facts
 * @property {Dip[]} dips
 */

/**
 * What the planner is asked. Amounts in dollars, `rate` and `step` in percent a year.
 * @typedef {object} PlanInput
 * @property {'value' | 'monthly' | 'years'} find  what to work out
 * @property {number} start    the starting amount
 * @property {number} put      the money put in so far, for "put in"
 * @property {number} monthly  the monthly amount; not used when it is what is worked out
 * @property {number} years    whole years; not used when time is what is worked out
 * @property {number} rate     the yearly return
 * @property {number} step     the yearly raise of the monthly amount
 * @property {number} goal     the value to reach; not used when the value is what is worked out
 */

/**
 * @typedef {object} PlanFacts
 * @property {number} end
 * @property {number} growth
 * @property {number} growth_share
 * @property {number} real
 * @property {number} income
 * @property {number} crash_year
 * @property {number} crash_before
 * @property {number} crash_after
 * @property {number} fee_lost
 * @property {number} extra100
 * @property {number | null} delay  dollars of value, or dollars more a month; null when there is nothing to delay
 */

/**
 * The planner's answer: dollars for a value or a monthly amount, months for a time, null when there is none.
 * @typedef {object} Plan
 * @property {PlanInput['find']} find
 * @property {number | null} answer
 * @property {number | null} low       the answer at the low return
 * @property {number | null} high      the answer at the high return
 * @property {number} low_rate
 * @property {number} high_rate
 * @property {number} months           until the end of the plan
 * @property {number} monthly          the monthly amount given or worked out
 * @property {number} put_in           money put in by then
 * @property {ProjectionRow[]} rows    the three paths, for the picture
 * @property {PlanFacts | null} facts  null when there is no answer
 */

export {};
