"use strict";

// Locations saved before the city search have only a name, which Aladhan can no longer always
// find. Each gets its coordinates once:
//   - only one town can be meant: that one
//   - several have the name ("Springfield, United States"): for the active location, the most
//     likely one, from the computer's clock and the connection's rough position. It is marked
//     `guessed`, and the home page asks the user to confirm it (city-check.js)
//   - none has it: a town whose name is spelled almost the same, also `guessed`
//   - still none, and no prayer times for the name either: the town the connection is in, if
//     it is in the saved country, also `guessed`
//   - what needs a guess waits until the location is activated: it may be far from this computer
const { searchPlaces } = require("./geocoding");
const { detectLocation } = require("./location-detect");
const prayerTimes = require("./prayer-times");
const store = require("./settings-store");
const { bareName, isSameName, isSimilarName } = require("./town-names");
const { distanceKm, isCoords, placeOf } = require("../../shared/location");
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

/**
 * The towns of the country, biggest first. Its districts only when no town is left.
 * @param {FoundPlace[]} places @param {string} code ISO 3166
 * @param {(place: FoundPlace) => boolean} isNamed
 */
function townsIn(places, code, isNamed) {
  const found = places
    .filter((p) => p.countryCode === code && isNamed(p))
    .sort((a, b) => b.population - a.population);
  const towns = found.filter((p) => !p.isDistrict);
  return towns.length ? towns : found;
}

/**
 * The towns a saved name may mean, biggest first.
 * @param {string} city @param {string} code ISO 3166
 * @returns {Promise<{ towns: FoundPlace[], exact: boolean }>} exact: they have this very name
 */
async function townsNamed(city, code) {
  const name = cityWithoutDistrict(city) || city;
  const places = await searchPlaces(name);
  const bare = bareName(name);
  if (bare !== name) places.push(...(await searchPlaces(bare)));

  const named = townsIn(places, code, (p) => isSameName(p.city, name));
  if (named.length) return { towns: named, exact: true };

  // "Fairfax VA": the service wants a comma before the state
  const [, town, state] = /^(.+?)[\s,]+([A-Za-z]{2})$/.exec(name) ?? [];
  if (town) {
    const inState = await searchPlaces(`${town}, ${state}`);
    const towns = townsIn(inState, code, (p) => isSameName(p.city, town));
    if (towns.length) return { towns, exact: true };
  }

  const similar = (/** @type {FoundPlace} */ p) =>
    p.population > 0 && isSimilarName(p.city, name);
  return { towns: townsIn(places, code, similar), exact: false };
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
 * The town the connection is in, for a name that no search knows. Only when Aladhan does not
 * know it either: its times are for the right town, these may be for the next one.
 * @param {string} code ISO 3166 of the saved country
 */
async function townOfConnection(code) {
  if (await prayerTimes.getToday(store.get())) return null;
  const here = await detectLocation(); // rejects: tried again later
  return here.countryCode === code && isCoords(here.coords) ? here : null;
}

/**
 * @param {string} city @param {string} code ISO 3166 @param {boolean} isActive
 * @returns {Promise<import("../../shared/location").Place | null>} null: left as it is
 */
async function townOf(city, code, isActive) {
  const { towns, exact } = await townsNamed(city, code);
  const clear = exact && isClear(towns);
  if (!clear && !isActive) return null;
  const town = clear
    ? towns[0]
    : towns.length
      ? await likelyTown(towns)
      : await townOfConnection(code);
  if (!town) return null;
  // The user's own spelling stays, without a state typed after it. Another name is the one
  // the times are for: the user is asked if it is their town.
  const typedState = /[\s,][A-Za-z]{2}$/.test(city);
  return {
    ...town,
    city: exact && !typedState ? city : town.city,
    guessed: clear ? undefined : true,
  };
}

/**
 * @param {import("./settings-store").SavedLocation} location
 * @param {(id: string, place: object) => unknown} save
 */
async function upgrade({ id, city, country, isActive }, save) {
  const code = regionOf(country);
  if (!code) return;
  const town = await townOf(city, code, isActive);
  if (!town) return;
  // edited or deleted meanwhile: the user's choice wins
  const now = store.getLocations().find((l) => l.id === id);
  if (now?.city !== city || now.country !== country || now.coords) return;
  save(id, { ...placeOf(town), country, countryCode: code });
  log.info(
    `coordinates added to a saved location${town.guessed ? " (guessed)" : ""}`,
  );
}

/** @param {(id: string, place: object) => unknown} save */
async function upgradeLocations(save) {
  const byName = store.getLocations().filter((l) => !isCoords(l.coords));
  // the one in use first
  byName.sort((a, b) => Number(b.isActive) - Number(a.isActive));
  /** @type {unknown} */
  let failure = null; // one that fails does not stop the others
  for (const location of byName) {
    await upgrade(location, save).catch((err) => (failure ??= err));
  }
  if (failure) throw failure;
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
