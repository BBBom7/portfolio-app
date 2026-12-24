# CapitalOS rules

Every rule the engine applies, in plain English. The code is in `engine/`, one module per rule. The app and the scheduled jobs both run it, so a screen and an alert can't disagree.

- Every example uses made-up funds (DEMA, DEMB and so on) and made-up amounts.
- Each rule names the test that proves it. Run them all with `npm test`.
- The engine reads no clock, network or storage. The current time and any typed amount are passed in. See "the clock is an input" in [month.test.js](engine/test/month.test.js) and "purity" in [run.test.js](engine/test/run.test.js).
- **Rules version: 2026-12-11.** Every engine result carries it as `rules_version`. Test: "every result carries the rules version" in [run.test.js](engine/test/run.test.js).
- The rules were carried over from the earlier tracker and checked against it field by field. The changes decided since then are dated in the change log at the end. Whole-engine cases are in [engine/test/golden/](engine/test/golden/) and run in [run.test.js](engine/test/run.test.js).

General information, not financial advice.

## Money, numbers and time

- Amounts are in US dollars. Nothing is rounded except where a rule below says so.
- A limit price is the latest price rounded to the cent. Shares are whole numbers, always rounded down.
- "This month" is the calendar month in Muscat (Asia/Muscat). Midnight in Muscat is 20:00 UTC the day before. Tests: "the month turns over at midnight in Muscat" and "due through the 7th, late from the 8th" in [month.test.js](engine/test/month.test.js).
- A missing or unreadable number counts as zero, unless a rule says otherwise.

**Buying session hours (display only).** On a day London trades, Today says "Opens today at HH:MM, Muscat time." before 14:30 London time and "Open now until HH:MM, Muscat time." from 14:30 to 16:15 London time. The Muscat times follow British Summer Time: 18:30 and 20:15 in winter, 17:30 and 19:15 in summer. The line shows only while a buy is due and today is a session inside the buying window. No order, dip, alert or amount depends on these hours. Module: [window.js](app/js/window.js). Tests in [window.test.js](app/test/window.test.js): "in winter the session is 18:30 to 20:15 in Muscat"; "in summer London is an hour ahead"; "the line and the moment it changes do not move with the seconds of the clock"; "the clocks change on the last Sunday of March"; "there is no session on a weekend or a London holiday".

**Next buy at today's prices (display only).** Decided December 16, 2026. Once the month is done (rule 5), Today names the next buying day, "Buy on 04 Jan", and shows the orders rule 6 would place for next month's monthly amount (the amount rule 5 shows once the month is done), sized on today's holdings at the latest stored closes. A price typed on an order ticket and a live price are not used. The orders can change until the window opens, as prices move. With no amount to place, only the day is shown; when no order fits, Today says so. Nothing is stored, and no order, dip, alert or amount depends on it. Modules: `nextBuy` in [model.js](app/js/model.js), `decide` in [today.js](app/js/views/today.js). Tests: "the next buy is rule 6 for next month's amount on today's holdings, at the stored closes; a typed ask changes nothing" in [model.test.js](app/test/model.test.js); "a month that is done looks ahead" in [screens.test.js](app/test/screens.test.js).

**A closed day in the window (display only).** Decided December 16, 2026. When a buy is first, due or part done on a day London is closed, from the 1st to the 7th, Today keeps "Buy now" (or "Buy the rest") and says under it "London is closed today. Next session Monday, 04 Jan 2027.", naming the next day London trades. A late month keeps its own line. Test: "a day London is closed inside the window" in [screens.test.js](app/test/screens.test.js).

**Live prices and live value (display only).** Decided December 16 and 17, 2026. The owner may publish a Google Sheet that uses Google's price function for each London line and the S&P 500; its address is kept in `prefs.json`, never in this repository. The phone reads it every two minutes while the app is open and sends nothing to it. A row in any currency but US dollars is left out. Google's prices run up to about 20 minutes late. The sheet writes each trade time on its exchange's own clock: London's for the funds, New York's for the S&P 500. On screen every live time is on the phone's clock.

1. A live price counts for an owned fund when it traded on a later date than the latest stored close. A fund without one keeps its last close.
2. The live day is the latest trade date among the prices that count. The live prices become one more day of the value line, dated the live day.
3. The value now is each owned fund's shares times its price now.
4. The gain overall is the value now less what was invested, fees included (rule 2). Its percent is of what was invested.
5. Today's move is rule 12's day move on that line: the value now, less the value at the last stored close, less what was paid in for purchases dated after that close. Its percent is of the value at the last close. A fund's part is its own value now, less its value at that close, less what was paid for it since.
6. Today's first tile is named "Today" while the live day is today in Muscat, "On 17 Dec" after midnight, and "Since the 15 Dec close" when the close it is told against is older than the London session before the live day. With no live day, rule 12's words.
7. The value says "Live at 19:13", the latest trade among the funds that count, or "Close on 16 Dec".
8. This month's move, behind the value, also ends on the live day.
9. Weights, gaps and the mix, orders and the next buy, dips, alerts and the weekly summary keep the stored closes. A live price goes into an order only when the owner taps "Use live price".

Example, with made-up figures: DEMA has 10 shares bought at $98.00 with a $2.00 fee, and DEMB 5 shares at $45.00 with a $2.00 fee: $1,209.00 invested. The 09 Feb closes are $100.00 and $50.00, a value of $1,250.00. The sheet says $102.00 and $49.00, traded at 08:55 London on 10 Feb. The value now is $1,265.00, today's move +$15.00 (+1.2%) and the gain overall +$56.00 (+4.6%). Had 1 DEMB share been bought on 10 Feb at $49.10 with a $2.00 fee, the value now would be $1,314.00, today's move +$12.90 and the gain overall +$53.90. A DEMA row dated 09 Feb does not count: DEMA keeps $100.00.

Module: [live-value.js](engine/live-value.js); the sheet in [live.js](app/js/live.js). Tests: [live-value.test.js](engine/test/live-value.test.js); "each row carries the moment it traded", "summer time" and "the time reads on the phone's clock" in [live.test.js](app/test/live.test.js); "the Today tile" in [views.test.js](app/test/views.test.js); the live value, before the open, an unreadable sheet, the order of Today's cards and Portfolio in [live.spec.js](e2e/live.spec.js).

## 1. Your funds

Module: [positions.js](engine/positions.js). Tests: [positions.test.js](engine/test/positions.test.js).

For every fund in the plan:

- **Shares** = starting holdings + every recorded purchase.
- **Value** = shares × latest price. A fund with no price has no value.
- **Invested** = shares bought × price paid + fees. Starting holdings carry no cost.
- **Average cost** = invested ÷ shares bought. **Gain** = value − invested. Both are blank when nothing was bought.
- **Weight** = value ÷ total value × 100. **Gap** = target − weight, in percentage points. **Gap in dollars** = target × total − value.
- **Status:**
  - "Not bought yet" when the whole portfolio is worth zero.
  - "Needs more" when the gap is 2 points or more.
  - "Above target" when the gap is −3 points or less.
  - "On target" otherwise.

Example: DEMA has a 50% target. It holds 10 shares at $110, worth $1,100 of a $1,550 portfolio. Its weight is 70.97% and its gap is −20.97 points, so it is "Above target". 8 of the shares were bought at $100 with a $2 fee: invested $802, average cost $100.25, gain $298.

Tests: "shares, value, cost, average cost and gain"; "weight, gap to target and gap in dollars"; "status boundaries are a gap of 2 points and of -3 points"; "Not bought yet"; "a missing price or quote gives no value".

## 2. Portfolio totals

Module: [summary.js](engine/summary.js). Tests: [positions.test.js](engine/test/positions.test.js).

- **Total** = the sum of every fund's value. **Invested** = the sum of every fund's invested amount. **Gain** = total − invested.
- **Day change** and **week change** in dollars = for each fund, its value now minus its value before its daily (or weekly) percent change.
- **Funds owned** = funds with more than zero shares. **Largest holding** = the owned fund with the highest value.
- **Live** = at least one fund reports a price feed mode, and every reported mode is streaming.

Example: a $1,100 fund that rose 10% today was worth $1,000 yesterday, so it adds $100 to the day change.

Tests: "totals, gain, day and week moves in dollars, largest holding"; "nothing owned"; "prices are live only when every reported feed mode is streaming".

## 3. Mix by sleeve

Module: [sleeves.js](engine/sleeves.js). Tests: [positions.test.js](engine/test/positions.test.js).

Targets, weights and values are added up for the three sleeves: Core, Growth and Theme. The display label of each sleeve is the owner's wording, so it is passed in; without labels, the sleeve keys are shown.

Tests: "targets, weights and values add up by sleeve"; "the caller can pass its own display labels".

## 4. Market mood

Module: [market.js](engine/market.js). Tests: [month.test.js](engine/test/month.test.js).

How far the S&P 500 is below its record high: (close ÷ record − 1) × 100.

| Reading | Mood |
| --- | --- |
| Above −10% | normal |
| −10% to above −20% | dip |
| −20% or lower | deep |
| Close or record missing | unknown |

Example: a close of 4,400 against a record of 5,000 is −12%, a dip.

The arithmetic is kept exactly as the earlier tracker did it. A close of exactly nine tenths of the record computes as −9.999999999999998 and reads as normal.

Tests: "normal above -10%, dip from -10%, deep from -20%"; "unknown when the close, the record or the index row is missing"; "the arithmetic is the old tracker's".

## 5. What to do now

Module: [month.js](engine/month.js). Tests: [month.test.js](engine/test/month.test.js).

- **First month** = no purchase dated before this month and no starting holdings.
- **Monthly amount** = the owner's own monthly amount when it is above zero, otherwise the setting.
- **This month's plan** = the first-buy amount in the first month, the monthly amount in every later month.
- **Spent** = this month's purchases: shares × price + fees. Dip-bonus purchases are not counted.
- **Left** = plan − spent, never below zero.
- **Minimum order** = the setting, or $250 when it is missing.

| State | When |
| --- | --- |
| first | first month, nothing recorded this month |
| due | later month, nothing recorded this month, day 1 to 7 |
| late | later month, nothing recorded this month, day 8 onward |
| partial | something recorded this month and at least the minimum order is left |
| done | something recorded this month and less than the minimum order is left |

- **Amount shown** = what is left; once the month is done, the monthly amount for next month.
- **Bonus used** = a dip-bonus purchase is recorded this month.
- **Market mood** is carried along as context. **One sizing rule** (decided December 11, 2026): there is no separate market-wide extra. Dip watch (rule 7) is the only rule that suggests extra money; a deep market still lifts the top of its range to 100%.
- The day, the last day of the window (the 7th), next month's window and the last purchase date are spelled out in American English.
- Purchases without a YYYY-MM-DD date are ignored by this rule.

Example: the plan is $1,000 and the minimum order is $200. After a purchase of 3 shares at $100 with a $2 fee, $698 is left: part done. With $801 spent, $199 is left: done.

Tests: "first when nothing was owned before this month"; "due through the 7th, late from the 8th, by the date in Muscat"; "part done while at least the minimum order is left, done below it"; "the minimum order is $250 when the setting is missing"; "a dip-bonus purchase does not count toward the plan"; "the owner's own monthly amount wins"; "carries the market mood as context, and sizes no market-wide extra".

## 6. Your orders

Module: [orders.js](engine/orders.js). Tests: [orders.test.js](engine/test/orders.test.js).

Splits the money across the funds furthest below target, in as few orders as possible.

1. **Money** = a typed amount when one is given, otherwise this month's plan.
2. **Usable** = money × (1 − cushion). The cushion is a percent setting: 0.25 means 0.25%.
3. **Holdings used** = holdings at the start of the month: shares recorded this month are taken out (dip-bonus purchases stay in). With a typed amount, today's holdings are used as they are.
4. **Gap** of each fund with a price = target × (portfolio + money) − its value. Only funds with a gap above zero are candidates, largest gap first.
5. **Number of orders:** start from the most orders the money allows (money ÷ minimum order, rounded down, at least one) and work down. For each count, take the funds with the largest gaps, take one fee per order off the usable money, and split the rest in proportion to the gaps. Accept the first count where every order is at least the minimum order and at least the price of one share. A single order is always accepted.
6. **Shares** = each order's dollars ÷ price, rounded down.
7. **Spare cash** = usable − fees − cost of the shares. It buys one more share at a time, in gap order, while any fund's price fits.
8. **Left out:** a fund already recorded this month (not as a dip bonus) is dropped from the list, so the list stays put as orders fill. This doesn't apply to a typed amount.
9. **Limit price** = latest price rounded to the cent. **Cost** = shares × limit price.

Example: $1,000 to invest, a 0.25% cushion, $3 a trade and a $250 minimum. Nothing is owned and the targets are 50%, 30% and 20%. Usable is $997.50 and the gaps are $500, $300 and $200. Three orders would give the smallest only $197.70, under the minimum. Two orders split $991.50 into $619.69 and $371.81. At $100 and $50 a share that is 6 shares and 7 shares.

**Order totals:** amount (the typed amount, otherwise the amount shown in rule 5), cost of the orders at their limit prices, fees (fee per order × orders), and what is left (never below zero).

Tests: "fewest orders that each meet the minimum, after the cushion and the fees"; "spare cash buys extra whole shares"; "shares round down, and the limit price is the latest price to the cent"; "the cushion and the fee come off before shares are sized"; "the minimum order decides how many orders there are"; "an order must also cover at least one share"; "money goes to the funds furthest below target"; "funds already recorded this month are left out"; "a typed amount is sized on today's holdings"; "totals never show less than zero left".

## 7. Dip watch

Module: [dips.js](engine/dips.js). Tests: [dips.test.js](engine/test/dips.test.js).

Funds that have dropped enough to be worth optional extra cash, graded by how unusual the drop is for that kind of fund.

**Thresholds** for the one-month drop, in percent:

| Sleeve | Good price | Very good price | Exceptional price |
| --- | --- | --- | --- |
| Core | 7 | 12 | 18 |
| Growth | 10 | 15 | 22 |
| Theme | 12 | 20 | 30 |

- A three-month drop of 1.5 times the threshold also counts: for a Theme fund, 18%, 30% and 45%.
- The level is the highest one that either drop reaches. A drop exactly on a threshold counts.
- **Which drop set the level** (decided December 11, 2026): each dip records it. It is the one-month drop when that reaches the level, including when both do; otherwise the three-month drop. Alerts show that figure, and it is logged so the 1.5 multiplier can be reviewed in March 2027.
- A sleeve the table doesn't know is graded as Theme.
- **Left out:** a fund that is "Above target" and a fund with no price.
- **On this month's orders** (decided December 11, 2026): a fund on this month's order list still shows. It is marked as on the orders, and the app and the alert say "It's also on today's orders: consider adding $X to that order."
- **One bonus a month:** once a dip-bonus purchase is recorded this month, only an exceptional price still shows.

**Suggested optional extra**, as a share of the monthly amount, rounded to the dollar:

| Level | Range |
| --- | --- |
| Good price | 25% to 50% |
| Very good price | 50% to 75% |
| Exceptional price | 75% to 100% |

- When the market mood is deep, the top of every range is 100%.
- **Cap** (decided December 11, 2026): an extra buy may not take the fund past twice its target weight. With the target t as a fraction, portfolio value V and fund value F, the most it can take is (2 × t × V − F) ÷ (1 − 2 × t).
  - The top of the range becomes the lower of the top and the cap rounded down to the dollar. The low end becomes the lower of the low end and that capped top.
  - **Under $150 at the capped top, no extra is suggested.** The fund still shows with its level, marked "no extra: near 2× its target", and alerts skip it. The floor also applies when the range is under $150 before any cap, which takes a monthly amount under $300 (confirmed December 11, 2026).
  - There is no cap when twice the target is the whole portfolio or more (a target of 50% or above).
  - While the portfolio is empty the cap is zero, so nothing is suggested.
  - A fund whose target or value can't be read gets no extra.
  - The cap is worked out in ordinary floating-point arithmetic and then rounded down, so a cap that is a whole dollar on paper can come out one dollar lower.
- **Limit price** = latest price rounded to the cent. **Shares** = dollars ÷ limit price, rounded down, for each end of the range.
- **Order:** strongest level first, then the larger one-month drop.

Example: DEMC is a Theme fund at $33.336, down 30% in a month: an exceptional price. With a $1,000 monthly amount the range is $750 to $1,000. At a $33.34 limit that is 22 to 29 shares.

Cap example: DEMA has a 25% target and holds $400.50 of a $1,500 portfolio. The cap is ($750 − $400.50) ÷ 0.5 = $699, so a range of $500 to $750 becomes $500 to $699. If it held $425.50 of a $1,000 portfolio, the cap would be $149 and no extra would be suggested.

Tests: "one-month thresholds by sleeve, at the threshold and just under it"; "a three-month drop counts at 1.5 times the one-month threshold"; "a sleeve it does not know is graded as a theme fund"; "suggested extra is 25-50%, 50-75% and 75-100%"; "amounts are rounded to the dollar"; "a deep market lifts the top of every range to 100%"; "after this month's bonus is used, only an exceptional dip still shows"; "a fund above its target, or without a price, is never suggested"; "a fund on this month's orders still shows, marked as on the orders"; "strongest level first, then the larger one-month drop"; "extra-buy cap: the most a fund can take before it passes twice its target weight"; "a range under the cap is unchanged"; "the top of the range comes down to the cap, in whole dollars"; "when the cap is under the low end, both ends are the cap"; "under $150, no extra is suggested"; "a fund already past twice its target gets no extra"; "no cap when twice the target is the whole portfolio or more"; "nothing is suggested while the portfolio is empty, or when the range itself is under $150"; "a fund whose target or value cannot be read gets no extra, never an uncapped one"; "set_by: the one-month drop when it reaches the level, otherwise the three-month drop".

## 8. Projection

Module: [projection.js](engine/projection.js). Tests: [projection.test.js](engine/test/projection.test.js).

An illustration of steady investing, not a forecast.

- **Start** = today's total, plus the amount still to invest this month unless the month is done.
- **Monthly amount** = a typed amount when above zero, otherwise the monthly amount from rule 5. A yearly step-up of 0%, 3% or 5% raises it at the start of each year after the first.
- **Years** = 10, 20 or 30. Anything else means 20, and any other step-up means 0%.
- Three paths grow at 4%, 7% and 10% a year, compounded monthly, with the monthly amount added at the end of each month.
- **Middle return** (decided December 18, 2026) = 5%, 7% or 10% a year; the low and high paths are 3 points either side (2%, 5%, 8% or 7%, 10%, 13%). Anything else means 7%, so a run that gives none is the 4%, 7% and 10% above. Long-run evidence for the choice, checked on December 18, 2026: J.P. Morgan's 2026 assumptions put US large caps at 6.7% a year over 10 to 15 years; Vanguard's 2026 outlook puts US stocks at about 4% to 5% and stocks outside the US at about 5% to 7%; the S&P 500 returned about 10% a year from 1928 to 2025, dividends reinvested.
- **Put in** = invested so far, plus the amount still to invest, plus every future monthly amount.
- **Real** = the middle path ÷ 1.025 for each year: its value in today's money at 2.5% inflation.

**Facts drawn from it:**

Each fact below is on the middle path, 7% unless another middle return was chosen.

- Growth = the middle path's end value − put in, and its share of the end value.
- Monthly income = 4% of the end value a year ÷ 12.
- Milestones = the first year the middle path reaches $100,000, $250,000, $500,000 and $1,000,000.
- Crash check = the middle path halfway through, and 35% lower.
- Fee drag = the same plan at the middle return against that return − 1.85% a year.
- An extra $100 a month = its value at the middle return over the same years.

Example: $10,000 today and $500 a month for 20 years reaches about $300,900 on the 7% path. It passes $100,000 in year 10 and $250,000 in year 18.

**On screen** (presentation only; decided December 18, 2026, and changed December 24, 2026). Portfolio's projection card shows the three paths over 20 years with each path's return, and opens the investment planner (rule 14), which took the place of the projection's own sheet.

Tests: "twenty years by default"; "grows at 4%, 7% and 10% a year, compounded monthly"; "put in adds twelve monthly amounts a year; real removes 2.5% inflation a year"; "money still to invest this month is counted from the start, unless the month is done"; "the yearly step-up raises the monthly amount each year"; "only 10, 20 or 30 years and step-ups of 0, 3 or 5% are accepted"; "growth, income, milestones, crash check, fee drag and the value of an extra $100 a month"; "a middle return of 5% or 10% moves all three paths, 3 points apart; anything else is 7%"; "projection facts follow the middle return they are given, and are the 7% facts without one".

## 9. Performance math

Module: [performance.js](engine/performance.js). Tests: [performance.test.js](engine/test/performance.test.js). Decided December 11, 2026.

The one-month and three-month changes that Dip watch reads are worked out from stored daily prices:

- **Change** = (latest close − open of the trading day 30 calendar days back) ÷ that open × 100. Three months uses 90 calendar days. Negative means down.
- **Trading days** are weekdays that aren't on the holiday list. The list is passed in.
- The day 30 (or 90) days back can be a weekend or a holiday, so the rule returns three readings of it:
  - **nearest:** the trading day nearest that date; when two are equally near, the earlier one;
  - **on or before:** the last trading day on or before it;
  - **on or after:** the first trading day on or after it.
- A reading whose day has no stored open has no change. With no close at all there are no readings.
- The price job uses **nearest**. Decided December 12, 2026. The other two readings are still returned, so they can be compared.
- **The price charts say the same** (display only, decided December 17, 2026). The change under a fund's chart is this rule's nearest reading: 30 days back for 1M, 90 for 3M and 365 for 1Y, so the chart and the one- and three-month change under it agree, and agree with Dips. For the S&P 500's chart, the weekdays with no stored row count as its holidays. A reading with no change shows no figure. Module: `rangeChange` in [prices.js](app/js/prices.js). Tests: "a range's change is rule 9" in [prices.test.js](app/test/prices.test.js); "a fund's page says the same one- and three-month change as Dips and the engine do" in [prices.spec.js](e2e/prices.spec.js).
- **A fund's own page** (presentation only; decided December 18, 2026). The price change over each period on a fund's page is this rule's nearest reading: 7 days back for 1W, 30 for 1M, 90 for 3M, 182 for 6M, 365 for 1Y, and back to January 1 for the year to date. A period that starts before the fund's record does is not shown. The 52-week range beside them is the lowest and the highest close of the last 366 days, or of the whole record when it is shorter, which the page then says. None of these is a rule: no order, dip or alert reads them. Module: [figures.js](app/js/figures.js). Tests: "each period's change is rule 9's", "a period longer than the record is not offered" and "the range over the last year" in [figures.test.js](app/test/figures.test.js).

Example: the latest close is 90 on Wednesday, March 31, 2027. Thirty days back is Monday, March 1, which opened at 100: a change of −10%. From Tuesday, March 30, thirty days back is Sunday, February 28: "on or before" is Friday, February 26, while "nearest" and "on or after" are Monday, March 1.

Tests: "trading days are weekdays that are not on the holiday list"; "the latest close against the open of the trading day 30 calendar days back"; "when the day 30 back is in a weekend, the three readings differ"; "holidays come from the list passed in"; "90 calendar days back, across a holiday and a weekend"; "a missing bar or open gives a reading with its date and no change"; "the latest close is the newest bar with a close"; "no close, no readings"; "a reading is empty when no trading day can be found on that side".

## 10. Alert text

Module: [alert-text.js](engine/alert-text.js). Tests: [alert-text.test.js](engine/test/alert-text.test.js). Decided December 11, 2026; the wording since December 17, 2026.

One engine result gives the notification of a dip alert and the full text kept in the alert log. The Dips screen reads the same result. The words say what happened and what to do with it, in that order (B, December 17, 2026), and carry no advice line: Info keeps it.

**Which funds are named**

- **New or deeper only.** The alert state stores the month, each fund's highest alerted level and the deepest market level alerted. Within that month a fund is named again only at a higher level. A new month in Muscat starts fresh.
- A fund with no extra to suggest (rule 7, the $150 floor) is skipped.
- **At most two funds,** strongest level first, then the larger one-month drop. Funds held back by this limit are still new, so the next alert names them.
- Nothing new means nothing is sent.

**The S&P 500's level** is recorded in the state when the market mood is a dip or a deep dip and this month's alerts haven't recorded that level yet. It never sends an alert without a fund (confirmed December 11, 2026), and since December 17, 2026 the text doesn't name it.

**The notification**

- **Title:** the first fund and the drop that set its level (rule 7), in whole percent: `DEMA dipped 13% in a month` or `DEMA dipped 31% in 3 months`.
- **Body:** for a very good price, `A very good price. ` first; for an exceptional one, `An exceptional price, rare for this fund. ` first. Then:
  - usually: `Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.`
  - for a fund on this month's orders: `Optional: add 12 to 25 shares to today's DEMA order, spare cash only.`
  - with a second fund: ` DEMB dipped too: buy one of the two at most.`
- **Shares:** `1 share`; `18 shares` when both ends of the range buy the same number; `up to 1 share` when the low end buys none; otherwise `12 to 25 shares`. When even one share costs more than the top of the range: `Optional extra buy: one share costs $400.00, more than the $300 suggested.`
- **A tap opens Dips:** the alert's address is the app's with `#dip-alert`. The app reads it once, through the unlock, and otherwise opens on Today as before.

**Full text** (the alert log): one line for each fund, `{title}. {what to do}`, then `Buy one of the two at most.` with two funds, a blank line and the app's address.

**State stored after sending:** the month, every fund alerted this month at its highest level, the deepest market level alerted, and the rules version. It also keeps the day the buy-day reminder last went out.

**Buy-day reminder** (decided December 15, 2026, with the dip alerts; wording December 17, 2026). One short notification on a day London trades, while this month's buy is still to do. It goes in the morning run, after the dip alert, and carries the planned total and the number of orders, and no fund, price or limit.

- **When:** the month is first, due or part done (rule 5), the day in Muscat is a London trading day (rule 11), and none went out today. Not when the month is done or late, not on a weekend or a London holiday, and not when nothing is left to buy.
- **Text:** title `Buy day: 2 orders, $800`; body `Place them in IBKR between 18:30 and 20:15 today. The order tickets are in the app.` The times are London's 14:30 to 16:15 on Muscat's clock that day: 17:30 to 19:15 while London is on summer time. One order reads `1 order` and `Place it`; with no order the title is `Buy day: $800`. When part done: title `Buy day: $240 still to place`, body `Place the rest in IBKR between …`.
- **Remembered:** the day it went out, so the same morning never sends twice.

**Weekly summary** (decided December 15, 2026; wording December 17, 2026). One notification on Saturday morning from the same engine result. The title says whether there is anything to do; the body gives the value and the week's move (rule 12), the next buy, the dips open, and the jobs or the phone only when one needs the owner. Example, made up:

```
Nothing to do this week
Portfolio $12,346, +$70 this week. Next buy Mon 01 Mar. 2 dips are open if you have spare cash.
```

- **Title:** `Nothing to do this week` once the month is done (rule 5); otherwise `This month's buy is still to do`, and the body says `$1,000 to place in 2 orders.` in place of the next buy.
- **Next buy** is the first London trading day of next month. **Dips open** counts the dips with an extra to suggest (rule 7); none, nothing is said.
- **Said only when it needs the owner:** `2 morning price runs were late or missing this week. Keep your PC on overnight: it starts them.` (a slot counts when no run that finished started before 12:00 Muscat time on its own day; a run started by GitHub's schedule and one started by the outside starter count alike; with no run log, nothing is said); `Prices for DEMA could not be updated.` (the funds the last price run could not refresh); and, from 30 days before the phone's GitHub token ends, `Your phone's GitHub key ends in 12 days. Make a new one before then.` (or `ends today`, or `ended 3 days ago`).
- **Once a week:** the day it went out is kept, so a second run in the same Monday-to-Sunday week, by the schedule or the outside starter, sends nothing.

Tests for the reminder and the weekly text: "reminder" in [reminder.test.js](engine/test/reminder.test.js) and "weekly" in [weekly.test.js](engine/test/weekly.test.js); for the job: "health" and "weekly" in [weekly.test.mjs](job/test/weekly.test.mjs).

Example, from the golden case "later month, buy due, three dips":

```
DEMC dipped 16% in a month
A very good price. Optional: add 2 to 3 shares to today's DEMC order, spare cash only. DEME dipped too: buy one of the two at most.
```

Tests: "a good price, as the notification and as the log keeps it, with no advice line"; "the title shows the drop that set the level, in whole percent"; "the level adds a few words only when it is rarer than a good price"; "the shares read as a count, a range or an upper end"; "a fund on this month's orders says to add to that order"; "prices use thousands separators and two decimals"; "at most two funds, strongest first, and the second is named as the other choice"; "a fund with no extra to suggest is skipped"; "nothing to send gives no text and no state to store"; "no-repeat: in the same month a fund is sent again only at a higher level"; "no-repeat: a new month starts fresh"; "no-repeat: funds held back by the two-fund limit are sent by the next alert"; "market: the S&P 500 level is kept in the state once a month, and the text no longer names it"; "market line: context only, so it never sends an alert by itself"; "state after sending"; "built from a real engine result on the made-up portfolio"; for the tap, "a tap on a dip alert opens Dips" in [alerts.spec.js](e2e/alerts.spec.js).

## 11. Prices and validation

Code: [job/](job/). Tests: [job/test/](job/test/). Decided December 11, 2026. These rules belong to the price jobs, not the engine.

**Sources.** A first source gives each fund's daily open, high, low, close and volume, its currency, and the S&P 500. A second source gives closes only, to cross-check the funds. It has no currency and no S&P 500.

**Trading days** are weekdays that aren't on the London holiday list, [job/holidays-london.json](job/holidays-london.json), which names its official source and covers 2026 to 2028. A day's close is expected from 17:00 London time. Example: on Monday, May 3, 2027, a holiday, the latest close expected is still Friday, April 30. The S&P 500's day counts only from 20:00 New York time, four hours after its close (decided December 17, 2026; from 16:00 before that): the source gives the index's day while New York still trades, and its quotes run about 15 minutes late, so a read at 16:10 gives a price from minutes before the close. A run before 20:00 asks for the index up to the day before, so an unfinished day is never stored and never raises the record. The night run therefore stores the funds' day and the index's day before; the morning run, at 21:40 in New York (22:40 in summer), stores the index's day. The index is missing for a run only up to the last day it may store, and it is stale only when it is more than one trading day behind that. Example: the night run at 21:10 London on Thursday, March 4, 2027 (16:10 in New York) stores the funds' March 4 closes and the index's March 3 close; the morning run at 06:40 Muscat on Friday, March 5 (21:40 on March 4 in New York) stores the index's March 4. A run that starts late, at 17:57 London on Thursday (12:57 in New York), also stores the index's March 3.

**Run slots** (decided December 12, 2026, built December 15, 2026). Each run started by GitHub, by its schedule or by the outside starter, serves a slot: the latest scheduled time not after its start, 21:10 London time on weekdays for the night run and 06:40 Muscat time Monday to Saturday for the morning run. The run log records each run's slot, its delay and whether it finished. A run whose slot another run of the same job already finished asks for nothing and writes nothing, so GitHub's own run, arriving hours late, changes nothing once the starter's run is done. A run that failed in every request leaves its slot open. A run started on a computer has no slot and always runs. Example: the starter's morning run starts at 06:41 Muscat time and finishes; GitHub's run for the same 06:40 slot starts at 21:40 and stops at once, though a newer close is out by then. One second before a slot, a run still belongs to the slot before, so the starter fires a minute after each slot.

**Only what is missing is asked for.** A fund that already has the expected close is not requested, so a repeat run costs nothing. The index trades on its own calendar: on a day it is closed and London is open, it is asked for once per run.

**Call limits** per day, counted in UTC as the sources count them: 20 for the first source and 25 for the second. The very first load, with no history at all, may use one call more for each series. When calls run short, the index goes first and the rest wait for the next run.

**Stored history.** About 400 calendar days of `[date, open, close, source]` for each fund and the index. Whole bars, `[date, open, high, low, close, volume, source]`, are also kept for each and never trimmed. When the source later gives a different value for a day, both rows are kept. The day is listed for review only when its close moved by a cent or more: in the run that sees the change, and for two weeks of newer days after that. A revised open, high, low or volume, or a close that only gains digits below the cent, is logged and not reviewed. Example: a low of 95.38 revised to 94.0403, with the close 95.56 both times, is logged; a close of 95.56 revised to 95.61 is reviewed; a close of 5046.57 that comes back as 5046.5723 is logged. A bar with no high or low is kept with blanks, and its close counts as usual.

**Split adjustment.** Prices are adjusted for splits and not for dividends (confirmed December 11, 2026). The first source adjusts only a separate close column, for both, so a day-to-day step of at least one third in that column is read as a split and applied to the open, high, low and close; such rows are marked `eodhd+split`. When a split happens, the whole year is read again; days already stored are not judged again. Example: a two-for-one split turns an earlier close of 100 into 50.

**Stale.** A fund keeps its last value and is stale when its request failed, when it isn't quoted in USD, or when the expected close is missing. Currency is checked when a fund is new and again after a week.

**Held.** A one-day move of more than 20% in a fund waits for the next run, which accepts it if the source still gives the same close (within 0.5%). It is accepted at once when the stored S&P 500 moved more than 5% that day (a held index value doesn't count). The night run does not have the index's day yet, so on the night of a crash the fund is held and the morning run, which stores the index's day first, accepts it. A one-day move of more than 10% in the S&P 500 waits the same way. The first load of a series holds nothing and logs its large moves. Example: DEMA closes at 100, then the source says 75. The stored close stays 100 until a second run reads 75 again.

**Review.** When the two sources' latest closes are more than 0.5% apart, the fund is marked for review. A missing second close is logged and is not an error. Example: 100.00 against 100.60 is marked; 100.00 against 100.40 is not.

**No alert** from a fund that is stale, held, or marked by the cross-check. Only the cross-check stops an alert (decided December 15, 2026, Phase 4 question O4): a revised bar names a past day whose close the source changed, and it stays listed for two weeks of newer days, but today's figures use the latest close, which the cross-check already compares with the second source. The Dips screen and the rule sheet say the same. Tests: "only a cross-check review stops an alert" and "the rule sheet says what the job does" in [screens.test.js](app/test/screens.test.js).

**S&P 500 record.** The record high is stored once, from a starting value kept with the data, and raised whenever a stored close exceeds it. It is never lowered, and a held close doesn't raise it. Example: a record of 5,500 stays through closes of 5,000 and becomes 5,600 after a close of 5,600.

**Which reading of rule 9 the jobs use:** nearest, the trading day nearest the date. Decided December 12, 2026.

Tests: "run slots" (six tests); "the close of a trading day is expected from 17:00 London time"; "the S&P 500 day waits until it is final"; "the S&P 500 day counts from 20:00 New York"; "a London holiday: no fund is missing, so only the index's last final day is asked, once"; "month end"; "holidays: over Christmas the last close stays the expected one"; "a repeat run costs nothing and changes nothing"; "call budget" (four tests); "bars: a repeat adds nothing; a different value for a stored day is kept beside the first"; "bars: a missing high or low is stored as null and reported"; "bars: a revised low and volume with the same close is kept beside the first and reported, but is not a change"; "bars: a close that moves is a change, even after a revision that left it; one that only gains digits below a cent is not"; "a revised low and volume with the same close is kept and logged, and puts nothing under review, then or later"; "split adjustment" (three tests); "a split: stored days are re-adjusted"; "a split after an earlier large move"; "every day whose bar changed in a run is listed for review"; "a failed fund keeps its last value and is stale"; "a fund that is not in USD is not fetched"; "currencies are checked again after a week"; "held" (five tests); "S&P 500 plausibility"; "cross-check" (three tests); "the S&P 500 record is raised by a higher close and never lowered".

## 12. Value moves

Module: [moves.js](engine/moves.js). Tests: [moves.test.js](engine/test/moves.test.js). Decided December 12, 2026; moved from the app into the engine on December 15, 2026, so the phone and the weekly summary agree.

The portfolio's value on each day there is a price is the shares held that day times that day's close, from the first day something is owned; a fund with no bar on a day keeps its last close. A purchase counts at its cost, fees included, from its date.

**A move** is the change in value between two stored closes, less what was paid in for purchases made after the first of them. It is worked out over three spans, each against the last close before it began:

| Span | Compared with |
| --- | --- |
| Today | the close before the last one |
| This week | the last close before that Monday (a week is Monday to Sunday) |
| This month | the last close before the 1st of the month |

A span with no earlier close to compare against has no move. A purchase made on the day a span is measured from (the last close before it began) is already in that day's value, so it is not counted as money paid in; a purchase on any later day of the span is.

Example, with made-up closes: the value is $1,120 on Friday the 5th and $1,690 on Wednesday the 10th, and $500 was paid in on the Tuesday. The week's move is 1,690 − 1,120 − 500 = +$70.

Tests: "the day's move and the month's move are what the value changed by, less what was paid in"; "a purchase on the last day is not counted as a gain"; "the week's move" (three tests); "the week crosses a month end"; "the value line".

**What Today calls them** (decided December 16, 2026). Both moves end on the latest stored close, so the day's move says "today" only when that close is dated today in Muscat, and names the close otherwise: "on 15 Dec". The month's move says "this month" only when the close is in today's month, and names the close's month otherwise: "in December". The sheet behind each figure is titled with the same words. Example, with made-up figures: on Saturday, January 2, with December 31 the latest close, Today says "+$5.00 on 31 Dec" and "−$80.00 in December". Since December 17, 2026 the day's move is Today's first tile, named as "Today" or "On 15 Dec", and the month's move is in the sheet behind the value, as "This month" or "In December"; with live prices that count, both end on the live day ("Live prices and live value", above). The tests are in [views.test.js](app/test/views.test.js): "the day's move says "today" when its close is dated today"; "over a weekend"; "on a London holiday"; "from the 1st to the 3rd"; "on the 1st to the 3rd"; "at year end"; "every month is named in full".

**The gain line** (presentation only; decided December 18, 2026). Today's gain line is the value less the money put in, close by close. The move shown for a range (the last 5, 22 or 66 closes) is the move above, "less what was paid in", and for the whole record it equals the overall gain. The ranges are offered only once the record is longer than a month (more than 23 closes); up to a month of closes the line is drawn straight from close to close with a dot on each, and it takes the color of where it ends (B, 18 Dec 2026). Tests: "no range is offered until the record is longer than a month, and then none as long as the record" and "up to a month of closes the line is straight with a dot on each close; longer, it is a smooth line". Its geometry is in [chart.js](app/js/chart.js); the tests are in [chart.test.js](app/test/chart.test.js): "the whole record starts from nothing held, so its move is the overall gain"; "a shorter range starts on the close that many closes back".

## 13. Alert delivery

Code: [job/alerts.js](job/alerts.js), [job/webpush.js](job/webpush.js), [job/weekly.mjs](job/weekly.mjs). Tests: [job/test/](job/test/). Decided December 12 to 15, 2026. These rules belong to the jobs, not the engine.

**Switch.** The jobs send only when `ALERTS` is set. `off` (the default) sends and writes nothing. `log` works the alerts out and logs each as one that would be sent, counting it as used, and sends nothing. `send` sends them. The app's address (`APP_URL`) must be set, so a tap on a notification opens the app.

**What goes out.** The morning run builds the dip alert and then the buy-day reminder (rule 10) from the same engine result as the Dips screen, after taking out every fund the price job stopped (rule 11). It sends them to the one subscription in `data/push.json`, which the phone writes. The weekly summary has its own workflow and the same sender. Each notification is one message in the declarative Web Push format: the title, the text, the tag and the address a tap opens (the app, or Dips for a dip alert). iOS 18.4 and later show it by themselves; earlier versions hand it to the app's service worker, which shows it as it came. Messages are encrypted and signed on Node's own crypto (RFC 8291 and RFC 8292), checked against the RFC's worked example.

**Used up only when delivered.** In `send` mode a message the push service refuses (any answer but success) is not used up: the alert state keeps its old levels and the next run tries it again. In `log` mode every message counts as used. With no subscription, or no keys, a message is logged as one that would be sent and is not used up.

**An ended subscription.** An answer of 404 or 410 means the phone's subscription has ended. The job stops sending, sets the subscription in `data/push.json` to none, and flags `data/alerts.json` with the day and the answer, so the app shows "Expired" under Alerts. When the owner turns alerts on again, the phone stores a newer subscription and the flag no longer counts; the next run clears it.

**The log.** Each message, sent or not, adds one entry to `data/alert-log.json` with its date, kind, what became of it (sent, would-send or failed), the title and the text as the phone showed them, the rules version, and for a dip alert each fund's level, the drop that set it, the amounts, the shares and the limit. The log holds no push address and no key.

**A late run.** A late scheduled run whose slot another run already finished stops before anything is sent (rule 11), so no alert goes out twice.

Tests: "plan", "deliver", "next state" and "the log" in [alerts.test.mjs](job/test/alerts.test.mjs); the runs in [run-alerts.test.mjs](job/test/run-alerts.test.mjs); the encryption and signature tests in [webpush.test.mjs](job/test/webpush.test.mjs); "golden" in [golden-alert.test.mjs](job/test/golden-alert.test.mjs).

## 14. Investment planner

Module: [planner.js](engine/planner.js). Tests: [planner.test.js](engine/test/planner.test.js). Decided December 24, 2026.

Steady monthly investing, asked one of three ways. An illustration, not a forecast, and not advice.

- Money grows as in rule 8: a steady yearly return, compounded monthly, with the monthly amount added at the end of each month and raised by the yearly raise at the start of each year after the first. For every choice the two share, the planner's figures are the projection's.
- **Value** = the value after the years given.
- **Monthly amount** = (goal − what the starting amount grows to) ÷ what $1 a month grows to, rounded up to the next whole dollar. With a yearly raise it is the first year's amount. It is $0 when the starting amount reaches the goal by itself.
- **Time** = the first month the value reaches the goal: none when it is already there, and "50+ years" when it is not reached in 50 years.
- Each answer is also given at a return 3 points lower, never below 0%, and 3 points higher.
- **Put in** = the money invested so far plus every monthly amount until then. When the starting amount is typed, that amount takes the place of the money invested so far.
- Not counted: taxes, order fees, and the difference between a steady return and a real market's ups and downs.

**What it means**, on the return chosen: growth = value − put in, and its share of the value; today's money = value ÷ 1.025 for each year; income = 4% of the value a year ÷ 12; an extra $100 a month = what it grows to; a start one year later = the value it costs, or how much more a month the goal then needs; a 35% fall = the value halfway, then 35% lower; fees = the value less the same plan at 1.85 points less a year.

Example: $10,000 today, a goal of $500,000 in 20 years and 7% a year. The $10,000 grows to $40,387 and $1 a month to $520.93, so the goal needs ($500,000 − $40,387) ÷ $520.93 = $882.30, which is $883 a month.

**On screen.** "Planner" at the top of Portfolio, or the projection's card, opens it as a page. It opens on the portfolio's value now with any amount still to invest this month, the monthly amount from rule 5, 20 years, 7% a year, no raise, and as its goal the first of $100,000, $250,000, $500,000, $1 million, $2 million, $5 million and $10 million above what that reaches in 20 years. A tile chooses the figure the ruler turns, and a tap on the chosen tile types it; a figure typed past the ruler's ends leaves the ruler without its needle. Limits: $0 to $100,000 a month, 1 to 50 years, 0% to 15% a year, a raise of 0% to 25%, a goal of $1,000 to $100 million and a start of up to $100 million. What is changed is kept while the app is open, "Reset" puts it back, and nothing is stored. The words and limits are tested in [planner.test.js](app/test/planner.test.js) and the page in [planner.spec.js](e2e/planner.spec.js).

Tests: "a value after some months is the annuity formula, the monthly amount added at each month's end"; "the yearly raise lifts the monthly amount at the start of each year after the first"; "\"value\" gives the projection's own figures for every choice the two share"; "\"monthly\" is the smallest whole-dollar amount that reaches the goal in the years given"; "with a raise, \"monthly\" is the first year's amount"; "a goal the starting amount reaches by itself needs nothing a month"; "\"years\" is the first month the middle path reaches the goal"; "a goal already reached takes no time, and one not reached in 50 years has no answer"; "the low path is never below no growth at all"; "what it means: growth, today's money, income, a fall halfway and fees"; "a start one year later costs value, or a larger amount each month".

## Change log

Rule changes since the carry-over, each with the date it was decided.

| Decided | Rule | Change |
| --- | --- | --- |
| December 24, 2026 | 14. Investment planner | **New rule** (B: "a systematic investment planner in the app so i can calculate"). A value, a monthly amount for a goal, or the time a goal takes, with any figure typed. Before: the projection's sheet gave a value only, from fixed choices of years, return and raise; the planner takes its place. Rule 8, the card, the jobs and the oracle parity are unchanged. |
| December 18, 2026 | 8. Projection | **Middle return** (B: "is it really only 3-5%? ... i expected more"). The projection sheet may run the middle path at 5%, 7% or 10% a year, with the low and high paths 3 points either side, and every fact follows it. Before: always 4%, 7% and 10%. With no middle return given it is unchanged, so the app's card, the jobs and the oracle parity are the same. The sheet now says each path's return, because the 0%, 3% and 5% step-up of the monthly amount was read as the return. |
| December 17, 2026 | Display only; 12. Value moves | **Live value** (B). Today and Portfolio show the value, today's move and the gain overall at the owner's live prices that traded after the latest stored close, and say which prices: "Live at 19:13" or "Close on 16 Dec". Today shows the two as tiles; the month's move is behind the value. Live times are on the phone's clock. Before: every figure was at the last stored close, the gain overall was one tap away on Today, and live times were the exchange's clock. No order, dip, alert or summary changes. |
| December 11, 2026 | 7. Dip watch | **Extra-buy cap.** The suggested extra can no longer take a fund past twice its target weight, and no extra is suggested under $150. Before: no cap. |
| December 11, 2026 | 7. Dip watch | **Merge with this month's orders.** A fund on this month's order list is no longer hidden; its dip is marked as on the orders. Before: hidden on the screen, shown in the alert. |
| December 11, 2026 | 5. What to do now | **One sizing rule.** The separate market-wide extra is gone; the S&P 500 reading stays as context. Before: an extra of 50% of the monthly amount in a dip and 100% in a deep dip. |
| December 11, 2026 | 7. Dip watch | **Which drop set the level.** Each dip records whether the one-month or the three-month drop set its level, and the drop itself. The 1.5 multiplier is unchanged and is reviewed in March 2027. Before: not recorded. |
| December 11, 2026 | 9. Performance math | **New rule.** One-month and three-month changes are computed from stored daily prices, with three readings of the day 30 or 90 days back. Before: read from an outside screener. |
| December 11, 2026 | 10. Alert text | **New rule.** The full text and the short notification are built from one engine result, with the monthly no-repeat filter. The headline shows the drop that set the level. Before: written by a separate task with its own copy of the rules, always showing the one-month drop. |
| December 11, 2026 | 11. Prices and validation | **New rule.** The jobs fetch, check and store prices from two sources, on London trading days. Before: read from an outside screener. |
| December 11, 2026 | 11. Prices and validation | **Split adjustment only.** Confirmed: stored prices are adjusted for share splits and never for dividends, so the one-month and three-month changes are price changes. |
| December 11, 2026 | 10. Alert text | **Market line confirmed.** The S&P 500 line never sends an alert without a fund. Test: "market line: context only, so it never sends an alert by itself". |
| December 11, 2026 | 7. Dip watch | **Floor confirmed.** The $150 floor also applies to a range that is under $150 before any cap. Test: "nothing is suggested while the portfolio is empty, or when the range itself is under $150". |
| December 11, 2026 | 10. Alert text | **Share wording.** One share is "1 share", and equal share counts show once, as "(2 shares)". Before: "(1 shares)" and "(2–2 shares)". Test: "one share is singular, and equal share counts show once". |
| December 12, 2026 | 11. Prices and validation | **Run slots.** A run started by GitHub serves a slot, and a late run whose slot is already done asks for nothing and writes nothing. A dispatched run now records its slot and delay. The run log gains a result column. Built December 15, 2026, for the outside starter. Before: only a scheduled run had a planned start, and every run fetched what was missing. |
| December 13, 2026 | 11. Prices and validation | **Revised bars.** A day the source gives again with another value goes under review only when its close moved by a cent or more. A revised open, high, low or volume is kept in the bars file and logged. Before: any revised value put the day under review for two weeks. The cent, rather than any change to the close, confirmed by B on December 14, 2026. |
| December 15, 2026 | 10. Alert text | **Buy-day reminder.** One short notification on a London trading day while the month's buy is first, due or part done, with the planned total and no fund. Before: none. |
| December 15, 2026 | 10. Alert text | **Weekly summary.** Value, the week's move, the mix against targets and a health line, once a week. Before: the Claude weekly report. |
| December 15, 2026 | 11. Prices and validation | **Only the cross-check stops an alert.** A revised bar no longer says a fund's alert is held back, on the Dips screen or the rule sheet. The job already worked this way. Before: the app said any review stopped it. |
| December 15, 2026 | 12. Value moves | **New rule.** The day's, the month's and now the week's move, moved from the app into the engine. The calculation is unchanged. |
| December 15, 2026 | 13. Alert delivery | **New rule.** How the jobs send, what counts as used, and what an ended subscription does. |
| December 16, 2026 | 12. Value moves | **What Today calls them.** "today" and "this month" are said only while they are true; otherwise the close's date and the month's name. The calculation is unchanged. Before: always "today" and "this month". |
| December 17, 2026 | 11. Prices and validation | **The S&P 500's day from 20:00 New York.** The night run read the index at 16:10 New York and stored a price from minutes before the close (15 and 16 Dec 2026). The index's day is now stored from 20:00 New York, by the morning run; the night run stores the index's day before. Before: from 16:00. |
| December 17, 2026 | 9. Performance math | **The price charts say the same.** A chart's change is this rule's reading, so a fund's sheet shows one three-month change. Display only. Before: the chart counted from its first close, close to close, so one sheet could show two different three-month changes. |
| December 17, 2026 | 10. Alert text | **What to do, in fewer words** (B). A dip alert's title names the fund and the drop in whole percent; its text says the optional extra buy in shares and a price ceiling, and names a second fund as the other choice; a tap opens Dips. The buy-day reminder says how many orders, how much, and the session on Muscat's clock. The weekly summary says first whether there is anything to do, then the value, the next buy and the dips open, and the jobs or the phone only when one needs the owner. Before: "Good price: DEMA down 13.0% in a month. Extra $250–$500 at $20.00.", the window in London time, and a mix and health line every week. |
| December 17, 2026 | 10, 13. Alert text and delivery | **No advice line in the alerts** (B). Info keeps "General information, not financial advice." The service worker no longer adds it either. Before: every alert ended with it. |
| December 17, 2026 | 10. Alert text | **The log keeps the title.** The alert log's text is the title and the text as the phone showed them. Before: the text alone. |
