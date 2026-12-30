"use strict";

// The user's settings: defaults, loading from / saving to <userData>/settings.json, and the
// saved locations. Pure data — the IPC channels that expose it are in
// ipc/handlers/settings-handlers.js.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");
const { ROOT_DIR } = require("../config/paths");
const log = require("./logger").logger("Settings");
const { DEFAULT_EXTRA_TIMES } = require("../../shared/prayerUtils");
const { placeOf } = require("../../shared/location");
const { countryName, regionOf, shownRegion } = require("../../shared/regions");

/**
 * @typedef {object} SavedLocation
 * @property {string} id
 * @property {string} name
 * @property {string} city
 * @property {string} country
 * @property {string} [region] state or province
 * @property {string} [countryCode] ISO 3166
 * @property {string} [timeZone] IANA name
 * @property {import("../../shared/location").Coords} [coords] missing: saved by name only
 * @property {boolean} [guessed] the app chose between towns of this name
 * @property {boolean} isActive
 * @property {boolean} isFavorite
 * @property {string} createdAt ISO date
 *
 * The keys every part of the app relies on; the others (adhan, athkar, reminders...) are
 * checked by ipc/validate.js when a page saves them.
 * @typedef {{ city: string, country: string, theme: string, language: string,
 *   position: { x: number, y: number }, playerPosition?: { x: number, y: number },
 *   widgetPosition?: { x: number, y: number },
 *   bigScreen: boolean, locations: SavedLocation[],
 *   openAtLogin: boolean, travelMode: boolean, analyticsEnabled: boolean,
 *   hijriAdjustment: number, weekStart: string, timeFormat: string, [key: string]: any }} Settings
 */

// The place before the user picks one. With its coordinates, the first times can be
// calculated without internet.
const DEFAULT_PLACE = {
  city: "Tunis",
  country: "Tunisia",
  countryCode: "TN",
  timeZone: "Africa/Tunis",
  coords: { lat: 36.819, lng: 10.1658 },
};

/** @type {Settings} */
let settingsData = {
  city: "Tunis",
  country: "Tunisia",
  theme: "navy",
  language: "en",
  position: { x: 100, y: 100 },
  bigScreen: true,
  locations: [],
  openAtLogin: true,
  travelMode: false,
  // Sunnah fasting reminders (services/fasting-reminders.js): the kinds of fast, the evening
  // before and/or N minutes before Fajr
  fastingReminders: {
    types: [],
    evening: true,
    suhoor: false,
    suhoorMinutes: 30,
  },
  // extra times on the home page and widget (shared/prayerUtils.js EXTRA_TIME_KEYS)
  extraTimes: { ...DEFAULT_EXTRA_TIMES },
  hijriAdjustment: 0, // days added to the Hijri date (-2…+2), see services/islamic-calendar.js
  prayerMethod: "auto", // calculation method: "auto" (by location) or an Aladhan id (shared/aladhan.js)
  asrSchool: "standard", // "standard" (Shafi'i, Maliki, Hanbali) or "hanafi"
  weekStart: "auto", // first day of the calendar's week: "auto" (by country), "sat", "sun", "mon"
  adhanVoice: "makkah", // shared/adhan-voices.js, or "custom" (<userData>/adhan/)
  adhanVoiceFajr: "same", // Fajr's own voice, or "same"
  adhanCustomName: "", // name of the user's own adhan file, shown in Settings
  timeFormat: "24", // how times are written: "24" (17:05) or "12" (5:05 PM), shared/prayerUtils.js
  popupDuration: "10", // how long the corner popups stay: "10" / "30" seconds, or "stay" (until closed)
  popupStyle: "full", // the popups' size: "full" or "compact" (smaller text, no divider)
  popupPosition: "bottom", // the screen corner of the popups: "bottom" or "top" (right side)
  analyticsEnabled: false, // opt-in, see PRIVACY.md
};

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function generateLocationId() {
  return `loc_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

// The place (city, country, coordinates...) always mirrors the active saved location.
function syncActiveLocation() {
  const active = settingsData.locations?.find((l) => l.isActive);
  if (active) Object.assign(settingsData, placeOf(active));
}

// ── Saving ───────────────────────────────────────────────────────────────────

/** @type {ReturnType<typeof setTimeout> | null} */
let pendingSaveTimer = null;

// Write to a temp file and rename it over settings.json, so a crash or power cut in the
// middle of a write can never leave a half-written (unparseable) settings file.
function save() {
  if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
  pendingSaveTimer = null;
  const file = getSettingsPath();
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(settingsData, null, 2));
    fs.renameSync(tmp, file);
  } catch (err) {
    log.error("saving failed:", err);
  }
}

// Window moves arrive many times per drag: keep the position in memory and write it once
// the window has stopped moving.
function saveSoon(delayMs = 1000) {
  if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
  pendingSaveTimer = setTimeout(save, delayMs);
}

// Writes a pending delayed save now (on quit).
function flush() {
  if (pendingSaveTimer) save();
}

// ── Loading ──────────────────────────────────────────────────────────────────

function load() {
  try {
    const userPath = getSettingsPath();
    const bundledPath = path.join(ROOT_DIR, "settings.json");

    if (fs.existsSync(userPath)) {
      settingsData = {
        ...settingsData,
        ...JSON.parse(fs.readFileSync(userPath, "utf8")),
      };
    } else if (fs.existsSync(bundledPath)) {
      settingsData = {
        ...settingsData,
        ...JSON.parse(fs.readFileSync(bundledPath, "utf8")),
      };
      save();
    }

    migrateToMultiLocation();
    migrateCountryNames();
    migrateFastingReminders();
    migrateGoldTheme();
  } catch (err) {
    log.error("loading failed, using the defaults:", err);
  }
}

// Removed themes go to Dark: Gold (1.3.0) and Classic (a near copy of Dark).
function migrateGoldTheme() {
  if (settingsData.theme !== "gold" && settingsData.theme !== "classic") return;
  settingsData.theme = "dark";
  save();
}

// Locations saved from the old lists or the detection get the country the app shows now.
function migrateCountryNames() {
  const old = settingsData.locations.filter((l) => {
    const code = regionOf(l.country);
    return code && shownRegion(code) !== code;
  });
  if (!old.length) return;
  for (const loc of old) {
    loc.countryCode = shownRegion(String(regionOf(loc.country)));
    loc.country = countryName(loc.countryCode, "en") ?? loc.country;
    delete loc.region;
  }
  syncActiveLocation();
  save();
}

// Settings from before saved locations existed: turn city/country into a "Home" location.
function migrateToMultiLocation() {
  if (!settingsData.locations || settingsData.locations.length === 0) {
    const { city, country } = settingsData;
    const isDefault =
      !city ||
      !country ||
      (city === DEFAULT_PLACE.city && country === DEFAULT_PLACE.country);
    const place = isDefault ? DEFAULT_PLACE : { city, country };

    settingsData.locations = [
      {
        id: generateLocationId(),
        name: "Home",
        ...place,
        isActive: true,
        isFavorite: true,
        createdAt: new Date().toISOString(),
      },
    ];
    syncActiveLocation();
    save();
  }
  syncActiveLocation();
}

// Fasting reminders before version 1.1.8: one reminder per date ("whiteDays-1448-5-13"), the
// Monday/Thursday switch and "N days before". They become reminders by kind, each evening before.
const OLD_FASTING_TYPES = {
  whiteDays: "whiteDays",
  tasua: "ashura",
  ashura: "ashura",
  dhulHijjahFirst9: "dhulHijjah",
  arafah: "arafah",
  shawwal6: "shawwal6",
};
function migrateFastingReminders() {
  const old = settingsData.fastingReminders;
  if (!old || Array.isArray(old.types)) return;
  const types = new Set(
    (Array.isArray(old.occasions) ? old.occasions : [])
      .map((id) => OLD_FASTING_TYPES[String(id).split("-")[0]])
      .filter(Boolean),
  );
  if (old.weeklyMonThu === true) types.add("monThu");
  settingsData.fastingReminders = {
    types: [...types],
    evening: true,
    suhoor: false,
    suhoorMinutes: 30,
  };
  save();
}

// ── Reading / changing ───────────────────────────────────────────────────────

function get() {
  return settingsData;
}

// Start with the OS. Only for the installed app: in development this would register the
// Electron binary itself as a login item.
function syncOpenAtLogin() {
  // Microsoft Store (MSIX) builds start through their StartupTask instead, which the user
  // manages in Windows Settings > Apps > Startup
  if (!app.isPackaged || process.windowsStore) return;
  app.setLoginItemSettings({ openAtLogin: settingsData.openAtLogin !== false });
}

// Merges `changes`, saves, and tells what changed so the caller can react.
function update(changes) {
  const before = { ...settingsData };
  settingsData = { ...settingsData, ...changes };
  syncActiveLocation();
  save();

  if (settingsData.openAtLogin !== before.openAtLogin) syncOpenAtLogin();
  return {
    location:
      JSON.stringify(placeOf(settingsData)) !== JSON.stringify(placeOf(before)),
    hijriAdjustment:
      (settingsData.hijriAdjustment ?? 0) !== (before.hijriAdjustment ?? 0),
    calculation:
      (settingsData.prayerMethod ?? "auto") !==
        (before.prayerMethod ?? "auto") ||
      (settingsData.asrSchool ?? "standard") !==
        (before.asrSchool ?? "standard"),
    fastingReminders:
      JSON.stringify(settingsData.fastingReminders) !==
      JSON.stringify(before.fastingReminders),
    extraTimes:
      JSON.stringify(settingsData.extraTimes) !==
      JSON.stringify(before.extraTimes),
    timeFormat:
      (settingsData.timeFormat ?? "24") !== (before.timeFormat ?? "24"),
    theme: Boolean(changes.theme) && changes.theme !== before.theme,
    language: Boolean(changes.language) && changes.language !== before.language,
    analytics:
      (settingsData.analyticsEnabled === true) !==
      (before.analyticsEnabled === true),
  };
}

function savePosition(x, y) {
  settingsData.position = { x, y };
  saveSoon();
}

// Where the prayer widget was moved to (it opens there next time).
function saveWidgetPosition(x, y) {
  settingsData.widgetPosition = { x, y };
  saveSoon();
}

// Where the floating mini player was moved to (it opens there next time).
function savePlayerPosition(x, y) {
  settingsData.playerPosition = { x, y };
  saveSoon();
}

function setTravelMode(enabled) {
  settingsData.travelMode = enabled;
  save();
  return enabled;
}

// ── Saved locations ──────────────────────────────────────────────────────────

function getLocations() {
  return settingsData.locations || [];
}

function addLocation(data) {
  const loc = {
    id: generateLocationId(),
    name: data.name || "New Location",
    ...placeOf(data),
    isActive: false,
    isFavorite: data.isFavorite || false,
    createdAt: new Date().toISOString(),
  };
  settingsData.locations = settingsData.locations || [];
  settingsData.locations.push(loc);
  save();
  return loc;
}

function updateLocation(locationId, updates) {
  const idx = settingsData.locations?.findIndex((l) => l.id === locationId);
  if (idx == null || idx === -1) return null;
  settingsData.locations[idx] = {
    ...settingsData.locations[idx],
    // another city never keeps the old one's coordinates
    ...(updates.city ? placeOf(updates) : {}),
    ...updates,
  };
  syncActiveLocation(); // the active one may have moved to another city
  save();
  return settingsData.locations[idx];
}

// The last location cannot be deleted; deleting the active one activates another.
function deleteLocation(locationId) {
  const locs = settingsData.locations;
  if (!locs) return false;
  const idx = locs.findIndex((l) => l.id === locationId);
  if (idx === -1) return false;
  if (locs[idx].isActive && locs.length === 1) return false;
  if (locs[idx].isActive) {
    const next = locs.find((_, i) => i !== idx);
    if (next) next.isActive = true;
  }
  locs.splice(idx, 1);
  syncActiveLocation();
  save();
  return true;
}

function setActiveLocation(locationId) {
  if (!settingsData.locations) return false;
  settingsData.locations.forEach((l) => {
    l.isActive = false;
  });
  const loc = settingsData.locations.find((l) => l.id === locationId);
  if (!loc) return false;
  loc.isActive = true;
  syncActiveLocation();
  save();
  return true;
}

module.exports = {
  load,
  save,
  flush,
  get,
  update,
  savePosition,
  savePlayerPosition,
  saveWidgetPosition,
  setTravelMode,
  syncOpenAtLogin,
  getLocations,
  addLocation,
  updateLocation,
  deleteLocation,
  setActiveLocation,
};
