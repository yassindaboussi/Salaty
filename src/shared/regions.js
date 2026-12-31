"use strict";

// Country names to ISO 3166 codes, with the names built into the browser and Node (Unicode
// CLDR, Intl.DisplayNames).

// Names a saved location may have (typed lists, freeipapi.com) that Intl spells otherwise
/** @type {Record<string, string>} */
const ALIASES = {
  turkey: "TR",
  czechrepublic: "CZ",
  swaziland: "SZ",
  congo: "CG",
  democraticrepublicofthecongo: "CD",
  ivorycoast: "CI",
  macedonia: "MK",
  stvincentandthegrenadines: "VC",
  macau: "MO",
  vaticancitystate: "VA",
  pitcairn: "PN",
  palestine: "PS",
  فلسطين: "PS",
  unitedstatesofamerica: "US",
  usa: "US",
  uk: "GB",
  russianfederation: "RU",
};

/**
 * Letters only, lower case, no accents: "Côte d’Ivoire" and "Cote d'Ivoire" compare equal.
 * @param {string} name
 */
const normalize = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\(.*?\)/g, "") // "Myanmar (Burma)"
    .replace(/ - .*$/, "") // "Congo - Brazzaville"
    .replace(/\bsar china\b/, "") // "Hong Kong SAR China"
    .replace(/\bsaint\b/g, "st")
    .replace(/[^\p{L}]/gu, "");

/** @type {Map<string, string | null>} */
const regions = new Map();

/**
 * The ISO 3166 code of a country name in English, French or Arabic; null when unknown.
 * @param {string} country
 */
function regionOf(country) {
  const key = normalize(country);
  if (!key) return null;
  if (Object.hasOwn(ALIASES, key)) return ALIASES[key];
  if (!regions.has(key)) regions.set(key, findRegion(key));
  return regions.get(key) ?? null;
}

/**
 * The current code: Intl also names retired ones, "DD" is "Germany" too.
 * @param {string} code
 */
const currentCode = (code) => new Intl.Locale(`und-${code}`).region ?? code;

/** @param {string} key a normalized name */
function findRegion(key) {
  const names = ["en", "fr", "ar"].map(
    (lang) =>
      new Intl.DisplayNames([lang], { type: "region", fallback: "none" }),
  );
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (names.some((dn) => normalize(dn.of(code) ?? "") === key))
        return currentCode(code);
    }
  }
  return null;
}

/**
 * The everyday name of a country: "PS" -> "Palestine", "فلسطين"; undefined when unknown.
 * @param {string} code ISO 3166 @param {string} language
 */
const countryName = (code, language) =>
  new Intl.DisplayNames([language], {
    type: "region",
    style: "short",
    fallback: "none",
  }).of(code);

/**
 * The code the app shows a place under: the place databases' "IL" is Palestine here.
 * @param {string} code ISO 3166
 */
const shownRegion = (code) => (code === "IL" ? "PS" : code);

module.exports = { regionOf, countryName, shownRegion };
