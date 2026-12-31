"use strict";

// A saved place, the same in the main process and the pages: the names shown to the user, and
// the coordinates the prayer times are asked for with (many towns share a name).

/**
 * @typedef {{ lat: number, lng: number }} Coords
 * @typedef {object} Place
 * @property {string} city
 * @property {string} country
 * @property {string} [region] state or province
 * @property {string} [countryCode] ISO 3166
 * @property {string} [timeZone] IANA name
 * @property {Coords} [coords] missing: saved by name only (before the city search)
 * @property {boolean} [guessed] the app chose between towns of this name; not confirmed yet
 */

const PLACE_KEYS = /** @type {const} */ ([
  "city",
  "country",
  "region",
  "countryCode",
  "timeZone",
  "coords",
  "guessed",
]);

// Within this distance two answers mean the same town: a detection from the IP address is
// only that precise, and the prayer times differ by about a minute.
const SAME_PLACE_KM = 25;
const EARTH_RADIUS_KM = 6371;

/** @param {any} coords @returns {coords is Coords} */
const isCoords = (coords) =>
  Number.isFinite(coords?.lat) &&
  Number.isFinite(coords?.lng) &&
  Math.abs(coords.lat) <= 90 &&
  Math.abs(coords.lng) <= 180;

/** @param {string} timeZone */
function isTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Four decimals (about 10 m), so the same place always gives the same request.
 * @param {any} coords @returns {Coords | undefined}
 */
function roundedCoords(coords) {
  if (!isCoords(coords)) return undefined;
  const round = (/** @type {number} */ n) => Math.round(n * 10_000) / 10_000;
  return { lat: round(coords.lat), lng: round(coords.lng) };
}

/**
 * Only the place of a location or of the settings; what it lacks is `undefined`, so
 * copying it over another place leaves nothing of the old one.
 * @param {any} source
 * @returns {Record<typeof PLACE_KEYS[number], any>}
 */
const placeOf = (source) =>
  /** @type {any} */ (
    Object.fromEntries(PLACE_KEYS.map((key) => [key, source?.[key]]))
  );

/**
 * "Springfield, Massachusetts, United States"; "Tunis, Tunisia" (its region has its name).
 * @param {{ city?: string, region?: string, country?: string }} place
 * @param {string} [separator] "، " in Arabic
 */
const placeLabel = ({ city, region, country }, separator = ", ") =>
  [...new Set([city, region, country])].filter(Boolean).join(separator);

/** @param {Coords} a @param {Coords} b */
function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * By distance, or by name when one was saved without coordinates.
 * @param {Partial<Place>} a @param {Partial<Place>} b
 */
const isSamePlace = (a, b) =>
  isCoords(a.coords) && isCoords(b.coords)
    ? distanceKm(a.coords, b.coords) <= SAME_PLACE_KM
    : a.city === b.city && a.country === b.country;

module.exports = {
  PLACE_KEYS,
  isCoords,
  isTimeZone,
  roundedCoords,
  placeOf,
  placeLabel,
  distanceKm,
  isSamePlace,
};
