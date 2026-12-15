/**
 * The data file schemas, loaded from the jobs' own folder, so the app and the jobs accept and refuse the same
 * files. Nothing is copied.
 *
 * @module app/schemas
 */
import alerts from '../../job/schemas/alerts.json' with { type: 'json' };
import badges from '../../job/schemas/badges.json' with { type: 'json' };
import buys from '../../job/schemas/buys.json' with { type: 'json' };
import holdings from '../../job/schemas/holdings.json' with { type: 'json' };
import plan from '../../job/schemas/plan.json' with { type: 'json' };
import prefs from '../../job/schemas/prefs.json' with { type: 'json' };
import prices from '../../job/schemas/prices.json' with { type: 'json' };
import push from '../../job/schemas/push.json' with { type: 'json' };
import settings from '../../job/schemas/settings.json' with { type: 'json' };
import sleeves from '../../job/schemas/sleeves.json' with { type: 'json' };
import status from '../../job/schemas/status.json' with { type: 'json' };
import { checkAgainst } from '../../job/schema-core.js';

/** @type {Record<string, unknown>} */
export const SCHEMAS = { alerts, badges, buys, holdings, plan, prefs, prices, push, settings, sleeves, status };

/**
 * @template T
 * @param {string} name   schema name
 * @param {T} value
 * @param {string} label  how the file is named in the error
 * @returns {T}
 */
export function checkFile(name, value, label) {
  if (!Object.hasOwn(SCHEMAS, name)) throw new Error(`there is no schema named ${name}`);
  return checkAgainst(SCHEMAS[name], value, label);
}
