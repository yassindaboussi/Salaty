"use strict";

// Locations saved before the city search have only a name, which Aladhan can no longer always
// find. Each gets its coordinates once:
//   - only one town can be meant: that one
//   - several have the name ("Springfield, United States"): for the active location, the most
//     likely one, from the computer's clock and the connection's rough position. It is marked
//     `guessed`, and the home page asks the user to confirm it (city-check.js)
//   - the other locations wait until they are activated: they may be far from this computer
const { searchPlaces } = require("./geocoding");
const { detectLocation } = require("./location-detect");
const store = require("./settings-store");
const { distanceKm, isCoords } = require("../../shared/location");
const { regionOf } = require("../../shared/regions");
const { cityWithoutDistrict } = require("../../shared/aladhan");
const log = require("./logger").logger("Locations");

// A town this much bigger than the others with its name is the one people mean by it
const CLEARLY_BIGGER = 10;
// How far the position of an IP address may be from the town the user lives in
const NEAR_KM = 100;
// Without internet at start-up: tried again after these pauses
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];

/** @typedef {import("./geocoding").FoundPlace} FoundPlace */

const plain = (/** @type {string} */ name) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The towns of the country, biggest first.
 * @param {FoundPlace[]} places @param {string} code ISO 3166
 */
const townsIn = (places, code) =>
  places
    .filter((p) => !p.isDistrict && p.countryCode === code)
    .sort((a, b) => b.population - a.population);

/**
 * The towns a saved name may mean, biggest first.
 * @param {string} city @param {string} code ISO 3166
 */
async function townsNamed(city, code) {
  const name = cityWithoutDistrict(city) || city;
  const towns = townsIn(await searchPlaces(name), code).filter(
    (p) => plain(p.city) === plain(name),
  );
  // "Fairfax VA": the service wants a comma before the state
  const parts = /^(.+?)[\s,]+([A-Za-z]{2})$/.exec(name);
  if (towns.length || !parts) return towns;
  return townsIn(await searchPlaces(`${parts[1]}, ${parts[2]}`), code).filter(
    (p) => plain(p.city) === plain(parts[1]),
  );
}

/** @param {FoundPlace[]} towns biggest first */
const isClear = ([first, second]) =>
  Boolean(first) &&
  (!second || first.population > second.population * CLEARLY_BIGGER);

/**
 * True when clocks in both time zones show the same time, in winter and in summer.
 * @param {string | undefined} a @param {string} b IANA names
 */
function sameClock(a, b) {
  if (!a) return false;
  const year = new Date().getUTCFullYear();
  const read = (/** @type {string} */ timeZone) =>
    [0, 6]
      .map((month) =>
        new Date(Date.UTC(year, month, 15)).toLocaleString("en", { timeZone }),
      )
      .join();
  try {
    return a === b || read(a) === read(b);
  } catch {
    return false; // a zone this computer does not know
  }
}

/**
 * The town the user most likely lives in: on the computer's clock, then near its connection,
 * then the biggest. A clue that fits no town (travel, VPN) is left out.
 * @param {FoundPlace[]} towns at least one, biggest first
 * @returns {Promise<FoundPlace>}
 */
async function likelyTown(towns) {
  const clock = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const onClock = towns.filter((p) => sameClock(p.timeZone, clock));
  const left = onClock.length ? onClock : towns;
  if (left.length === 1) return left[0];
  const here = await detectLocation().catch(() => null);
  const at = here?.coords;
  const near = isCoords(at)
    ? left.find((p) => distanceKm(p.coords, at) <= NEAR_KM)
    : undefined;
  return near ?? left[0];
}

/**
 * @param {import("./settings-store").SavedLocation} location
 * @param {(id: string, place: object) => unknown} save the names stay as the user knows them
 */
async function upgrade({ id, city, country, isActive }, save) {
  const code = regionOf(country);
  if (!code) return;
  const towns = await townsNamed(city, code);
  const clear = isClear(towns);
  if (!towns.length || (!clear && !isActive)) return;
  const town = clear ? towns[0] : await likelyTown(towns);
  // edited or deleted meanwhile: the user's choice wins
  const now = store.getLocations().find((l) => l.id === id);
  if (now?.city !== city || now.country !== country || now.coords) return;
  save(id, {
    city: /[\s,][A-Za-z]{2}$/.test(city) ? town.city : city,
    country,
    region: town.region,
    countryCode: code,
    timeZone: town.timeZone,
    coords: town.coords,
    guessed: clear ? undefined : true,
  });
  log.info(`coordinates added to a saved location${clear ? "" : " (guessed)"}`);
}

/** @param {(id: string, place: object) => unknown} save */
async function upgradeLocations(save) {
  const byName = store.getLocations().filter((l) => !isCoords(l.coords));
  // the one in use first
  byName.sort((a, b) => Number(b.isActive) - Number(a.isActive));
  for (const location of byName) await upgrade(location, save);
}

/** @type {ReturnType<typeof setTimeout> | null} */
let retryTimer = null;

/**
 * Runs the upgrade now, and again later when the search can't be reached.
 * @param {(id: string, place: object) => unknown} save @param {number} [tries]
 */
async function keepUpgrading(save, tries = 0) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  try {
    await upgradeLocations(save);
  } catch (err) {
    log.info("adding coordinates failed:", err.message);
    const delay = RETRY_DELAYS_MS[Math.min(tries, RETRY_DELAYS_MS.length - 1)];
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => keepUpgrading(save, tries + 1), delay);
  }
}

module.exports = { keepUpgrading };
