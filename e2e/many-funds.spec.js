// The review of 22 Dec 2026, round 1, as the screens show it: Dips once the month's bonus is used, Today and Portfolio
// with more funds than the six they were first drawn for. Made-up funds throughout (many-funds.js).
import { test, expect, setUp, demo, NOW } from './helpers.js';
import { manyFunds } from './many-funds.js';
import { compute, liveFigures } from '../app/js/model.js';
import { hiddenDips, nearestDips, feeParts } from '../app/js/figures.js';
import { bestAndWorst } from '../app/js/chart.js';
import { usd, percent, weight } from '../app/js/format.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const MINUS = '\u2212';
const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const signed = (/** @type {number} */ n) => `${n < 0 ? MINUS : '+'}${usd(Math.abs(n))}`;
const pct = (/** @type {number} */ n) => `${MINUS}${Number(Math.abs(n).toFixed(1))}%`;

/** Opens the app on these files, unlocked. @param {Page} page @param {any} github @param {Record<string, any>} files */
async function openWith(page, github, files) {
  for (const name of ['plan', 'buys', 'holdings', 'prices']) github.setFile(`data/${name}.json`, files[name]);
  await setUp(page, undefined, usd(liveFigures(files, files.buys, {}).value, 0));
}
/** The demo with this month's dip bonus bought. @param {Record<string, any>} [files] */
const bonusUsed = (files = demo) => ({ ...files, buys: [...files.buys, { id: 'bonuspurchase00001', date: '2027-02-05', ticker: 'DEMB', shares: 1, price: 41, fee: 2, how: 'bonus' }] });
/** Nothing runs off the side of the phone. @param {Page} page */
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test.describe('Dips once the month\'s bonus is used', () => {
  test('the funds in a dip are still named, with the day the next bonus opens; each opens what is behind it, and none offers a purchase', async ({ page, github }) => {
    const files = bonusUsed(), result = compute(files, files.buys, NOW).result, hidden = hiddenDips(result);
    expect(result.dips).toEqual([]);
    expect(hidden.length).toBe(2);
    await openWith(page, github, files);
    // Today's row says so, and the tab has no dot: nothing is open
    const row = page.locator('[data-row="dips"]');
    await expect(row.locator('b')).toHaveText('2 funds in a dip');
    await expect(row.locator('small')).toHaveText('February bonus used');
    await expect(row.locator('[data-tile]')).toHaveCount(2);
    await expect(page.locator('.tab-dot')).toHaveCount(0);
    await row.click();
    await expect(page.locator('[data-fact="dips-state"]')).toHaveText('2 funds in a dip');
    await expect(page.locator('[data-view="dips"] .page-line')).toHaveText('February\u2019s dip bonus is used. The next opens on 01 Mar.');
    await expect(page.locator('[data-dip]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'I Bought Some' })).toHaveCount(0);
    const rows = page.locator('[data-dip-row]');
    expect(await rows.evaluateAll((all) => all.map((n) => n.getAttribute('data-dip-row')))).toEqual(hidden.map((d) => d.ticker));
    for (const [i, d] of hidden.entries()) {
      const r = rows.nth(i);
      await expect(r.locator('[data-ticker]')).toHaveText(d.ticker);
      // one decimal always, so the drops line up one under another
      await expect(r.locator('.dip-row-side b')).toHaveText(`${MINUS}${d.set_drop.toFixed(1)}%`);
      await expect(r).toContainText(d.level_name);
      await expect(r).toContainText(`Extra from March: ${usd(d.range_low, 0)} to ${usd(d.range_high, 0)}`);
      expect(await r.locator('[data-on]').count()).toBe(d.level);
    }
    await rows.first().getByRole('button').click();
    const sheet = page.getByRole('dialog', { name: `${hidden[0].ticker} ${hidden[0].level_name}` });
    await expect(sheet.locator('dt')).toContainText(['One-month change', 'Extra from March']);
    await expect(sheet.locator('.behind-note')).toHaveText('These figures are at today\u2019s prices. An extra counts only if the fund is still in a dip when the next bonus opens on 01 Mar.');
    await page.keyboard.press('Escape');
    await fits(page);
  });

  test('a drop of a whole percent keeps its decimal in the list, as the drops above and below it do', async ({ page, github }) => {
    const base = bonusUsed(), d = hiddenDips(compute(base, base.buys, NOW).result)[0], rows = base.prices.funds[d.ticker];
    // the last close moved a little, so the drop that set the level is a whole percent
    const row = rows.at(-1), whole = Math.round(d.set_drop), last = row[2] * (1 - whole / 100) / (1 - d.set_drop / 100);
    const files = { ...base, prices: { ...base.prices, funds: { ...base.prices.funds, [d.ticker]: [...rows.slice(0, -1), [...row.slice(0, 2), last, ...row.slice(3)]] } } };
    expect(hiddenDips(compute(files, files.buys, NOW).result).find((x) => x.ticker === d.ticker)?.set_drop).toBeCloseTo(whole, 6);
    await openWith(page, github, files);
    await tab(page, 'Dips').click();
    await expect(page.locator(`[data-dip-row="${d.ticker}"] .dip-row-side b`)).toHaveText(`${MINUS}${whole}.0%`);
  });

  test('an exceptional dip stays open: it keeps its card, and the others follow it as also in a dip', async ({ page, github }) => {
    const fall = (/** @type {any[]} */ rows) => rows.map((r, i) => (i < rows.length - 3 ? r : [r[0], r[1] * 0.75, Math.round(r[2] * 75) / 100, r[3]]));
    const files = bonusUsed({ ...demo, prices: { ...demo.prices, funds: { ...demo.prices.funds, DEMC: fall(demo.prices.funds.DEMC) } } });
    const result = compute(files, files.buys, NOW).result;
    expect(result.dips.map((d) => [d.ticker, d.level])).toEqual([['DEMC', 3]]);
    expect(hiddenDips(result).map((d) => d.ticker)).toEqual(['DEME']);
    await openWith(page, github, files);
    await expect(page.locator('[data-row="dips"] b')).toHaveText('1 dip open');
    await tab(page, 'Dips').click();
    await expect(page.locator('[data-fact="dips-state"]')).toHaveText('1 dip open');
    await expect(page.locator('[data-view="dips"] .page-line')).toHaveText('February\u2019s dip bonus is used. An exceptional dip stays open.');
    await expect(page.locator('[data-dip="DEMC"]').getByRole('button', { name: 'I Bought Some' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Also in a dip' })).toBeVisible();
    await expect(page.locator('[data-dip-row]')).toHaveCount(1);
    await expect(page.locator('[data-dip-row="DEME"]')).toBeVisible();
    await expect(page.locator('[data-near]')).toHaveCount(0);
  });

  test('with no dip open, the funds closest to one are named with how far each has come, and each opens its changes', async ({ page, github }) => {
    // the two funds that fall are taken back up, and one is left most of the way to its first level
    const funds = { ...demo.prices.funds };
    for (const t of ['DEMC', 'DEME']) funds[t] = /** @type {any[]} */ (funds[t]).map((r, i, all) => (i < all.length - 25 ? r : [r[0], all.at(-26)[2], all.at(-26)[2], r[3]]));
    funds.DEMF = /** @type {any[]} */ (funds.DEMF).map((r, i, all) => (i < all.length - 5 ? r : [r[0], Math.round(all.at(-26)[2] * 91) / 100, Math.round(all.at(-26)[2] * 91) / 100, r[3]]));
    const files = { ...demo, prices: { ...demo.prices, funds } }, result = compute(files, files.buys, NOW).result, near = nearestDips(result, []);
    expect(result.dips).toEqual([]);
    expect(near.map((x) => x.ticker)).toEqual(['DEMF']);
    await openWith(page, github, files);
    await expect(page.locator('[data-row="dips"]')).toHaveCount(0);
    await tab(page, 'Dips').click();
    await expect(page.locator('[data-fact="dips-state"]')).toHaveText('No dips open');
    await expect(page.locator('[data-view="dips"] .page-line')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Closest to a dip' })).toBeVisible();
    const row = page.locator('[data-near="DEMF"]');
    await expect(row).toContainText(`${percent(near[0].drop)} in ${near[0].period}`);
    await expect(row).toContainText(`Good price from ${pct(near[0].from)}`);
    const [bar, fill] = [await row.locator('.near-bar').boundingBox(), await row.locator('.near-bar i').boundingBox()];
    expect(Math.abs(/** @type {any} */ (fill).width / /** @type {any} */ (bar).width - near[0].share)).toBeLessThan(0.02);
    await row.getByRole('button').click();
    await expect(page.getByRole('dialog').locator('dt')).toHaveText(['One-month change', 'Three-month change', 'Good price over one month', 'Good price over three months', 'Share of the way there', 'Weight']);
    await page.keyboard.press('Escape');
    await fits(page);
  });
});

test.describe('more funds than the screens were first drawn for', () => {
  const files = manyFunds(NOW), result = compute(files, files.buys, NOW).result, v = liveFigures(files, files.buys, {});
  const owned = v.funds.filter((f) => f.shares > 0), gainOf = (/** @type {any} */ f) => /** @type {number} */ (f.gain);
  const ranked = [...owned].sort((a, b) => gainOf(b) - gainOf(a));

  test('the made-up workspace holds ten funds, some up and some down, with three not bought yet', () => {
    expect([owned.length, result.positions.length]).toEqual([10, 13]);
    expect(ranked.filter((f) => gainOf(f) < 0).length).toBeGreaterThan(2);
    expect(ranked.filter((f) => gainOf(f) > 0).length).toBeGreaterThan(2);
  });

  for (const width of [393, 375]) {
    test(`Today shows the best three funds and the worst three on one screen, nothing cut off, at ${width} points`, async ({ page, github }) => {
      await page.setViewportSize({ width, height: 812 });
      await openWith(page, github, files);
      const want = bestAndWorst(owned.map((f) => ({ ticker: f.ticker, amount: gainOf(f) })));
      expect(want.cut).toBe(true);
      const cols = page.locator('[data-col]');
      expect(await cols.evaluateAll((all) => all.map((li) => li.getAttribute('data-col')))).toEqual(want.rows.map((r) => r.ticker));
      await expect(page.locator('[data-cols-line]')).toHaveText('Best three, worst three');
      expect(await page.locator('[data-cols]').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      // the two halves stand apart, by more than two columns of one half do
      const x = await cols.evaluateAll((all) => all.map((li) => { const r = li.getBoundingClientRect(); return [r.left, r.right]; }));
      expect(x[3][0] - x[2][1]).toBeGreaterThanOrEqual(x[1][0] - x[0][1] + 10);
      const amounts = await page.locator('[data-col-amount]').evaluateAll((all) => all.map((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return [b.left, b.right]; }));
      for (let i = 1; i < amounts.length; i++) expect(amounts[i][0]).toBeGreaterThan(amounts[i - 1][1]);
      await fits(page);
    });
  }

  test('"All 10 Funds" opens the overall gain: what the fees took, then every fund from best to worst, each opening its own page', async ({ page, github }) => {
    await openWith(page, github, files);
    const all = page.getByRole('button', { name: 'All 10 Funds' });
    await all.click();
    const sheet = page.getByRole('dialog', { name: 'Gain overall' }), parts = /** @type {NonNullable<ReturnType<typeof feeParts>>} */ (feeParts(v, files.buys));
    await expect(sheet.locator('dt')).toHaveText(['Price gain', `Fees on ${parts.orders} orders`, 'Gain overall']);
    await expect(sheet.locator('dd')).toHaveText([signed(parts.before), signed(-parts.fees), `${signed(/** @type {number} */ (v.gain))} (${percent(v.gainPct)})`]);
    await expect(sheet.locator('.rank-head')).toHaveText('By fund, after fees');
    const rows = sheet.locator('[data-rank]');
    expect(await rows.evaluateAll((n) => n.map((li) => li.getAttribute('data-rank')))).toEqual(ranked.map((f) => f.ticker));
    await expect(rows.locator('.rank-sum b')).toHaveText(ranked.map((f) => signed(gainOf(f))));
    await expect(rows.locator('.rank-sum small')).toHaveText(ranked.map((f) => percent(f.gainPct)));
    // one scale for every bar: a gain to the right of the line, a loss to the left, the largest filling its half
    const far = Math.max(...ranked.map((f) => Math.abs(gainOf(f))));
    const bars = await rows.locator('.rank-bar').evaluateAll((all2) => all2.map((el) => { const b = el.getBoundingClientRect(), i = /** @type {Element} */ (el.querySelector('i')).getBoundingClientRect(); return { width: i.width / (b.width / 2), left: i.left - (b.left + b.width / 2), right: i.right - (b.left + b.width / 2), room: b.width / 2 }; }));
    ranked.forEach((f, i) => {
      expect(Math.abs(bars[i].width - Math.max(3 / bars[i].room, Math.abs(gainOf(f)) / far))).toBeLessThan(0.03);
      expect(Math.abs(gainOf(f) < 0 ? bars[i].right : bars[i].left)).toBeLessThan(1);
    });
    await page.keyboard.press('Escape');
    await expect(all).toBeFocused();
    await all.click();
    await rows.last().getByRole('button').click();
    await expect(page.locator(`[data-view="fund"][data-fund="${ranked.at(-1)?.ticker}"]`)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('with the day chosen, "All 10 Funds" opens the day\'s move, ranked as the columns are', async ({ page, github }) => {
    await openWith(page, github, files);
    await page.locator('[data-show="day"]').click();
    const shown = await page.locator('[data-col]').evaluateAll((all) => all.map((li) => li.getAttribute('data-col')));
    await page.getByRole('button', { name: 'All 10 Funds' }).click();
    const sheet = page.getByRole('dialog', { name: 'Move on 09 Feb' }), rows = sheet.locator('[data-rank]');
    const order = await rows.evaluateAll((n) => n.map((li) => li.getAttribute('data-rank')));
    expect(order.length).toBe(10);
    expect([...order.slice(0, 3), ...order.slice(-3)]).toEqual(shown);
    await expect(sheet.locator('dd').last()).toHaveText(signed(/** @type {NonNullable<typeof v.move>} */ (v.move).usd));
    await fits(page);
  });

  test('Portfolio: each fund held on two lines, with its gain; the funds not bought yet share one card that lists them', async ({ page, github }) => {
    await openWith(page, github, files);
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-holding]')).toHaveCount(10);
    for (const f of owned) {
      const card = page.locator(`[data-holding="${f.ticker}"]`), p = /** @type {any} */ (result.positions.find((x) => x.ticker === f.ticker));
      await expect(card.locator('[data-value]')).toHaveText(usd(f.value));
      await expect(card.locator('[data-gain]')).toHaveText(signed(gainOf(f)));
      await expect(card.locator('[data-gain]')).toHaveClass(gainOf(f) < 0 ? 'loss' : 'gain');
      await expect(card.locator('.fund-weight')).toHaveText(`${weight(p.weight)} of ${weight(p.target)}`);
      expect(/** @type {any} */ (await card.boundingBox()).height).toBeLessThanOrEqual(76);   // 129 before
    }
    const waiting = page.locator('[data-waiting]'), three = result.positions.filter((p) => !(p.shares > 0));
    await expect(waiting).toHaveCount(1);
    await expect(waiting).toContainText('Not bought yet');
    await expect(waiting).toContainText(three.map((p) => p.ticker).join(', '));
    await expect(waiting).toContainText(`${usd(three.reduce((n, p) => n + /** @type {number} */ (p.gap_usd), 0), 0)}under target`);
    await waiting.getByRole('button').click();
    const sheet = page.getByRole('dialog', { name: 'Not bought yet' });
    expect(await sheet.locator('[data-waiting-fund]').evaluateAll((n) => n.map((x) => x.getAttribute('data-waiting-fund')))).toEqual(three.map((p) => p.ticker));
    await sheet.locator('[data-waiting-fund]').nth(1).getByRole('button').click();
    await expect(page.locator(`[data-view="fund"][data-fund="${three[1].ticker}"]`)).toBeVisible();   // that fund's page, not the first one's
    await page.getByRole('button', { name: 'Back' }).click();
    await fits(page);
  });

  test('a fund\'s share is drawn to one scale: its bar on Portfolio and on its own page are filled alike, with the target in the middle', async ({ page, github }) => {
    await openWith(page, github, files);
    /** How much of a bar is filled, and where its target is, from 0 to 1. @param {Locator} at @param {string} fill @param {string} mark */
    const read = (at, fill, mark) => at.evaluate((el, [f, m]) => { const b = el.getBoundingClientRect(), i = /** @type {Element} */ (el.querySelector(f)).getBoundingClientRect(), k = /** @type {Element} */ (el.querySelector(m)).getBoundingClientRect(); return [i.width / b.width, (k.left + k.width / 2 - b.left) / b.width]; }, [fill, mark]);
    for (const ticker of ['DEMA', 'DEMD', 'DEMC']) {
      await tab(page, 'Portfolio').click();
      const card = page.locator(`[data-holding="${ticker}"]`), small = await read(card.locator('.target-bar'), '.bar-fill', '.bar-mark');
      await card.getByRole('button').click();
      const large = await read(page.locator('[data-view="fund"] .meter'), '.meter-fill', '.meter-mark');
      const p = /** @type {any} */ (result.positions.find((x) => x.ticker === ticker));
      expect(small[0]).toBeCloseTo(large[0], 1);
      expect(small[1]).toBeCloseTo(large[1], 1);
      expect(large[1]).toBeCloseTo(p.target / Math.max(p.target * 2, p.weight), 1);
      await page.getByRole('button', { name: 'Back' }).click();
    }
  });
});

test.describe('small faults found on 22 Dec 2026', () => {
  test('the dollar sign and the plus stand on the digits\' own line in every rolling figure', async ({ page }) => {
    await page.goto('./?demo=1');
    for (const at of ['[data-hero] .lead-figure', '[data-day-amount]', '.value-figure']) {
      const tops = await page.locator(at).first().evaluate((el) => {
        /** @param {Node} n */
        const top = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().top; };
        const digit = /** @type {HTMLElement} */ (el.querySelector('.roll-digit')), sign = /** @type {Element} */ (el.querySelector('.roll-digits > span:not(.roll-digit)'));
        return [top(sign), top(/** @type {Element} */ (digit.querySelector('.roll-strip')).children[Number(digit.dataset.digit)])];
      });
      expect(Math.abs(tops[0] - tops[1]), `${at}: ${tops.join(' against ')}`).toBeLessThan(0.6);
    }
  });

  for (const width of [393, 375]) {
    test(`"Bought" is never printed over the price line or the average cost, over any range, at ${width} points`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await page.goto('./?demo=1');
      for (const { ticker } of demo.plan) {
        await page.evaluate((t) => { location.hash = `#fund/${t}`; }, ticker);
        await expect(page.locator(`[data-fund="${ticker}"] svg.price-line`)).toHaveAttribute('data-drawn', /./);
        for (const chip of await page.locator('[data-fund-chart] .chip').all()) {
          await chip.click();
          const near = await page.locator('svg.price-line').evaluate((svg) => {
            const name = /** @type {SVGTextElement | null} */ (svg.querySelector('[data-bought]'));
            if (!name) return null;
            const b = name.getBBox(), letters = { left: b.x, right: b.x + b.width, top: b.y + b.height * 0.22, bottom: b.y + b.height * 0.8 };
            const line = /** @type {SVGPathElement} */ (svg.querySelector('.price-stroke')), long = line.getTotalLength();
            // the line runs left to right, so only its part by the word is read, closely
            const reach = (/** @type {number} */ x) => { let from = 0, to = long; while (to - from > 0.5) { const mid = (from + to) / 2; if (line.getPointAtLength(mid).x < x) from = mid; else to = mid; } return from; };
            let gap = Infinity;
            for (let at = reach(letters.left - 12), end = reach(letters.right + 12); at <= end + 0.5; at += 0.5) { const p = line.getPointAtLength(at); gap = Math.min(gap, Math.hypot(Math.max(letters.left - p.x, 0, p.x - letters.right), Math.max(letters.top - p.y, 0, p.y - letters.bottom))); }
            const average = svg.querySelector('[data-average-cost]')?.getAttribute('d')?.match(/^M0 ([\d.]+)/)?.[1];
            const level = average == null ? Infinity : Math.max(letters.top - Number(average), 0, Number(average) - letters.bottom);
            const plates = [...document.querySelectorAll('.price-plot .plate:not([hidden])')].some((p) => { const r = p.getBoundingClientRect(), n = name.getBoundingClientRect(); return r.left < n.right && n.left < r.right && r.top < n.bottom - n.height * 0.2 && n.top + n.height * 0.22 < r.bottom; });
            return { gap, level, plates, left: b.x, right: b.x + b.width - Number(svg.getAttribute('viewBox')?.split(' ')[2]) };
          });
          if (!near) continue;
          const at = `${ticker} over ${await chip.textContent()}: ${JSON.stringify(near)}`;
          expect(near.gap, at).toBeGreaterThan(2);
          expect(near.level, at).toBeGreaterThan(1);
          expect(near.plates, at).toBe(false);
          // the picture runs to the card's edges, and the word stands in from them
          expect(near.left, at).toBeGreaterThanOrEqual(8);
          expect(near.right, at).toBeLessThanOrEqual(-8);
        }
      }
    });
  }
});
