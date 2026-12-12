/**
 * Official logos: a fund may show its issuer's logo in place of its badge. The picture is asked of the logo
 * service at the moment it is shown, by the issuer's web domain, and is never kept: not in a repository and
 * not in the service worker's cache. The domain and the service's key come from data/badges.json.
 *
 * Each request tells the service the issuer's domain, the phone's internet address and the time, and carries
 * the key. It carries no referrer and no cookie: the picture element that asks is built in views/badge.js.
 *
 * @module app/logos
 */

/** The one host pictures may come from besides this site. The page's content security policy names it. */
export const LOGO_HOST = 'img.logo.dev';

/** A web domain in small letters: labels of letters, digits and hyphens, joined by dots. */
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** A publishable key. The service's other key, the secret one, starts sk_ and must never reach a page. */
const PUBLISHABLE = /^pk_[A-Za-z0-9_-]{8,}$/;

/**
 * @param {string} domain  the issuer's web domain
 * @param {string} key     the service's publishable key
 * @returns {string | null} the picture's address: 96 pixels, enough for a 32-point tile on any phone, and a 404
 *   when the service has no logo, so that the badge stays
 */
export function logoUrl(domain, key) {
  if (typeof domain !== 'string' || !DOMAIN.test(domain)) return null;
  if (typeof key !== 'string' || !PUBLISHABLE.test(key)) return null;
  return `https://${LOGO_HOST}/${domain}?token=${key}&size=96&format=webp&fallback=404`;
}

/**
 * @param {string} ticker
 * @param {{ logos?: { key?: string }, funds?: Record<string, { domain?: string }> } | null | undefined} file  data/badges.json
 * @param {{ on: boolean, online: boolean }} state  the Settings switch, and whether the phone has a connection
 * @returns {string | null} the address of the fund's logo, or null when the badge is to stay
 */
export function logoFor(ticker, file, { on, online }) {
  if (!on || !online || !file?.funds || !Object.hasOwn(file.funds, ticker)) return null;
  return logoUrl(file.funds[ticker].domain ?? '', file.logos?.key ?? '');
}
