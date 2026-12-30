"use strict";

// IPC for the settings and saved locations (data: services/settings-store.js).
const secureIpc = require("../secure-ipc");
const check = require("../validate");
const store = require("../../services/settings-store");
const { detectLocation } = require("../../services/location-detect");
const { findPlaces } = require("../../services/place-search");
const { keepUpgrading } = require("../../services/location-upgrade");
const { isCoords, placeOf } = require("../../../shared/location");

const UPGRADE_DELAY_MS = 5_000; // after the start-up work

let registered = false;

/**
 * @param {object} callbacks  what to do when a saved setting changes
 * @param {Function} [callbacks.onLocationChange]
 * @param {Function} [callbacks.onHijriAdjustmentChange]
 * @param {Function} [callbacks.onFastingRemindersChange]
 * @param {Function} [callbacks.onThemeChange]     (theme)
 * @param {Function} [callbacks.onLanguageChange]  (language)
 * @param {Function} [callbacks.onAnalyticsChange] (enabled)
 * @param {Function} [callbacks.onExtraTimesChange] (extraTimes)
 * @param {Function} [callbacks.onTimeFormatChange] (timeFormat)
 */
function registerSettingsHandlers({
  onLocationChange,
  onHijriAdjustmentChange,
  onFastingRemindersChange,
  onThemeChange,
  onLanguageChange,
  onAnalyticsChange,
  onExtraTimesChange,
  onTimeFormatChange,
}) {
  if (registered) return;
  registered = true;

  secureIpc.handle("get-settings", () => store.get());

  secureIpc.handle("save-settings", (_e, changes) => {
    const changed = store.update(check.settingsChanges(changes, store.get()));
    const settings = store.get();
    // other prayer times: the same reload as a new location (home page, adhan, fasting)
    if (changed.location || changed.calculation) onLocationChange?.();
    // a new location reloads the prayer times already, with the correction
    else if (changed.hijriAdjustment) onHijriAdjustmentChange?.();
    if (changed.fastingReminders) onFastingRemindersChange?.();
    if (changed.extraTimes) onExtraTimesChange?.(settings.extraTimes);
    if (changed.timeFormat) onTimeFormatChange?.(settings.timeFormat);
    if (changed.theme) onThemeChange?.(settings.theme);
    if (changed.language) onLanguageChange?.(settings.language);
    if (changed.analytics)
      onAnalyticsChange?.(settings.analyticsEnabled === true);
    return settings;
  });

  // Runs a change of the saved locations; when the active place is another one after it, the
  // prayer times are loaded again.
  /** @template T @param {() => T} change @returns {T} */
  const changeLocations = (change) => {
    const place = () => JSON.stringify(placeOf(store.get()));
    const before = place();
    const result = change();
    if (place() !== before) onLocationChange?.();
    return result;
  };

  // locations saved by name get their coordinates in the background (once)
  const upgradeSaved = () =>
    keepUpgrading((id, place) =>
      changeLocations(() => store.updateLocation(id, place)),
    );

  secureIpc.handle("get-locations", () => store.getLocations());
  secureIpc.handle("add-location", (_e, data) => {
    const loc = check.newLocation(data);
    return loc ? store.addLocation(loc) : null;
  });
  secureIpc.handle("update-location", (_e, id, updates) => {
    const locId = check.locationId(id);
    const clean = check.locationUpdates(updates);
    return locId && clean
      ? changeLocations(() => store.updateLocation(locId, clean))
      : null;
  });
  secureIpc.handle("delete-location", (_e, id) => {
    const locId = check.locationId(id);
    return locId ? changeLocations(() => store.deleteLocation(locId)) : false;
  });
  secureIpc.handle("set-active-location", (_e, id) => {
    const locId = check.locationId(id);
    const ok = locId ? store.setActiveLocation(locId) : false;
    if (ok) onLocationChange?.();
    if (ok && !isCoords(store.get().coords)) upgradeSaved();
    return ok;
  });

  secureIpc.handle("detect-location", () => detectLocation());
  secureIpc.handle("search-places", (_e, query, language) => {
    const text = check.placeQuery(query);
    return text ? findPlaces(text, check.language(language) ?? "en") : null;
  });
  // the active one may have no prayer times until then: no waiting
  setTimeout(upgradeSaved, isCoords(store.get().coords) ? UPGRADE_DELAY_MS : 0);
  secureIpc.handle("toggle-travel-mode", (_e, enabled) =>
    store.setTravelMode(enabled === true),
  );
}

module.exports = { registerSettingsHandlers };
